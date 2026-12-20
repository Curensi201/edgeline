// ============================================================================
// PLAY-BY-PLAY  —  ESPN free summary endpoint (CORS "*", works from file://).
//   site.api.espn.com/apis/site/v2/sports/{sport}/{league}/summary?event=<id>
// NFL: drives with plays. NBA / NHL: plays. MLB: plays (we keep the result of each at-bat).
// Fetched only when the Plays tab is open. While the game is live, PBP.tick() (called from the
// auto-updater's timer) refreshes it every 30 s.
// ============================================================================
(function (global) {
  const P = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" };
  const cache = {}; // id -> { at, data, err, busy }
  let watch = null; // { L, id, live }
  async function load(L, id) {
    const c = cache[id] || (cache[id] = {}); if (c.busy) return; c.busy = true;
    try {
      const r = await fetch("https://site.api.espn.com/apis/site/v2/sports/" + P[L] + "/summary?event=" + id, { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      c.data = parse(L, await r.json()); c.err = null; c.at = Date.now();
    } catch (e) { c.err = e.message || "network error"; c.at = c.at || null; c.errAt = Date.now(); }
    finally { c.busy = false; }
    if (global.App && location.hash.indexOf("/game/" + id + "/plays") >= 0) { const y = window.scrollY; global.App.render(); window.scrollTo(0, y); }
  }
  function parse(L, j) {
    const comp = j.header && j.header.competitions && j.header.competitions[0];
    const teams = {}; for (const c of (comp && comp.competitors) || []) teams[c.team.id] = c.team.abbreviation;
    const status = comp && comp.status && comp.status.type ? { state: comp.status.type.state, detail: comp.status.type.shortDetail || comp.status.type.detail } : null;
    const out = { status, items: [], kind: "plays" };
    if (L === "NFL") {
      out.kind = "drives";
      const drives = [].concat((j.drives && j.drives.previous) || [], j.drives && j.drives.current ? [j.drives.current] : []);
      const seen = new Set();
      for (const d of drives) { if (!d || seen.has(d.id)) continue; seen.add(d.id);
        out.items.push({ team: d.team && d.team.abbreviation, desc: d.description || "", result: d.displayResult || d.result || "", score: !!d.isScore, current: d === (j.drives && j.drives.current),
          plays: (d.plays || []).map((p) => ({ q: p.period && p.period.number, clock: p.clock && p.clock.displayValue, text: p.text || "", dd: p.start && p.start.downDistanceText, scoring: !!p.scoringPlay, a: p.awayScore, h: p.homeScore })) }); }
    } else {
      for (const p of j.plays || []) {
        if (L === "MLB" && !(p.type && p.type.type === "play-result") && !p.scoringPlay) continue;
        const per = !p.period ? "" : L === "MLB" ? ((p.period.type || "") + " " + String(p.period.displayValue || p.period.number || "").replace(" Inning", "")).trim() : L === "NBA" ? "Q" + p.period.number : (p.period.number > 3 ? (p.period.number === 4 ? "OT" : "SO") : "P" + p.period.number);
        out.items.push({ per, clock: p.clock && p.clock.displayValue, text: p.text || "", team: p.team && teams[p.team.id], scoring: !!p.scoringPlay, a: p.awayScore, h: p.homeScore, type: p.type && p.type.text });
      }
    }
    return out;
  }
  function get(L, id, live) {
    watch = { L, id, live };
    const c = cache[id];
    const maxAge = live ? 30e3 : 10 * 60e3;
    if (!c || (!c.busy && (!c.at || Date.now() - c.at > maxAge) && (!c.errAt || Date.now() - c.errAt > 20e3))) load(L, id);
    return cache[id] || {};
  }
  function tick() {
    if (!watch || document.hidden || !navigator.onLine) return;
    if (location.hash.indexOf("/game/" + watch.id + "/plays") < 0) { watch = null; return; }
    if (!watch.live) return;
    const c = cache[watch.id]; if (c && !c.busy && c.at && Date.now() - c.at >= 30e3) load(watch.L, watch.id);
  }
  global.PBP = { get, tick, parse };
})(window);
