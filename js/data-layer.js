// ============================================================================
// DATA LAYER  —  the ONLY place the UI gets data from.
// Adapters:
//   RealSnapshotAdapter : reads window.ESPN_SNAPSHOT (data/real/espn-snapshot.js), real ESPN data
//   LiveEspnAdapter     : optional in-browser refresh of scores/odds from ESPN's public API
//   SampleAdapter       : window.SampleData (data/sample/sample-data.js), clearly labeled mock data
// Every value handed to the UI carries a provenance tag:
//   "real"    – straight from the data source
//   "derived" – arithmetic on real data (e.g. points per game, Pythagorean win %)
//   "model"   – output of js/model.js (estimates, not guarantees)
//   "sample"  – mock/demo data, not real
// To plug in a real odds / splits / advanced-stats source later, replace the
// SampleAdapter calls in getTeamBetting / getTeamEfficiency / getGameMarket /
// getPropLine with real adapters returning the same shapes and src:"real".
// ============================================================================
(function (global) {
  const ESPN = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" };
  const num = (v) => { if (v == null || v === "") return null; const n = parseFloat(String(v).replace("+", "")); return isNaN(n) ? null : n; };
  const recParse = (s) => { if (!s) return null; const p = String(s).split("-").map(Number); return { w: p[0] || 0, l: p[1] || 0, t: p[2] || 0, text: s }; };
  const pctOf = (r) => r ? (r.w + r.l + r.t ? (r.w + r.t * 0.5) / (r.w + r.l + r.t) : null) : null;

  function normTeam(L, t) {
    const s = t.standing || {};
    const w = num(s.wins) || 0, l = num(s.losses) || 0, ties = num(s.ties) || 0, otl = num(s.otLosses ?? s.overtimeLosses) || 0;
    const gp = num(s.gamesPlayed) || (w + l + ties + (L === "NHL" ? otl : 0));
    const pf = num(s.pointsFor), pa = num(s.pointsAgainst);
    const overall = s.overall || s["t:total"] || null;
    const rec = { w, l, t: ties, otl, gp, overall, pct: num(s.winPercent) ?? (gp ? w / gp : null), pf, pa,
      home: s.Home || s["t:home"] || null, road: s.Road || s["t:road"] || null, div: s["vs. Div."] || s.divisionRecord || s.Intradivision || null,
      conf: s["vs. Conf."] || null, l10: s["Last Ten Games"] || null, streak: s.streak || null, seed: num(s.playoffSeed), points: L === "NHL" ? num(s.points) : null,
      pfpg: gp && pf != null ? pf / gp : null, papg: gp && pa != null ? pa / gp : null };
    rec.diffpg = rec.pfpg != null && rec.papg != null ? rec.pfpg - rec.papg : null;
    rec.homePct = pctOf(recParse(rec.home)); rec.roadPct = pctOf(recParse(rec.road)); rec.l10Pct = pctOf(recParse(rec.l10));
    const exp = { NFL: 2.37, NBA: 13.91, NHL: 2.0, MLB: 1.83 }[L];
    rec.pyth = pf && pa ? Math.pow(pf, exp) / (Math.pow(pf, exp) + Math.pow(pa, exp)) : null;
    return { id: t.id, abbr: t.abbr, name: t.name, short: t.short, logo: t.logo, conference: t.conference, rec, seasonStats: t.seasonStats || [], last5: null };
  }

  const cache = {};
  const state = { leagues: {}, raw: {}, meta: {}, fetchedAt: null, source: null };
  const CACHE_KEY = (L) => "edgeline.cache.v1." + L;

  // Normalizes one league's raw ESPN-shaped data into the app model.
  function setLeague(L, d, src, fetchedAt) {
    const teams = {};
    for (const t of Object.values(d.teams)) teams[t.id] = normTeam(L, t);
    const games = d.games.map((g) => ({ ...g }));
    // v7: drop impossible spreads (v6 read the hockey/baseball MONEYLINE, e.g. "NJ -162", as a puck/run line)
    const maxSpread = L === "NHL" || L === "MLB" ? 4 : 40;
    for (const g of games) if (g.odds && g.odds.spreadHome != null && Math.abs(g.odds.spreadHome) > maxSpread) { g.odds = Object.assign({}, g.odds, { spreadHome: null, spreadAway: null, spreadOddsHome: null, spreadOddsAway: null }); }
    for (const g of games) for (const side of ["home", "away"]) { const tm = teams[g[side].id]; if (tm && g.last5 && g.last5[side] && g.last5[side].length && !tm.last5) tm.last5 = g.last5[side]; }
    games.sort((a, b) => a.date.localeCompare(b.date));
    state.raw[L] = d;
    state.leagues[L] = { L, seasonYear: d.seasonYear, status: d.status, teams, games };
    state.meta[L] = Object.assign(state.meta[L] || {}, { src, fetchedAt });
    for (const k of Object.keys(cache)) if (k.indexOf(L) === 2) delete cache[k];
  }
  function readCache(L) { try { const s = localStorage.getItem(CACHE_KEY(L)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function writeCache(L, d) { try { localStorage.setItem(CACHE_KEY(L), JSON.stringify(d)); return true; } catch (e) { return false; } }

  // Startup: use whichever is newer per league — bundled snapshot file or the browser cache (localStorage)
  function load() {
    const snap = global.ESPN_SNAPSHOT;
    state.source = snap ? snap.source : "ESPN public site API";
    state.fetchedAt = snap ? snap.fetchedAt : null;
    for (const L of ["NFL", "NBA", "NHL", "MLB"]) {
      const s = snap && snap.leagues[L]; const c = readCache(L);
      const sAt = s ? (s.fetchedAt || snap.fetchedAt) : null;
      if (c && c.data && (!sAt || c.fetchedAt > sAt)) setLeague(L, c.data, "cache", c.fetchedAt);
      else if (s) setLeague(L, s, "snapshot", sAt);
    }
    if (!Object.keys(state.leagues).length) throw new Error("No data: data/real/espn-snapshot.js is missing and there is no browser cache yet.");
  }
  // Called by the auto-updater after a successful fetch. Never called on failure, so good data is never wiped.
  function applyUpdate(L, d, kind) {
    const at = d.fetchedAt || new Date().toISOString();
    setLeague(L, d, "live", at);
    state.meta[L].kind = kind;
    writeCache(L, { fetchedAt: at, data: d });
  }
  function rawLeague(L) { return state.raw[L]; }

  // ---- Real-data accessors ----
  const getLeague = (L) => state.leagues[L];
  const getGame = (L, id) => state.leagues[L].games.find((g) => g.id === id);
  const getTeam = (L, id) => state.leagues[L].teams[id];
  function getRest(L, game, side) {
    // derived from REAL last-5 game dates (only available for upcoming games with a summary)
    const lg = game.last5 && game.last5[side];
    const prior = (lg || []).map((x) => x.date).filter((d) => d && d < game.date).sort().pop();
    if (!prior) { const r = L === "NFL" && NV() && NV().rest[game.id]; return r && r[side] != null ? { days: r[side], src: "real", b2b: false } : null; }
    const days = Math.round((new Date(game.date) - new Date(prior)) / 864e5) - 0;
    return { days, src: "derived", b2b: days <= 1 };
  }
  function getWeather(L, game) {
    if (!game.venue) return { src: "unavailable" };
    if (game.venue.indoor) return { src: "real", indoor: true };
    if (!game.weather) return { src: "unavailable", indoor: false };
    return { src: "real", indoor: false, ...game.weather };
  }
  // ---- Sample-backed accessors (swap these for real providers later) ----
  const memo = (k, f) => (cache[k] ??= f());
  // NFL: REAL betting results from nflverse closing lines (data/real/nflverse-nfl.js). Other leagues: SAMPLE.
  const NV = () => global.NFLVERSE_DATA;
  const getTeamBetting = (L, team) => memo("tb" + L + team.id, () => {
    const real = L === "NFL" && NV() && NV().teams[team.abbr];
    if (real) return Object.assign({ src: "real", source: "nflverse" }, real, { situational: Object.assign({}, real.situational) });
    // v23.2: NBA, NHL, MLB use real records computed from closing lines (data/real/team-betting.js).
    const tb = TB() && TB().leagues[L] && TB().leagues[L].teams[team.abbr];
    if (tb) return Object.assign({ src: "real", source: "closing lines" }, tb, { situational: Object.assign({}, tb.situational) });
    return { src: "unavailable", ats: {}, ou: {}, situational: {} };
  });
  const TB = () => global.TEAM_BETTING || null;
  const betSrc = (L) => (L === "NFL" && NV() ? "real" : TB() && TB().leagues[L] && Object.keys(TB().leagues[L].teams || {}).length ? "real" : "unavailable");
  // v23.2: betting-record source label for the model input. Only NFL records were ever scored; NBA/NHL/MLB
  // ATS inputs stay marked "sample" so the model keeps ignoring them exactly as before (model math unchanged).
  const betModelSrc = (L) => (L === "NFL" && NV() ? "real" : "sample");
  // Head-to-head with closing lines (NFL, nflverse 1999+). Returns null when not available.
  function getH2H(L, game) {
    if (L !== "NFL" || !NV()) return null;
    const list = NV().h2h[[game.home.abbr, game.away.abbr].sort().join("-")];
    return list ? { src: "real", source: "nflverse", games: list } : null;
  }
  // MLB: REAL team stats from the MLB Stats API (data/real/mlb-statsapi.js), matched by team name.
  function mlbReal(team) {
    const M = global.MLB_STATSAPI; if (!M) return null;
    const ts = Object.values(M.teams); const last = (s) => s.split(" ").pop().toLowerCase();
    return ts.find((t) => t.name === team.name) || ts.find((t) => last(t.name) === last(team.name)) || null;
  }
  const getTeamEfficiency = (L, team) => memo("te" + L + team.id, () => {
    if (L === "MLB") { const m = mlbReal(team); if (m && m.pitching && m.hitting) return { src: "real", source: "MLB Stats API", teamERA: m.pitching.era, teamOPS: m.hitting.ops, whip: m.pitching.whip, k9: m.pitching.strikeoutsPer9, pitchesPerGame: m.pitching.numberOfPitches && m.pitching.gamesPlayed ? Math.round(m.pitching.numberOfPitches / m.pitching.gamesPlayed) : null, homeRuns: m.hitting.homeRuns, avg: m.hitting.avg }; }
    return { src: "unavailable" };
  });
  const getGameMarket = (L, game) => memo("gm" + L + game.id, () => ({ src: "unavailable", books: [], public: null })); // v23.2: no sample books
  const getPropLine = (key, proj, kind) => memo("pl" + key + kind, () => ({ src: "unavailable" })); // v23.2: only real prop lines are shown
  const getKeyNumbers = () => {
    if (NV()) { const k = NV().keyNumbers; const out = { src: "real", source: "nflverse " + NV().histMeta.from + "-" + NV().histMeta.to, NFL: {}, NFLmargin: {} }; for (const [n, v] of Object.entries(k)) { out.NFL[n] = v.pushPct; out.NFLmargin[n] = v.marginPct; } return out; }
    return { src: "unavailable" };
  };
  const getTrackRecord = () => null; // null = not graded on real results yet
  // REAL player game logs (ESPN athlete gamelog) + REAL DraftKings player prop lines (ESPN core odds API).
  // File: data/real/player-props.js, built by tools/fetch-player-props.mjs. Prices: the free feed lists the two
  // sides without naming them; first listed = Over (inferred, see README). NFL lines come without prices.
  const PP = () => global.PLAYER_PROPS || null;
  const getPlayerLog = (L, pid) => (PP() && PP().leagues[L] && PP().leagues[L].players[pid]) || null;
  const getRealPropLines = (L, gid) => (PP() && PP().leagues[L] && PP().leagues[L].lines[gid]) || [];
  const propsMeta = () => PP() ? { fetchedAt: PP().fetchedAt, source: PP().source } : null;

  global.DataLayer = { betModelSrc, load, state, getLeague, getGame, getTeam, getRest, getWeather, getTeamBetting, getTeamEfficiency, getGameMarket, getPropLine, getKeyNumbers, getTrackRecord, getPlayerLog, getRealPropLines, propsMeta, getH2H, betSrc, recParse, pctOf, applyUpdate, rawLeague, readCache };
})(window);
