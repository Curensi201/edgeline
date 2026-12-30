// ============================================================================
// ESPN NORMALIZER (shared): used by the browser auto-updater (js/auto-update.js),
// the optional Node snapshot tool (tools/fetch-espn-snapshot.mjs), and the tracker.
// Source: ESPN public site API (free, no key, sends Access-Control-Allow-Origin: *).
// ============================================================================
(function (root) {
  const BASE = "https://site.api.espn.com/apis/site/v2/sports";
  const STAND = "https://site.api.espn.com/apis/v2/sports";
  const PATHS = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" };
  const num = (v) => { if (v === undefined || v === null || v === "") return null; const n = parseFloat(String(v).replace("+", "")); return isNaN(n) ? null : n; };
  const ymd = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");

  function parseStandings(j) {
    const teams = {};
    const walk = (node, conf) => {
      if (node.standings && node.standings.entries) for (const e of node.standings.entries) {
        const st = {}; for (const s of e.stats || []) { const key = s.name || s.type; st[key] = s.displayValue ?? s.summary; if (s.type) st["t:" + s.type] = s.summary ?? s.displayValue; }
        teams[e.team.id] = { id: e.team.id, abbr: e.team.abbreviation, name: e.team.displayName, short: e.team.shortDisplayName || e.team.name,
          logo: (e.team.logos && e.team.logos[0] && e.team.logos[0].href) || null, conference: conf, standing: st };
      }
      for (const c of node.children || []) walk(c, conf);
    };
    for (const c of (j && j.children) || []) walk(c, c.name);
    return teams;
  }
  function recs(c) { const r = {}; for (const x of c.records || []) r[(x.type || x.name || "").toLowerCase()] = x.summary; return r; }
  function parseOdds(pc, compOdds) {
    const p = (pc && pc[0]) || (compOdds && compOdds[0]); if (!p) return null;
    const ps = p.pointSpread, tot = p.total, ml = p.moneyline;
    const strip = (s) => s == null ? null : String(s).replace(/^[ou]/, "");
    return { provider: (p.provider && p.provider.name) || "Unknown", details: p.details || null,
      spreadHome: num(ps?.home?.close?.line), spreadAway: num(ps?.away?.close?.line),
      spreadOddsHome: num(ps?.home?.close?.odds) ?? p.homeTeamOdds?.spreadOdds ?? null, spreadOddsAway: num(ps?.away?.close?.odds) ?? p.awayTeamOdds?.spreadOdds ?? null,
      total: num(strip(tot?.over?.close?.line)) ?? p.overUnder ?? null, overOdds: num(tot?.over?.close?.odds) ?? p.overOdds ?? null, underOdds: num(tot?.under?.close?.odds) ?? p.underOdds ?? null,
      mlHome: num(ml?.home?.close?.odds) ?? p.homeTeamOdds?.moneyLine ?? null, mlAway: num(ml?.away?.close?.odds) ?? p.awayTeamOdds?.moneyLine ?? null,
      open: { spreadHome: num(ps?.home?.open?.line), spreadAway: num(ps?.away?.open?.line), total: num(strip(tot?.over?.open?.line)), mlHome: num(ml?.home?.open?.odds), mlAway: num(ml?.away?.open?.odds) } };
  }
  function scoreboardOdds(c) {
    // scoreboard odds lack per-side lines; derive home spread from details like "SF -11.5"
    const o = c.odds && c.odds[0]; if (!o) return null;
    // v7: newer scoreboards carry the same pointSpread/total/moneyline blocks as the summary pickcenter; use them first.
    if (o.pointSpread || o.moneyline) { const full = parseOdds([o], null); if (full && (full.spreadHome != null || full.mlHome != null)) { if (full.spreadHome == null && o.spread != null) { full.spreadHome = num(o.spread); full.spreadAway = full.spreadHome == null ? null : -full.spreadHome; } return full; } }
    let spreadHome = num(o.spread); const home = c.competitors.find((t) => t.homeAway === "home");
    // details is "SF -11.5" for football/basketball but the MONEYLINE ("NJ -162") for hockey/baseball, so only trust small numbers
    if (spreadHome == null && o.details && /-?\d/.test(o.details) && !/^EVEN/i.test(o.details)) { const m = o.details.match(/^(\S+)\s+(-?[\d.]+)$/); if (m && home && Math.abs(num(m[2])) <= 40) spreadHome = m[1] === home.team.abbreviation ? num(m[2]) : -num(m[2]); }
    return { provider: o.provider?.name || "Unknown", details: o.details || null, spreadHome, spreadAway: spreadHome == null ? null : -spreadHome, spreadOddsHome: o.homeTeamOdds?.spreadOdds ?? null, spreadOddsAway: o.awayTeamOdds?.spreadOdds ?? null,
      total: o.overUnder ?? null, overOdds: o.overOdds ?? null, underOdds: o.underOdds ?? null, mlHome: o.homeTeamOdds?.moneyLine ?? null, mlAway: o.awayTeamOdds?.moneyLine ?? null, open: {} };
  }
  function parseProbables(c) {
    const out = { home: [], away: [] };
    for (const t of c.competitors || []) {
      const sd = t.homeAway;
      if (!sd || !Array.isArray(t.probables)) continue;
      out[sd] = t.probables.map((p) => ({
        id: p.athlete?.id ? String(p.athlete.id) : (p.playerId != null ? String(p.playerId) : null),
        name: p.athlete?.displayName || p.athlete?.fullName || null,
        pos: p.athlete?.position?.abbreviation || (typeof p.athlete?.position === "string" ? p.athlete.position : null),
        role: p.name || p.shortDisplayName || null,
        status: p.status?.name || p.status?.abbreviation || null,
        record: p.record || null,
      })).filter((x) => x.name);
    }
    return (out.home.length || out.away.length) ? out : null;
  }
  function parseGame(e, league) {
    const c = e.competitions[0]; const side = {};
    for (const t of c.competitors) side[t.homeAway] = { id: t.team.id, abbr: t.team.abbreviation, name: t.team.displayName, logo: t.team.logo || null,
      score: e.status.type.state === "pre" ? null : num(t.score), winner: t.winner ?? null, records: recs(t) };
    const probables = parseProbables(c);
    const out = { id: e.id, league, date: e.date, state: e.status.type.state, statusText: e.status.type.shortDetail, week: (e.week && e.week.number) ?? null,
      venue: c.venue ? { name: c.venue.fullName, city: c.venue.address?.city, state: c.venue.address?.state, indoor: !!c.venue.indoor } : null,
      home: side.home, away: side.away, broadcast: c.broadcast || ((c.broadcasts && c.broadcasts[0] && c.broadcasts[0].names) || []).join(", ") || null,
      weather: e.weather ? { text: e.weather.displayValue || null, temp: e.weather.temperature ?? null } : null, odds: scoreboardOdds(c) };
    if (probables) out.probables = probables;
    if (league === "NHL") {
      if (c.neutralSite) out.neutral = true;
      if (e.season?.type && e.season.type !== 2) out.seasonType = e.season.type;
    }
    return out;
  }
  function parseGoalies(s, g) {
    if (!s || !s.goalies) return null;
    const out = { home: [], away: [] };
    const statOf = (stats, names) => {
      for (const n of names) {
        const hit = (stats || []).find((x) => x.name === n || x.abbreviation === n);
        if (hit && hit.displayValue != null && hit.displayValue !== "") return num(hit.displayValue);
      }
      return null;
    };
    for (const [key, sd] of [["homeTeam", "home"], ["awayTeam", "away"]]) {
      const grp = s.goalies[key];
      if (!grp || !Array.isArray(grp.athletes)) continue;
      const probList = (g.probables && g.probables[sd]) || [];
      out[sd] = grp.athletes.map((a) => {
        const id = a.id ? String(a.id) : null;
        const prob = probList.find((p) => (id && p.id === id) || (p.name && a.displayName && p.name.toLowerCase() === a.displayName.toLowerCase()));
        return {
          id,
          name: a.displayName || a.shortName || null,
          status: prob ? prob.status : null,
          gaa: statOf(a.statistics, ["avgGoalsAgainst", "GAA"]),
          svPct: statOf(a.statistics, ["savePct", "SV%"]),
          wins: statOf(a.statistics, ["wins", "WINS", "W"]),
          losses: statOf(a.statistics, ["losses", "L"]),
          otl: statOf(a.statistics, ["overtimeLosses", "OTL"]),
          gp: statOf(a.statistics, ["games", "GP"]),
          shutouts: statOf(a.statistics, ["shutouts", "SO"]),
        };
      }).filter((x) => x.name);
    }
    return (out.home.length || out.away.length) ? out : null;
  }
  function enrich(g, s) {
    if (!s) return;
    const pc = parseOdds(s.pickcenter, null); if (pc) g.odds = pc;
    // v6: ESPN's matchup predictor is deliberately NOT read. EdgeLine shows only its own model's predictions.
    const w = s.gameInfo && s.gameInfo.weather; if (w) g.weather = Object.assign({}, g.weather || {}, { temp: w.temperature ?? (g.weather && g.weather.temp) ?? null, high: w.highTemperature ?? null, low: w.lowTemperature ?? null, gust: w.gust ?? null, precip: w.precipitation ?? null });
    const by = (id) => id === g.home.id ? "home" : "away";
    g.injuries = { home: [], away: [] };
    for (const t of s.injuries || []) for (const i of t.injuries || []) g.injuries[by(t.team.id)].push({ id: i.athlete?.id ? String(i.athlete.id) : null, name: i.athlete?.displayName, pos: i.athlete?.position?.abbreviation, status: i.status || i.type?.description, detail: i.details?.type || i.details?.detail || null, date: i.date || null });
    g.last5 = { home: [], away: [] };
    for (const t of s.lastFiveGames || []) g.last5[by(t.team.id)] = (t.events || []).map((ev) => ({ date: ev.gameDate, atVs: ev.atVs, opp: ev.opponent?.abbreviation, score: ev.score, result: ev.gameResult }));
    g.leaders = { home: [], away: [] };
    for (const t of s.leaders || []) for (const cat of t.leaders || []) { const L = cat.leaders && cat.leaders[0]; if (!L) continue;
      g.leaders[by(t.team.id)].push({ cat: cat.name, label: cat.displayName, player: L.athlete?.displayName, playerId: L.athlete?.id ? String(L.athlete.id) : null, pos: L.athlete?.position?.abbreviation, value: L.value ?? null, display: L.displayValue, summary: L.summary || null }); }
    const goalies = parseGoalies(s, g);
    if (goalies) g.goalies = goalies;
    g.teamStats = { home: [], away: [] };
    for (const t of (s.boxscore && s.boxscore.teams) || []) g.teamStats[by(t.team.id)] = (t.statistics || []).map((x) => ({ name: x.name, label: x.label || x.displayName || x.name, value: x.displayValue }));
    const ss = s.seasonseries && s.seasonseries[0];
    if (ss) g.seasonSeries = { summary: ss.summary || ss.description || null, events: (ss.events || []).map((ev) => ({ date: ev.date, status: ev.statusType?.shortDetail || null, competitors: (ev.competitors || []).map((x) => ({ abbr: x.team?.abbreviation, score: x.score, homeAway: x.homeAway, winner: x.winner })) })) };
    g.summaryAt = new Date().toISOString();
  }
  // Which scoreboard URLs to load for a league "now".
  async function scoreboardEvents(L, get, now) {
    const path = PATHS[L]; let events = [];
    if (L === "NFL") {
      const cur = await get(BASE + "/" + path + "/scoreboard"); if (!cur) throw new Error("scoreboard failed");
      const wk = (cur.week && cur.week.number) || 1; const allDone = (cur.events || []).every((e) => e.status.type.state === "post");
      events.push(...(cur.events || []));
      const other = allDone ? wk + 1 : wk - 1;
      if (other >= 1) { const j = await get(BASE + "/" + path + "/scoreboard?week=" + other + "&seasontype=2"); if (j) events.push(...(j.events || [])); }
    } else if (L !== "MLB") {
      for (const d of [-3, -2, -1, 0, 1, 2]) { const j = await get(BASE + "/" + path + "/scoreboard?dates=" + ymd(new Date(now.getTime() + d * 864e5))); if (j) events.push(...(j.events || [])); else if (d === 0) throw new Error("scoreboard failed"); }
    } else {
      const j = await get(BASE + "/" + path + "/scoreboard"); if (j) events.push(...(j.events || []));
    }
    const seen = new Set(); return events.filter((e) => !seen.has(e.id) && seen.add(e.id));
  }
  // Full league fetch. opts.summaryWithinHours limits per-game summary calls (rate-friendly).
  async function fetchLeague(L, get, opts) {
    opts = opts || {}; const now = opts.now || new Date();
    const st = await get(STAND + "/" + PATHS[L] + "/standings"); if (!st) throw new Error("standings failed");
    const teams = parseStandings(st);
    const seasonYear = (st.seasons && st.seasons[0] && st.seasons[0].year) ?? null;
    const events = await scoreboardEvents(L, get, now);
    let games = events.map((e) => parseGame(e, L));
    if (L === "MLB") games = games.filter((g) => Math.abs(new Date(g.date) - now) < 14 * 864e5); // offseason: ignore stale postseason games
    const limit = opts.summaryWithinHours ?? 1e9;
    const pre = games.filter((g) => g.state !== "post" && (new Date(g.date) - now) / 36e5 <= limit);
    const prev = opts.previous ? Object.fromEntries((opts.previous.games || []).map((g) => [g.id, g])) : {};
    for (const g of games) { const p = prev[g.id]; if (p) for (const k of ["injuries", "last5", "leaders", "goalies", "probables", "mlbDepth", "teamStats", "seasonSeries", "summaryAt"]) if (p[k] && !g[k]) g[k] = p[k]; if (p && p.odds && p.odds.open && (!g.odds || !g.odds.open || g.odds.open.spreadHome == null)) g.odds = Object.assign({}, p.odds, g.odds || {}, { open: p.odds.open }); }
    const conc = opts.concurrency || 4; let i = 0;
    await Promise.all(Array.from({ length: conc }, async () => { while (i < pre.length) { const g = pre[i++]; enrich(g, await get(BASE + "/" + PATHS[L] + "/summary?event=" + g.id)); } }));
    for (const g of games) for (const side of ["home", "away"]) { const t = teams[g[side].id]; if (t && g.teamStats && g.teamStats[side] && g.teamStats[side].length && !t.seasonStats) t.seasonStats = g.teamStats[side]; }
    if (opts.previous) for (const [id, t] of Object.entries(teams)) { const p = opts.previous.teams && opts.previous.teams[id]; if (!t.seasonStats && p && p.seasonStats) t.seasonStats = p.seasonStats; }
    games.sort((a, b) => a.date.localeCompare(b.date));
    return { league: L, seasonYear, status: games.length ? "in-season" : "offseason", teams, games, fetchedAt: new Date().toISOString() };
  }
  // Light refresh: scores/status/odds only (1-6 calls). Merges into an existing league object.
  async function refreshScores(L, get, league, now) {
    const events = await scoreboardEvents(L, get, now || new Date()); let n = 0;
    const byId = Object.fromEntries(league.games.map((g) => [g.id, g]));
    for (const e of events) {
      const fresh = parseGame(e, L); const g = byId[e.id];
      if (!g) { league.games.push(fresh); n++; continue; }
      g.state = fresh.state; g.statusText = fresh.statusText; g.home.score = fresh.home.score; g.away.score = fresh.away.score;
      g.srcState = fresh.state; g.srcStatusText = fresh.statusText; // v25.2.6: the live scoreboard is the source of truth for state and clock
      g.home.winner = fresh.home.winner; g.away.winner = fresh.away.winner;
      if (fresh.probables) g.probables = fresh.probables;
      if (fresh.odds && g.state === "pre") { g.odds = Object.assign({}, g.odds || { open: {} }, Object.fromEntries(Object.entries(fresh.odds).filter(([k, v]) => v != null && k !== "open"))); }
      n++;
    }
    league.games.sort((a, b) => a.date.localeCompare(b.date));
    return n;
  }
  const api = { PATHS, parseStandings, parseGame, enrich, fetchLeague, refreshScores, num };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.EspnNormalize = api;
})(typeof window !== "undefined" ? window : globalThis);
