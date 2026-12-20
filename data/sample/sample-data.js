// ============================================================================
// SAMPLE / MOCK DATA GENERATOR  —  NOT REAL STATS
// Everything produced by this file is deterministic demo data (seeded by team /
// game / player ids) so the UI can show advanced betting metrics before real
// sources are wired in. Every value from here is tagged src:"sample" and is
// rendered with an orange SAMPLE marker in the UI.
// To replace: implement the same functions against a real provider (odds API,
// betting-splits API, play-by-play/advanced stats API) in js/data-layer.js.
// ============================================================================
(function (global) {
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = hash(String(seed)); return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
  const half = (x) => Math.round(x * 2) / 2;
  function splitRec(n, pWin, R, pushRate) { let w = 0, l = 0, p = 0; for (let i = 0; i < n; i++) { const x = R(); if (x < pushRate) p++; else if (R() < pWin) w++; else l++; } return [w, l, p]; }
  function form(n, pWin, R) { const a = []; for (let i = 0; i < n; i++) a.push(R() < pWin ? "W" : "L"); return a; }

  // Team-level betting metrics (ATS, O/U, units, situational). gp = real games played.
  function teamBetting(league, team) {
    const R = rng("tb|" + league + "|" + team.id);
    const gp = Math.max(team.rec.gp || 0, 0) || 12;
    const strength = Math.max(-1, Math.min(1, (team.rec.diffpg || 0) / ({ NFL: 10, NBA: 10, NHL: 1, MLB: 1.5 }[league] || 5)));
    const pAts = 0.5 + strength * 0.08 + (R() - 0.5) * 0.16;
    const push = league === "NFL" ? 0.04 : league === "NBA" ? 0.02 : 0.0;
    const ats = splitRec(gp, pAts, R, push);
    const homeN = Math.round(gp / 2), roadN = gp - homeN;
    const favN = Math.round(gp * (0.5 + strength * 0.35)), dogN = gp - favN;
    const pOver = 0.5 + (R() - 0.5) * 0.2;
    const ouPush = league === "NFL" ? 0.03 : league === "NBA" ? 0.02 : 0.06;
    const atsUnits = r1((ats[0] * 0.909) - ats[1]);
    const mlUnits = r1((team.rec.w || 0) * (0.6 + R() * 0.5) - (team.rec.l || 0) * (0.85 + R() * 0.3));
    const out = {
      src: "sample",
      ats: { overall: ats, home: splitRec(homeN, pAts + 0.02, R, push), road: splitRec(roadN, pAts - 0.02, R, push),
        fav: splitRec(favN, pAts - 0.01, R, push), dog: splitRec(dogN, pAts + 0.01, R, push),
        last5: form(5, pAts, R), last10: splitRec(10, pAts, R, push) },
      atsDiff: r1((pAts - 0.5) * ({ NFL: 14, NBA: 16, NHL: 2.2, MLB: 3 }[league] || 10) + (R() - 0.5)),
      atsUnits, mlUnits, ouUnits: 0,
      ou: { overall: splitRec(gp, pOver, R, ouPush), home: splitRec(homeN, pOver + 0.03, R, ouPush), road: splitRec(roadN, pOver - 0.03, R, ouPush),
        fav: splitRec(favN, pOver, R, ouPush), dog: splitRec(dogN, pOver, R, ouPush) },
      avgTotalVsClose: r1((pOver - 0.5) * ({ NFL: 12, NBA: 18, NHL: 1.6, MLB: 2.4 }[league] || 8)),
      situational: {
        afterWin: splitRec(Math.round(gp * 0.45), pAts - 0.03, R, push), afterLoss: splitRec(Math.round(gp * 0.45), pAts + 0.04, R, push),
        division: splitRec(Math.round(gp * 0.35), pAts, R, push),
      },
    };
    out.ouUnits = r1(out.ou.overall[0] * 0.909 - out.ou.overall[1]);
    if (league === "NFL") { out.situational.primetime = splitRec(3 + Math.floor(R() * 3), pAts, R, push); out.situational.afterBye = splitRec(1 + Math.floor(R() * 3), pAts + 0.05, R, 0); }
    if (league === "NBA" || league === "NHL") { out.situational.backToBack = splitRec(3 + Math.floor(R() * 5), pAts - 0.06, R, push); out.situational.threeInFour = splitRec(1 + Math.floor(R() * 4), pAts - 0.05, R, push); out.situational.restAdv = splitRec(3 + Math.floor(R() * 6), pAts + 0.05, R, push); }
    if (league === "MLB") { out.situational.vsLHP = splitRec(40, pAts, R, 0); out.situational.dayGames = splitRec(50, pAts, R, 0); }
    out.situational.travel = splitRec(Math.round(gp * 0.2), pAts - 0.03, R, push);
    return out;
  }

  // League-specific efficiency / pace metrics that the free ESPN feed does not give us.
  function teamEfficiency(league, team) {
    const R = rng("eff|" + league + "|" + team.id);
    const s = Math.max(-1, Math.min(1, (team.rec.diffpg || 0) / ({ NFL: 10, NBA: 10, NHL: 1, MLB: 1.5 }[league] || 5)));
    const n = () => (R() - 0.5);
    if (league === "NFL") return { src: "sample", offEPA: r2(0.02 + s * 0.12 + n() * 0.08), defEPA: r2(-0.01 - s * 0.1 + n() * 0.08), successRate: r1(43 + s * 4 + n() * 4), yardsPerPlay: r1(5.3 + s * 0.6 + n() * 0.5), playsPerGame: r1(62 + n() * 8), secPerPlay: r1(28 + n() * 4) };
    if (league === "NBA") { const o = r1(114 + s * 4 + n() * 4), d = r1(114 - s * 4 + n() * 4); return { src: "sample", offRtg: o, defRtg: d, netRtg: r1(o - d), pace: r1(99 + n() * 6), efgPct: r1(54 + s * 2 + n() * 2) }; }
    if (league === "NHL") return { src: "sample", corsiPct: r1(50 + s * 3 + n() * 4), xGF60: r2(2.7 + s * 0.3 + n() * 0.3), xGA60: r2(2.7 - s * 0.3 + n() * 0.3), pdo: r1(100 + n() * 2.5) };
    if (league === "MLB") return { src: "sample", teamERA: r2(4.1 - s * 0.6 + n() * 0.6), teamOPS: (0.71 + s * 0.04 + n() * 0.04).toFixed(3), pitchesPerGame: Math.round(146 + n() * 10), bullpenERA: r2(4.0 - s * 0.4 + n() * 0.8) };
    return { src: "sample" };
  }

  // Game-level market data: extra sportsbook columns (fictional book names) and public betting splits.
  function gameMarket(league, game) {
    const R = rng("gm|" + game.id);
    const o = game.odds || {};
    const books = ["Sample Book A", "Sample Book B", "Sample Book C"].map((name, i) => {
      if (o.spreadHome == null && o.total == null && o.mlHome == null) return { name, src: "sample", unavailable: true };
      const step = league === "NFL" || league === "NBA" ? 0.5 : 0;
      const jitter = () => (R() < 0.4 ? 0 : (R() < 0.5 ? -step : step));
      const mlj = () => Math.round((R() - 0.5) * 16);
      const adjMl = (m) => m == null ? null : (m > 0 ? m + mlj() : m + mlj());
      return { name, src: "sample", spreadHome: o.spreadHome == null ? null : o.spreadHome + jitter(), spreadOdds: -110 + Math.round((R() - 0.5) * 10),
        total: o.total == null ? null : o.total + jitter(), totalOdds: -110 + Math.round((R() - 0.5) * 10), mlHome: adjMl(o.mlHome), mlAway: adjMl(o.mlAway) };
    });
    const pct = (base) => Math.max(8, Math.min(92, Math.round(base)));
    const homeTix = pct(50 + (R() - 0.5) * 60), homeMoney = pct(homeTix + (R() - 0.5) * 50);
    const overTix = pct(55 + (R() - 0.5) * 40), overMoney = pct(overTix + (R() - 0.5) * 40);
    const mlHomeTix = pct(50 + (R() - 0.5) * 60), mlHomeMoney = pct(mlHomeTix + (R() - 0.5) * 40);
    return { src: "sample", books, public: { spread: { homeTickets: homeTix, homeMoney }, total: { overTickets: overTix, overMoney }, ml: { homeTickets: mlHomeTix, homeMoney: mlHomeMoney } },
      h2hAts: { ats: splitRec(3 + Math.floor(R() * 4), 0.5, R, 0.05), ou: splitRec(3 + Math.floor(R() * 4), 0.5, R, 0.05) } };
  }

  // Player prop lines and hit rates. Projection comes from REAL season averages; the LINE is sample.
  function propLine(playerKey, projection, kind) {
    const R = rng("pp|" + playerKey + "|" + kind);
    if (projection == null) return null;
    const line = Math.max(0.5, half(projection * (0.88 + R() * 0.24)) || 0.5);
    const p = 0.5 + (projection - line) / Math.max(1, projection) * 0.8;
    const hits = (n) => { let h = 0; for (let i = 0; i < n; i++) if (R() < Math.max(0.1, Math.min(0.9, p))) h++; return h; };
    return { src: "sample", line, overOdds: -115 + Math.round((R() - 0.5) * 40), underOdds: -105 + Math.round((R() - 0.5) * 40),
      hitL5: [hits(5), 5], hitL10: [hits(10), 10], hitSeason: [hits(14), 14], homeHit: r1(40 + R() * 40), awayHit: r1(35 + R() * 40), vsOpp: [hits(3), 3] };
  }

  // Historical push rates on key numbers (illustrative sample values, NOT researched figures).
  const keyNumbers = { src: "sample", NFL: { 3: 9.1, 7: 5.8, 6: 2.9, 10: 2.7, 14: 2.4 }, NHL: { 1.5: 0 }, MLB: { 1.5: 0 } };

  global.SampleData = { teamBetting, teamEfficiency, gameMarket, propLine, keyNumbers, trackRecord: null };
})(typeof window !== "undefined" ? window : globalThis);
