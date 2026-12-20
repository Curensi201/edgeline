// ============================================================================
// GAME HISTORY (v9)  —  real past games and real closing lines for NBA, NHL and MLB (and NFL schedule).
//   Team schedule:  site.api.espn.com/apis/site/v2/sports/{sport}/{league}/teams/{id}/schedule[?season=YYYY]
//   Closing line:   site.api.espn.com/apis/site/v2/sports/{sport}/{league}/summary?event=<id>  (pickcenter,
//                   DraftKings "close" for the spread / puck line / run line and the total)
// Free ESPN endpoints, CORS "*", work from file://. Fetched only when a matchup is opened.
// Completed-game lines never change, so they are cached in this browser (localStorage) for good.
// Schedules are cached for 6 hours. Nothing is estimated: a game with no line in ESPN's feed shows none.
// ============================================================================
(function (global) {
  const P = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" };
  const BASE = "https://site.api.espn.com/apis/site/v2/sports/";
  const LKEY = "edgeline.lines.v2", SKEY = "edgeline.sched.v1";
  const rd = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}"); } catch (e) { return {}; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const lines = rd(LKEY);           // "L|eventId" -> { sh, tl, book } | { none: true }
  const scheds = rd(SKEY);          // "L|teamId" -> { at, games: [...] }
  const busy = {}, queue = [];
  let active = 0, onChange = null, saveT = null;
  const num = (v) => { if (v == null || v === "") return null; const n = parseFloat(String(v).replace(/^[ou]/i, "").replace("+", "")); return isNaN(n) ? null : n; };
  function persist() { clearTimeout(saveT); saveT = setTimeout(() => { wr(LKEY, lines); wr(SKEY, scheds); }, 300); }
  function changed() { if (onChange) { clearTimeout(changed.t); changed.t = setTimeout(onChange, 250); } }
  function run(fn) { return new Promise((res) => { queue.push(async () => { try { res(await fn()); } catch (e) { res(null); } }); pump(); }); }
  function pump() { while (active < 3 && queue.length) { const f = queue.shift(); active++; f().finally(() => { active--; pump(); }); } }
  async function getJSON(url) { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
  const scoreOf = (s) => s == null ? null : typeof s === "object" ? num(s.value ?? s.displayValue) : num(s);
  function parseSched(j, season) {
    return (j.events || []).map((e) => {
      const c = e.competitions && e.competitions[0]; if (!c) return null;
      const h = c.competitors.find((x) => x.homeAway === "home"), a = c.competitors.find((x) => x.homeAway === "away"); if (!h || !a) return null;
      const done = !!(c.status && c.status.type && c.status.type.completed);
      return { id: e.id, date: e.date, season, type: e.seasonType ? e.seasonType.name : "", done, neutral: !!c.neutralSite,
        hid: h.team.id, aid: a.team.id, home: h.team.abbreviation, away: a.team.abbreviation, hs: done ? scoreOf(h.score) : null, as: done ? scoreOf(a.score) : null };
    }).filter(Boolean);
  }
  // Current season + the season before, so head-to-head has real past meetings early in a season.
  function loadSched(L, tid) {
    const k = L + "|" + tid; if (busy[k]) return; busy[k] = true;
    run(async () => {
      const u = BASE + P[L] + "/teams/" + tid + "/schedule";
      const j = await getJSON(u); const y = j.requestedSeason ? j.requestedSeason.year : null;
      let games = parseSched(j, y);
      if (y && games.filter((g) => g.done).length < 5) { try { games = games.concat(parseSched(await getJSON(u + "?season=" + y + "&seasontype=2"), y)); } catch (e) {} }
      if (y) { try { games = games.concat(parseSched(await getJSON(u + "?season=" + (y - 1)), y - 1)); } catch (e) {} }
      const seen = {}; games = games.filter((g) => !seen[g.id] && (seen[g.id] = 1)).sort((x, z) => x.date.localeCompare(z.date));
      scheds[k] = { at: Date.now(), games }; persist(); changed();
    }).finally(() => { busy[k] = false; });
  }
  function schedule(L, tid) {
    const s = scheds[L + "|" + tid];
    if (!s || Date.now() - s.at > 6 * 3600e3) loadSched(L, tid);
    return s ? s.games : null;
  }
  function closeFromPickcenter(pc) {
    const p = pc && pc[0]; if (!p) return null;
    let sh = num(p.pointSpread && p.pointSpread.home && p.pointSpread.home.close && p.pointSpread.home.close.line);
    if (sh == null && p.spread != null) sh = num(p.spread);
    let tl = num(p.total && p.total.over && p.total.over.close && p.total.over.close.line);
    if (tl == null) tl = num(p.overUnder);
    if (sh == null && tl == null) return null;
    return { sh, tl, book: (p.provider && p.provider.name) || "ESPN" };
  }
  function closeFromCore(o) {
    const it = o && o.items && o.items.find((x) => x.spread != null || x.overUnder != null); if (!it) return null;
    const hc = it.homeTeamOdds && it.homeTeamOdds.close && it.homeTeamOdds.close.pointSpread;
    let sh = num(hc && (hc.american || hc.alternateDisplayValue)); if (sh == null) sh = num(it.spread);
    const tl = num(it.overUnder);
    if (sh == null && tl == null) return null;
    return { sh, tl, book: (it.provider && it.provider.name) || "ESPN" };
  }
  function loadLine(L, id) {
    const k = L + "|" + id; if (busy[k]) return; busy[k] = true;
    run(async () => {
      const j = await getJSON(BASE + P[L] + "/summary?event=" + id);
      const c = j.header && j.header.competitions && j.header.competitions[0];
      if (!(c && c.status && c.status.type && c.status.type.completed)) return;
      let ln0 = closeFromPickcenter(j.pickcenter);
      // Older games: the summary drops pickcenter, but ESPN's public core odds API still has the closing line.
      if (!ln0) { try { const o = await getJSON("https://sports.core.api.espn.com/v2/sports/" + P[L].replace("/", "/leagues/") + "/events/" + id + "/competitions/" + id + "/odds"); ln0 = closeFromCore(o); } catch (e) {} }
      lines[k] = ln0 || { none: true }; persist(); changed();
    }).finally(() => { busy[k] = false; });
  }
  // undefined = still loading, null = ESPN has no line for this game, object = the real closing line
  function line(L, g) {
    const k = L + "|" + g.id; const v = lines[k];
    if (v) return v.none ? null : v;
    if (g.done) loadLine(L, g.id);
    return undefined;
  }
  // Grade a completed game against its closing line, naming teams (never a "perspective").
  function grade(g, ln) {
    if (!ln || g.hs == null) return null;
    const out = {};
    if (ln.sh != null) {
      const fav = ln.sh < 0 ? g.home : ln.sh > 0 ? g.away : null, m = g.hs - g.as + ln.sh;
      out.spread = fav ? fav + " " + (-Math.abs(ln.sh)) : "Pick'em";
      out.cover = m > 0 ? g.home : m < 0 ? g.away : "Push";
    }
    if (ln.tl != null) { const t = g.hs + g.as; out.total = ln.tl; out.ou = t > ln.tl ? "Over" : t < ln.tl ? "Under" : "Push"; }
    return out;
  }
  global.GameHistory = { schedule, line, grade, onChange: (f) => { onChange = f; } };
})(window);
