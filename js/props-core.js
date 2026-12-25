// ============================================================================
// PLAYER PROP CORE (v25.1): one shared build used by the web app AND the tracker, so the props we
// save and grade are exactly the props shown on the site. The star math itself lives in js/model.js (scoreProp).
// Nothing in here (or in player-context.js) adds stars; defense vs position and splits are facts only.
// ============================================================================
(function (root) {
  const UNIT = { passYds: "yds", rushYds: "yds", recYds: "yds", rec: "rec", passTD: "TD", carries: "carries", pts: "pts", reb: "reb", ast: "ast", threes: "threes", pra: "PRA", sog: "shots", g: "goals" };
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const isOut = (st) => /^(out|injured reserve|ir\b|suspen|doubtful|inactive|pup|nfi)/i.test(String(st || ""));
  // Hit stats from a REAL game log (newest first) for one stat vs one line. Only games before this game's date.
  function hitStats(log, key, line, oppAbbr, beforeDate) {
    const rows = log.games.filter((g) => g.s[key] != null && (!beforeDate || g.d < beforeDate));
    const agg = (rs) => { const vals = rs.map((g) => g.s[key]); const n = vals.length; return { n, hits: vals.filter((v) => v > line).length, avg: n ? vals.reduce((x, y) => x + y, 0) / n : null, vals: vals.map((v) => Math.round(v * 10) / 10) }; };
    const season = agg(rows), mean = season.avg ?? 0;
    const sdEmp = rows.length > 1 ? Math.sqrt(rows.reduce((s, g) => s + (g.s[key] - mean) ** 2, 0) / (rows.length - 1)) : 0;
    return { season, l5: agg(rows.slice(0, 5)), l10: agg(rows.slice(0, 10)), home: agg(rows.filter((g) => g.ha === "H")), away: agg(rows.filter((g) => g.ha === "A")), opp: agg(rows.filter((g) => g.opp === oppAbbr)),
      sd: Math.max(sdEmp, 0.35 * Math.sqrt(Math.max(mean, 0.5)), 0.5), last10: rows.slice(0, 10).reverse().map((g) => ({ d: g.d, opp: g.opp, ha: g.ha, v: g.s[key] })) };
  }
  // Current injury status for a player in this game, or null when he is not on the report.
  function statusIn(g, name, pid) {
    for (const sd of ["away", "home"]) for (const i of (g.injuries && g.injuries[sd]) || []) if ((pid && String(i.id) === String(pid)) || norm(i.name) === norm(name)) return i;
    return null;
  }
  // env: { D, M, analyze(L, g), skip(L, g) }
  function build(L, env) {
    const { D, M } = env, out = [];
    for (const g of D.getLeague(L).games) {
      if (g.state !== "pre" || (env.skip && env.skip(L, g))) continue;
      const lines = D.getRealPropLines(L, g.id); if (!lines.length) continue;
      const a = env.analyze(L, g); if (!a) continue;
      for (const x of lines) {
        const log = D.getPlayerLog(L, x.pid); if (!log) continue;
        const side = log.team === g.home.abbr ? "home" : log.team === g.away.abbr ? "away" : null; if (!side) continue;
        const inj = statusIn(g, log.name, x.pid);
        if (inj && isOut(inj.status)) continue; // ruled out or doubtful: his props are not picks
        const tm = side === "home" ? a.th : a.ta, opp = side === "home" ? a.ta : a.th, oppIn = side === "home" ? a.inp.away : a.inp.home;
        const h = hitStats(log, x.key, x.line, opp.abbr, g.date.slice(0, 10));
        const priced = !!(x.prices && x.prices.length === 2 && x.prices[0] != null && x.prices[1] != null);
        const p = M.scoreProp({ line: x.line, openLine: x.open, prices: priced ? { over: x.prices[0], under: x.prices[1] } : null, priceSrc: priced ? "real" : "assumed", h, oppAbbr: opp.abbr,
          oppAllowed: oppIn ? oppIn.papg : null, lgAllowed: a.pr ? a.pr.lgAvg : null, allowUnit: L === "NHL" ? "goals" : "pts", venue: side, unit: UNIT[x.key] || "" });
        if (p && !priced && p.stars > 3) { p.starsBeforeNoPriceCap = p.stars; p.stars = 3; p.noPriceCap = true; } // v24.4: no posted price = at most 3 stars
        if (p) out.push({ L, g, a, tm, opp, x, log, h, p, side, status: inj ? inj.status : null });
      }
    }
    return out;
  }
  const gap = (p) => (p.prob - p.implied) * 100;
  // Recommended prop: 4+ stars, a real posted price, and Good value at that price (same rule as team picks).
  const isRecProp = (r) => r.p.stars >= 4 && r.p.priceSrc === "real" && !r.p.noEdge && r.p.prob != null && r.p.implied != null && gap(r.p) >= 3;
  // Defense vs position: { avg, rank (1 = allows the fewest), n } for a stat that position really produces, else null.
  const POSG = { NBA: { PG: "G", SG: "G", G: "G", SF: "F", PF: "F", F: "F", GF: "F", C: "C" }, NHL: { C: "F", LW: "F", RW: "F", W: "F", F: "F", L: "F", R: "F", D: "D", LD: "D", RD: "D" }, NFL: { QB: "QB", RB: "RB", FB: "RB", WR: "WR", TE: "TE" } };
  const DVK = { NFL: { QB: ["passYds", "passTD"], RB: ["rushYds", "carries", "recYds", "rec"], WR: ["recYds", "rec"], TE: ["recYds", "rec"] }, NBA: { "*": ["pts", "reb", "ast", "threes"] }, NHL: { "*": ["pts", "g", "ast", "sog"] } };
  function dvp(ctx, L, oppAbbr, pos, key) {
    const d = ctx && ctx.dvp && ctx.dvp[L], pg = POSG[L] && POSG[L][String(pos || "").toUpperCase()]; if (!d || !pg) return null;
    const keys = DVK[L][pg] || DVK[L]["*"]; if (!keys || !keys.includes(key)) return null;
    const c = d.teams[oppAbbr] && d.teams[oppAbbr][pg] && d.teams[oppAbbr][pg][key];
    return c ? { avg: c[0], rank: c[1], n: d.n, pos: pg } : null;
  }
  const api = { dvp, UNIT, hitStats, build, isRecProp, isOut, statusIn, norm };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PropsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
