// ============================================================================
// PREDICTION + PICK SCORING MODEL  (transparent, rule-based; DEMO, not validated)
// Pure functions. No DOM, no data fetching. Input interface:
//
// GameInput = {
//   league: "NFL"|"NBA"|"NHL"|"MLB",
//   home/away: TeamInput { winPct, homePct, roadPct, l10Pct, pfpg, papg, diffpg, abbr },
//   market: { spreadHome, total, mlHome, mlAway, spreadOddsHome, spreadOddsAway, overOdds, underOdds,
//             open: { spreadHome, total, mlHome, mlAway } } | null,     (real DraftKings via ESPN)
//   (No third-party prediction is an input. ESPN's matchup predictor was removed in v6.)
//   weather: { indoor, temp, gust, precip } | null,                       (real)
//   injuries: { home: n, away: n } | null,                               (real count)
//   rest: { home: days|null, away: days|null },                          (derived from real dates)
//   src: { atsTrend, situational, ouTrend } optional provenance overrides (e.g. "real" for NFL/nflverse)
//   sample: { atsHomePct, atsAwayPct, ouHomeOverPct, ouAwayOverPct,       (SAMPLE until real feeds exist)
//             situationalHomePct, situationalAwayPct, situationalHomeRec, situationalAwayRec }
//   keyPct: { 3: % of NFL games decided by exactly 3, ... } optional (real, nflverse)
// v6: any factor whose source is "sample" is SHOWN but NOT SCORED (counts as 0), so picks rest only on
// real data plus EdgeLine's own projection. Sharp-money splits are sample-only and were removed from scoring.
// }
// A real predictive model can replace predict() and scorePicks() as long as it
// returns the same output shapes.
// ============================================================================
(function (global) {
  const CFG = {
    NFL: { hfa: 1.6, sigmaM: 13.5, sigmaT: 10.5, keyNums: [3, 7, 6, 10, 14] },
    NBA: { hfa: 2.4, sigmaM: 12.5, sigmaT: 17, keyNums: [] },
    NHL: { hfa: 0.15, sigmaM: 2.3, sigmaT: 2.2, keyNums: [] },
    MLB: { hfa: 0.2, sigmaM: 4.2, sigmaT: 4.3, keyNums: [] },
  };
  // ---- FACTOR WEIGHTS (sum to 1.00 per market). Documented in README.txt. ----
  const WEIGHTS = {
    spread: { modelEdge: 0.33, recentForm: 0.13, homeRoadSplit: 0.12, lineMovement: 0.08, rest: 0.08, injuries: 0.06, keyNumber: 0.04, atsTrend: 0.09, situational: 0.07 },
    moneyline: { modelEdge: 0.38, recentForm: 0.16, homeRoadSplit: 0.15, lineMovement: 0.08, rest: 0.09, injuries: 0.07, situational: 0.07 },
    total: { modelEdge: 0.40, scoringEnv: 0.17, weather: 0.11, lineMovement: 0.09, rest: 0.05, injuries: 0.04, ouTrend: 0.14 },
  };
  const LABELS = { modelEdge: "Our projected score", recentForm: "Recent form", homeRoadSplit: "Home and road records", lineMovement: "Line movement", rest: "Rest advantage", injuries: "Injury count", keyNumber: "Key number", atsTrend: "ATS record (season)", situational: "ATS at home / on the road", sharpMoney: "Money vs tickets (sample)", scoringEnv: "Scoring environment", weather: "Weather", ouTrend: "O/U record" };
  const SRC = { modelEdge: "model", recentForm: "real", homeRoadSplit: "real", lineMovement: "real", rest: "derived", injuries: "real", keyNumber: "real", atsTrend: "sample", situational: "sample", sharpMoney: "sample", scoringEnv: "derived", weather: "real", ouTrend: "sample" };

  const clamp = (x, a = -1, b = 1) => Math.max(a, Math.min(b, x));
  function phi(x) { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }
  const implied = (odds) => odds == null ? null : odds < 0 ? -odds / (-odds + 100) : 100 / (odds + 100);
  const payout = (odds) => odds == null ? 100 / 110 : odds < 0 ? 100 / -odds : odds / 100;
  const ev = (p, odds) => p == null ? null : p * payout(odds) - (1 - p);
  function noVig(a, b) { const x = implied(a), y = implied(b); if (x == null || y == null) return null; return { a: x / (x + y), b: y / (x + y), hold: x + y - 1 }; }

  function predict(inp) {
    const c = CFG[inp.league]; const h = inp.home, a = inp.away;
    if (h.pfpg == null || a.pfpg == null) return null;
    const lgAvg = (h.pfpg + h.papg + a.pfpg + a.papg) / 4;
    const projHome = (h.pfpg + a.papg) / 2 + c.hfa / 2 + ((h.homePct ?? 0.5) - 0.5) * c.hfa * 0.5;
    const projAway = (a.pfpg + h.papg) / 2 - c.hfa / 2 + ((a.roadPct ?? 0.5) - 0.5) * c.hfa * 0.5;
    const formAdj = (((h.l10Pct ?? h.winPct ?? 0.5) - (a.l10Pct ?? a.winPct ?? 0.5)) * c.hfa) * 0.5;
    const margin = projHome - projAway + formAdj;
    const total = projHome + projAway;
    const m = inp.market || {};
    // Raw probabilities from the projection are pulled toward 50/50 (keep SHRINK of the model's
    // deviation) because a simple season-average model is noisy. The betting odds never move any
    // estimate; they are used only afterwards to measure value at the price.
    const SHRINK = 0.4;
    const mk = noVig(m.mlHome, m.mlAway);
    const rawWin = phi(margin / c.sigmaM), rawCover = m.spreadHome != null ? phi((margin + m.spreadHome) / c.sigmaM) : null, rawOver = m.total != null ? phi((total - m.total) / c.sigmaT) : null;
    const out = { projHome: (total + margin) / 2, projAway: (total - margin) / 2, margin, total, lgAvg, shrink: SHRINK, raw: { win: rawWin, cover: rawCover, over: rawOver },
      homeWinProb: 0.5 + (rawWin - 0.5) * SHRINK,
      homeCoverProb: rawCover == null ? null : 0.5 + (rawCover - 0.5) * SHRINK,
      overProb: rawOver == null ? null : 0.5 + (rawOver - 0.5) * SHRINK, market: mk };
    return out;
  }

  // Each factor returns { s: -1..1 favoring HOME (or OVER for totals), note } or null if data unavailable.
  function factorsFor(market, inp, pr) {
    const h = inp.home, a = inp.away, m = inp.market || {}, S = inp.sample || {}, c = CFG[inp.league];
    const f = {};
    const rA1 = Math.round(pr.projAway * 10) / 10, rH1 = Math.round(pr.projHome * 10) / 10, rM1 = Math.round((rH1 - rA1) * 10) / 10, rT1 = Math.round((rH1 + rA1) * 10) / 10;
    const projTxt = "We project " + a.abbr + " " + rA1.toFixed(1) + ", " + h.abbr + " " + rH1.toFixed(1);
    const byTxt = rM1 === 0 ? "even" : (rM1 > 0 ? h.abbr : a.abbr) + " by " + Math.abs(rM1).toFixed(1);
    if (market === "spread") f.modelEdge = pr.homeCoverProb == null ? null : { s: clamp((pr.homeCoverProb - 0.5) * 10), note: projTxt + " (" + byTxt + "). The line is " + favLine(m.spreadHome, h, a) + "." };
    if (market === "moneyline") f.modelEdge = { s: clamp((pr.homeWinProb - 0.5) * 10), note: projTxt + " (" + byTxt + "). From the score alone, " + h.abbr + " win about " + Math.round(pr.homeWinProb * 100) + "% of the time." };
    if (market === "total") f.modelEdge = pr.overProb == null ? null : { s: clamp((pr.overProb - 0.5) * 10), note: "We project " + rT1.toFixed(1) + " total " + (inp.league === "NHL" ? "goals" : inp.league === "MLB" ? "runs" : "points") + " vs a line of " + m.total + " (" + (rT1 >= m.total ? "+" : "") + (Math.round((rT1 - m.total) * 10) / 10).toFixed(1) + ")." };
    if (market !== "total") {
      f.recentForm = h.l10Pct == null || a.l10Pct == null ? null : { s: clamp((h.l10Pct - a.l10Pct) * 2), note: "Each team's own last " + (h.l10src === "L5" ? "5" : "10") + " games (not vs each other): " + (h.l10W != null && a.l10W != null ? h.abbr + " won " + h.l10W + " of " + h.l10N + ", " + a.abbr + " won " + a.l10W + " of " + a.l10N : h.abbr + " won " + Math.round(h.l10Pct * 100) + "%, " + a.abbr + " won " + Math.round(a.l10Pct * 100) + "%") };
      f.homeRoadSplit = h.homePct == null || a.roadPct == null ? null : { s: clamp((h.homePct - a.roadPct) * 1.5), note: (h.homeRec && a.roadRec ? h.abbr + " are " + h.homeRec + " at home; " + a.abbr + " are " + a.roadRec + " on the road" : h.abbr + " win " + Math.round(h.homePct * 100) + "% of home games; " + a.abbr + " win " + Math.round(a.roadPct * 100) + "% of road games") };
      f.situational = S.situationalHomePct == null ? null : { s: clamp((S.situationalHomePct - S.situationalAwayPct) * 3), note: "Against the spread: " + h.abbr + " at home " + (S.situationalHomeRec ? S.situationalHomeRec + " (" + Math.round(S.situationalHomePct * 100) + "%)" : Math.round(S.situationalHomePct * 100) + "%") + "; " + a.abbr + " on the road " + (S.situationalAwayRec ? S.situationalAwayRec + " (" + Math.round(S.situationalAwayPct * 100) + "%)" : Math.round(S.situationalAwayPct * 100) + "%") };
    }
    if (market === "spread") {
      f.atsTrend = S.atsHomePct == null ? null : { s: clamp((S.atsHomePct - S.atsAwayPct) * 3), note: (S.atsHomeRec && S.atsAwayRec ? "Against the spread this season: " + h.abbr + " " + S.atsHomeRec + ", " + a.abbr + " " + S.atsAwayRec : "Covered the spread this season: " + h.abbr + " " + Math.round(S.atsHomePct * 100) + "% of games, " + a.abbr + " " + Math.round(S.atsAwayPct * 100) + "%") };
      if (inp.league === "NFL" && m.spreadHome != null) f.keyNumber = keyNote(m.spreadHome, h, a, c, inp.keyPct);
    }
    // line movement: home spread falling (more negative) = market moving toward home
    if (market === "spread") f.lineMovement = m.open?.spreadHome == null || m.spreadHome == null ? null : { s: clamp((m.open.spreadHome - m.spreadHome) / (inp.league === "NFL" ? 3 : 2.5)), note: "Line moved from " + favLine(m.open.spreadHome, h, a) + " to " + favLine(m.spreadHome, h, a) + (m.open.spreadHome === m.spreadHome ? " (no change since it opened)" : " (toward " + (m.spreadHome < m.open.spreadHome ? h.abbr : a.abbr) + ")") };
    if (market === "moneyline") f.lineMovement = m.open?.mlHome == null || m.mlHome == null ? null : { s: clamp((implied(m.mlHome) - implied(m.open.mlHome)) * 8), note: m.open.mlHome === m.mlHome ? h.abbr + " moneyline unchanged at " + fmt(m.mlHome) : h.abbr + " moneyline moved from " + fmt(m.open.mlHome) + " to " + fmt(m.mlHome) };
    if (market === "total") f.lineMovement = m.open?.total == null || m.total == null ? null : { s: clamp((m.total - m.open.total) / (inp.league === "NBA" ? 4 : inp.league === "NFL" ? 3 : 0.5)), note: m.open.total === m.total ? "Total unchanged at " + m.total : "Total moved from " + m.open.total + " to " + m.total };
    const rH = inp.rest?.home, rA = inp.rest?.away;
    if (market !== "total") f.rest = rH == null || rA == null ? null : { s: clamp((Math.min(rH, 7) - Math.min(rA, 7)) / 3), note: "Days of rest: " + h.abbr + " " + rH + " vs " + a.abbr + " " + rA };
    else f.rest = rH == null || rA == null ? null : { s: clamp(((rH <= 1) + (rA <= 1)) * -0.4), note: (rH <= 1 || rA <= 1) ? "Back-to-back fatigue (lean under)" : "No back-to-back" };
    const iH = inp.injuries?.home, iA = inp.injuries?.away;
    if (market !== "total") f.injuries = iH == null ? null : { s: clamp((iA - iH) / 6), note: "Listed injuries: " + h.abbr + " " + iH + " vs " + a.abbr + " " + iA };
    else f.injuries = iH == null ? null : { s: clamp(-(iH + iA - 8) / 12), note: "Total listed injuries " + (iH + iA) };
    if (false) f.sharpMoney = S.sharpSpreadSide == null ? null : { s: S.sharpSpreadSide === "home" ? 0.7 : S.sharpSpreadSide === "away" ? -0.7 : 0, note: S.sharpSpreadSide ? "More money than tickets on " + (S.sharpSpreadSide === "home" ? h.abbr : a.abbr) : "No sharp divergence" };
    if (false) f.sharpMoney = S.sharpMlSide == null ? null : { s: S.sharpMlSide === "home" ? 0.6 : S.sharpMlSide === "away" ? -0.6 : 0, note: S.sharpMlSide ? "More money than tickets on " + (S.sharpMlSide === "home" ? h.abbr : a.abbr) : "No sharp divergence" };
    if (market === "total") {
      if (false) f.sharpMoney = S.sharpTotalSide == null ? null : { s: S.sharpTotalSide === "over" ? 0.7 : S.sharpTotalSide === "under" ? -0.7 : 0, note: S.sharpTotalSide ? "More money than tickets on the " + S.sharpTotalSide : "No sharp divergence" };
      f.scoringEnv = m.total == null ? null : { s: clamp(((h.pfpg + h.papg + a.pfpg + a.papg) / 2 - m.total) / (c.sigmaT * 0.6)), note: "These teams' games average " + ((h.pfpg + h.papg + a.pfpg + a.papg) / 2).toFixed(1) + " total " + (inp.league === "NHL" ? "goals" : inp.league === "MLB" ? "runs" : "points") + " this season" };
      const w = inp.weather;
      if (!w) f.weather = null; else if (w.indoor) f.weather = { s: 0, note: "Indoor / dome" };
      else if (w.temp == null) f.weather = null;
      else { let s = 0; const notes = []; if ((w.gust ?? 0) >= 15) { s -= 0.6; notes.push("wind " + w.gust + " mph"); } if (w.temp <= 32) { s -= 0.3; notes.push(w.temp + "°F"); } if ((w.precip ?? 0) >= 50) { s -= 0.3; notes.push("precip " + w.precip + "%"); } f.weather = { s: clamp(s), note: notes.length ? "Leans under: " + notes.join(", ") : w.temp + "°F, calm" }; }
      f.ouTrend = S.ouHomeOverPct == null ? null : { s: clamp(((S.ouHomeOverPct + S.ouAwayOverPct) / 2 - 0.5) * 4), note: "Games going over the total: " + h.abbr + " " + Math.round(S.ouHomeOverPct * 100) + "%, " + a.abbr + " " + Math.round(S.ouAwayOverPct * 100) + "%" };
    }
    return f;
  }
  const fmt = (x) => x == null ? "—" : x > 0 ? "+" + x : String(x);
  // "SF −10.5" style: the favorite and the points it gives (home spread in, team objects h/a)
  function favLine(sh, h, a) { if (sh == null) return "—"; if (sh === 0) return "a pick'em"; return (sh < 0 ? h.abbr : a.abbr) + " -" + Math.abs(sh); }
  // KEY NUMBER (NFL): many games end by exactly 3 or 7 (also 6, 10, 14). A half point either side of one matters.
  function keyNote(sh, h, a, c, keyPct) {
    const ab = Math.abs(sh), near = c.keyNums.find((k) => Math.abs(ab - k) <= 0.5);
    const share = (k) => keyPct && keyPct[k] != null ? " (about " + (Math.round(keyPct[k] * 10) / 10) + "% of NFL games end by exactly " + k + ")" : "";
    if (near == null || ab === 0) return { s: 0, note: "Neutral. The line (" + favLine(sh, h, a) + ") is not next to a common NFL winning margin like 3 or 7, so no half-point edge either way." };
    const fav = sh < 0 ? h : a, dog = sh < 0 ? a : h, homeFav = sh < 0 ? 1 : -1;
    if (ab === near) return { s: 0, note: "Neutral. The line sits right on " + near + share(near) + ". If " + fav.abbr + " win by exactly " + near + ", spread bets push (money back)." };
    if (ab < near) return { s: clamp(0.5 * homeFav), note: "Helps " + fav.abbr + ". " + near + " is a common winning margin" + share(near) + ", and at -" + ab + " a " + near + "-point " + fav.abbr + " win still covers." };
    return { s: clamp(-0.5 * homeFav), note: "Helps " + dog.abbr + ". " + near + " is a common winning margin" + share(near) + ", and at +" + ab + " " + dog.abbr + " still cover if they lose by exactly " + near + "." };
  }
  // Star cap from the size of the value vs the price, so stars and value can't disagree.
  // No value (EV <= 0) -> at most 2 stars; value under 1.5 pts -> at most 3; under 3 pts -> at most 4.
  function valueCap(prob, impliedP, noEdge) { if (noEdge || prob == null || impliedP == null) return 2; const e = (prob - impliedP) * 100; return e < 1.5 ? 3 : e < 3 ? 4 : 5; }

  function starsFor(conf) { return conf >= 72 ? 5 : conf >= 65 ? 4 : conf >= 60 ? 3 : conf >= 55 ? 2 : 1; }

  function scorePicks(inp, pr) {
    if (!pr || !inp.market) return [];
    const m = inp.market, out = [];
    for (const market of ["spread", "moneyline", "total"]) {
      if (market === "spread" && m.spreadHome == null) continue;
      if (market === "moneyline" && (m.mlHome == null || m.mlAway == null)) continue;
      if (market === "total" && m.total == null) continue;
      const raw = factorsFor(market, inp, pr), W = WEIGHTS[market];
      let sumAll = 0, home = 0;
      for (const k of Object.keys(W)) { sumAll += W[k]; if (raw[k]) home += W[k] * raw[k].s; }
      let side = home >= 0 ? (market === "total" ? "over" : "home") : (market === "total" ? "under" : "away");
      let sign = home >= 0 ? 1 : -1;
      const srcOf = (k) => (inp.src && inp.src[k]) || SRC[k];
      // Sample inputs are never scored: they show as "not used".
      for (const k of Object.keys(W)) if (raw[k] && srcOf(k) === "sample") raw[k] = null;
      home = 0; for (const k of Object.keys(W)) if (raw[k]) home += W[k] * raw[k].s;
      side = home >= 0 ? (market === "total" ? "over" : "home") : (market === "total" ? "under" : "away"); sign = home >= 0 ? 1 : -1;
      const factors = Object.keys(W).map((k) => ({ key: k, label: LABELS[k], weight: W[k], src: srcOf(k), available: !!raw[k],
        score: raw[k] ? raw[k].s * sign : 0, contribution: raw[k] ? W[k] * raw[k].s * sign : 0, note: raw[k] ? raw[k].note : (srcOf(k) === "sample" ? "Sample data only, so not used in this pick" : "Data unavailable") }));
      const strength = Math.abs(home) / sumAll; // 0..1
      const coverage = factors.filter((x) => x.available).reduce((s, x) => s + x.weight, 0) / sumAll;
      const sampleShare = factors.filter((x) => x.available && x.src === "sample").reduce((s, x) => s + x.weight, 0) / sumAll;
      const conf = Math.round(50 + 50 * strength);
      let prob, odds, line;
      if (market === "spread") { prob = side === "home" ? pr.homeCoverProb : 1 - pr.homeCoverProb; odds = side === "home" ? (m.spreadOddsHome ?? -110) : (m.spreadOddsAway ?? -110); line = side === "home" ? m.spreadHome : -m.spreadHome; }
      if (market === "moneyline") { prob = side === "home" ? pr.homeWinProb : 1 - pr.homeWinProb; odds = side === "home" ? m.mlHome : m.mlAway; line = null; }
      if (market === "total") { prob = side === "over" ? pr.overProb : 1 - pr.overProb; odds = side === "over" ? (m.overOdds ?? -110) : (m.underOdds ?? -110); line = m.total; }
      // Final probability = model probability + 0.10 x |bet score| (the other factors nudge the price-based estimate).
      const modelProb = prob; prob = prob == null ? null : Math.max(0.02, Math.min(0.98, prob + 0.10 * strength));
      const evv = ev(prob, odds); const noEdge = evv == null || evv <= 0;
      const ip = implied(odds), leanStars = starsFor(conf), cap = valueCap(prob, ip, noEdge);
      out.push({ market, side, line, odds, prob, modelProb, ev: evv, noEdge, implied: ip, confidence: conf, leanStars, valueCap: cap, stars: Math.min(cap, leanStars), score: home * sign,
        coverage, sampleShare, factors, pros: factors.filter((x) => x.contribution > 0.004).sort((a, b) => b.contribution - a.contribution),
        cons: factors.filter((x) => x.contribution < -0.004).sort((a, b) => a.contribution - b.contribution) });
    }
    return out;
  }

  // ---- PLAYER PROP PICKS: same system as team picks ----------------------------------------------
  // Weighted factor signals (-1..+1, + favors OVER) -> bet score; confidence = 50 + 50 x |score|;
  // same star thresholds; same value cap (valueCap); final probability =
  // model probability + 0.10 x |score|. Model probability = blend of a normal projection and the real
  // season hit rate, pulled toward 50/50 (same SHRINK 0.4 as team picks). The price is only used for value.
  const PROP_WEIGHTS = { projEdge: 0.33, hitL10: 0.15, hitSeason: 0.12, recentForm: 0.10, matchup: 0.12, venueSplit: 0.08, vsOpp: 0.05, lineMove: 0.05 };
  const PROP_LABELS = { projEdge: "Projection vs line", hitL10: "Hit rate, last 10", hitSeason: "Hit rate, season", recentForm: "Recent form (last 5)", matchup: "Opponent defense", venueSplit: "Home/road split", vsOpp: "Versus this opponent", lineMove: "Line movement" };
  const PROP_SRC = { projEdge: "model", hitL10: "real", hitSeason: "real", recentForm: "real", matchup: "derived", venueSplit: "real", vsOpp: "real", lineMove: "real" };
  const r1 = (x) => x == null ? "—" : (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10);
  // inp = { line, openLine, prices: {over, under} | null, priceSrc: "real"|"assumed", h: hitStats (see app.js), oppAbbr, oppAllowed, lgAllowed, venue: "home"|"away", unit }
  let scoreProp = function (inp) {
    const h = inp.h; if (!h || h.season.n < 3) return null;
    const line = inp.line, sd = h.sd, u = inp.unit || "";
    const proj = 0.5 * h.season.avg + 0.3 * (h.l10.avg ?? h.season.avg) + 0.2 * (h.l5.avg ?? h.season.avg);
    const rate = (x) => x.n ? x.hits / x.n : null;
    const f = {};
    f.projEdge = { s: clamp((proj - line) / sd / 1.5), note: "Projects " + r1(proj) + " " + u + " vs a line of " + line + " (" + (r1(proj) >= line ? "+" : "") + r1(r1(proj) - line) + "); season average " + r1(h.season.avg) };
    f.hitL10 = h.l10.n >= 4 ? { s: clamp((rate(h.l10) - 0.5) * 1.6), note: "Over " + line + " in " + h.l10.hits + " of last " + h.l10.n + " games (" + Math.round(rate(h.l10) * 100) + "%)" } : null;
    f.hitSeason = h.season.n <= h.l10.n ? null : { s: clamp((rate(h.season) - 0.5) * 1.6), note: "Over " + line + " in " + h.season.hits + " of " + h.season.n + " games this season (" + Math.round(rate(h.season) * 100) + "%)" };
    f.recentForm = h.l5.n >= 3 ? { s: clamp((h.l5.avg - h.season.avg) / sd * 0.8), note: "Last 5 avg " + r1(h.l5.avg) + " vs season " + r1(h.season.avg) + " (" + h.l5.vals.join(", ") + ")" } : null;
    const vs = inp.venue === "home" ? h.home : h.away;
    f.venueSplit = vs.n >= 3 ? { s: clamp((vs.avg - line) / sd / 1.5), note: (inp.venue === "home" ? "At home" : "On the road") + ": " + r1(vs.avg) + " avg, over in " + vs.hits + " of " + vs.n } : null;
    f.vsOpp = h.opp.n >= 1 ? { s: clamp((h.opp.avg - line) / sd / 1.5 * Math.min(1, h.opp.n / 3)), note: "vs " + inp.oppAbbr + " this season: " + h.opp.vals.join(", ") + " (over in " + h.opp.hits + " of " + h.opp.n + ")" } : null;
    if (inp.oppAllowed != null && inp.lgAllowed) { const ratio = inp.oppAllowed / inp.lgAllowed; f.matchup = { s: clamp((ratio - 1) * 4), note: inp.oppAbbr + " allow " + r1(inp.oppAllowed) + " " + (inp.allowUnit || "pts") + "/game vs league avg " + r1(inp.lgAllowed) + " (" + (ratio >= 1 ? "+" : "") + Math.round((ratio - 1) * 100) + "%)" }; } else f.matchup = null;
    f.lineMove = inp.openLine != null ? { s: clamp((line - inp.openLine) / sd * 2), note: inp.openLine === line ? "Line unchanged since open (" + line + ")" : "Line moved from " + inp.openLine + " to " + line + (line > inp.openLine ? " (market leaning over)" : " (market leaning under)") } : null;
    const W = PROP_WEIGHTS; let sumAll = 0, over = 0;
    for (const k of Object.keys(W)) { sumAll += W[k]; if (f[k]) over += W[k] * f[k].s; }
    const side = over >= 0 ? "over" : "under", sign = over >= 0 ? 1 : -1;
    const factors = Object.keys(W).map((k) => ({ key: k, label: PROP_LABELS[k], weight: W[k], src: PROP_SRC[k], available: !!f[k], score: f[k] ? f[k].s * sign : 0, contribution: f[k] ? W[k] * f[k].s * sign : 0, note: f[k] ? f[k].note : "Data unavailable" }));
    const strength = Math.abs(over) / sumAll;
    const coverage = factors.filter((x) => x.available).reduce((s, x) => s + x.weight, 0) / sumAll;
    const conf = Math.round(50 + 50 * strength);
    const pr = inp.prices || { over: -110, under: -110 };
    const mk = noVig(pr.over, pr.under); const mkOver = mk ? mk.a : 0.5;
    const rawOver = 0.6 * phi((proj - line) / sd) + 0.4 * ((h.season.hits + 1) / (h.season.n + 2));
    const SHRINK = 0.4; const pOver = 0.5 + (rawOver - 0.5) * SHRINK;
    const odds = side === "over" ? pr.over : pr.under;
    const modelProb = side === "over" ? pOver : 1 - pOver;
    const prob = Math.max(0.02, Math.min(0.98, modelProb + 0.10 * strength));
    const evv = ev(prob, odds), noEdge = evv == null || evv <= 0;
    const ip = implied(odds), leanStars = starsFor(conf), cap = valueCap(prob, ip, noEdge);
    return { side, line, odds, priceSrc: inp.priceSrc, prob, modelProb, rawOver, marketOver: mkOver, implied: ip, ev: evv, noEdge, confidence: conf, leanStars, valueCap: cap, stars: Math.min(cap, leanStars), score: over * sign, proj, sd, coverage, sampleShare: 0, factors,
      pros: factors.filter((x) => x.contribution > 0.004).sort((a, b) => b.contribution - a.contribution), cons: factors.filter((x) => x.contribution < -0.004).sort((a, b) => a.contribution - b.contribution) };
  }
  const scorePropRaw = scoreProp;
  scoreProp = function (inp) { const p = scorePropRaw(inp); if (p) capStarsByValue([p]); return p; }; // v23.7: props use the same Good-value rule for 4-5 stars

  // v23.7 (Jonathan, Dec 23, 2026): same rule for player props (applied in scoreProp). A pick can be 4 or 5 stars only when its price is "Good value"
  // (our chance is at least 3 points above break-even, the same cut-off as the VERDICT label in app.js).
  // "Some value", "Fair price" and "No value" picks are capped at 3 stars. Runs after both stacking layers.
  const priceVerdict = (p) => p.prob == null || p.implied == null ? null : (p.noEdge || (p.prob - p.implied) <= 0) ? "No value" : (p.prob - p.implied) * 100 < 1 ? "Fair price" : (p.prob - p.implied) * 100 < 3 ? "Some value" : "Good value";
  function capStarsByValue(picks) {
    if (!Array.isArray(picks)) return picks;
    for (const p of picks) {
      if (p.stars == null || p.stars <= 3) continue;
      if (priceVerdict(p) === "Good value") continue;
      p.starsBeforeValueCap = p.stars;
      p.stars = 3;
      p.valueCapped = true;
    }
    // v25.3.0: after the stacking layers, game totals stay at 3 stars or less.
    for (const p of picks) capTotal(p);
    return picks;
  }
  function capTotal(p) {
    if (!p || p.market !== "total") return p;
    if (p.stars != null && p.stars > 3) { p.starsBeforeTotalsCap = p.stars; p.stars = 3; }
    p.recommended = false;
    p.isLock = false;
    p.totalsCapNote = "Totals capped at 3★ while the totals model is reworked";
    return p;
  }

  global.Model = { CFG, WEIGHTS, LABELS, SRC, PROP_WEIGHTS, PROP_LABELS, PROP_SRC, predict, scorePicks, scoreProp, implied, noVig, ev, payout, phi, starsFor, valueCap, capStarsByValue, priceVerdict, capTotal };
})(typeof window !== "undefined" ? window : globalThis);
