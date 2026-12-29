// ============================================================================
// EDGELINE CLV GRADING & SUMMARY (Backend/Tooling Only)
// Computes Closing Line Value in points and implied-probability percentage pts
// for live and shadow picks, and builds a compact CLV summary by league,
// market, star level, and factor.
// ============================================================================
import { writeFileSync, renameSync } from "node:fs";

export function impliedProb(odds) {
  if (odds == null || isNaN(odds)) return null;
  const x = Number(odds);
  return x < 0 ? (-x) / (-x + 100) : 100 / (x + 100);
}

export function computeClv(r) {
  if (!r || !r.close) return null;
  const openLine = r.first?.line ?? r.line;
  const openOdds = r.first?.odds ?? r.odds;
  const closeLine = r.close.line;
  const closeOdds = r.close.odds;

  let pts = null;
  if (r.market === "spread" && openLine != null && closeLine != null) {
    // Spread is stored from our side's perspective (e.g., +5.5 or -3.5)
    // Positive pts = we got a better number than close
    pts = Math.round((openLine - closeLine) * 100) / 100;
  } else if (r.market === "total" && openLine != null && closeLine != null) {
    pts = r.side === "over"
      ? Math.round((closeLine - openLine) * 100) / 100
      : Math.round((openLine - closeLine) * 100) / 100;
  }

  const impOpen = impliedProb(openOdds);
  const impClose = impliedProb(closeOdds);
  let probDelta = null;
  if (r.market === "moneyline" && impOpen != null && impClose != null) {
    // Higher closing implied prob on our side = market moved toward us = positive CLV
    probDelta = Math.round((impClose - impOpen) * 10000) / 100; // percentage points
  } else if (pts != null) {
    const ptWeight = r.L === "NHL" ? 8.0 : r.L === "NFL" ? 2.8 : 2.3;
    const pricePart = (impOpen != null && impClose != null) ? (impClose - impOpen) * 100 : 0;
    probDelta = Math.round((pts * ptWeight + pricePart) * 100) / 100;
  } else if (impOpen != null && impClose != null) {
    probDelta = Math.round((impClose - impOpen) * 10000) / 100;
  }

  const beat = pts != null ? (pts > 0 || (pts === 0 && (probDelta ?? 0) > 0.05)) : ((probDelta ?? 0) > 0.05);
  const same = pts != null ? (pts === 0 && Math.abs(probDelta ?? 0) <= 0.05) : (Math.abs(probDelta ?? 0) <= 0.05);
  return { pts, probDelta, beat, same };
}

function aggBucket(list) {
  let w = 0, l = 0, p = 0, units = 0;
  let clvN = 0, beat = 0, same = 0, probSum = 0, ptsSum = 0, ptsN = 0;
  for (const r of list) {
    if (r.result === "W") w++;
    else if (r.result === "L") l++;
    else if (r.result === "P") p++;
    units += (r.units || 0);
    const c = r.clv || computeClv(r);
    if (c) {
      clvN++;
      if (c.beat) beat++;
      if (c.same) same++;
      if (c.probDelta != null) probSum += c.probDelta;
      if (c.pts != null) { ptsSum += c.pts; ptsN++; }
    }
  }
  const dec = w + l;
  const clvDec = clvN - same;
  return {
    n: list.length,
    w, l, p,
    winPct: dec ? Math.round((w / dec) * 1000) / 10 : null,
    units: Math.round(units * 100) / 100,
    clvN,
    clvBeat: beat,
    clvSame: same,
    clvBeatPct: clvDec ? Math.round((beat / clvDec) * 1000) / 10 : null,
    avgProbDelta: clvN ? Math.round((probSum / clvN) * 100) / 100 : null,
    avgPts: ptsN ? Math.round((ptsSum / ptsN) * 100) / 100 : null,
  };
}

export function buildClvSummary(picksMap) {
  const graded = Object.values(picksMap || {}).filter((r) => r.result && !r.pulled);
  const rec = graded.filter((r) => r.recommended);
  const locks = graded.filter((r) => r.isLock);

  const byLeague = {};
  const byLeagueRec = {};
  for (const L of ["NFL", "NBA", "NHL", "MLB"]) {
    const lg = graded.filter((r) => r.L === L);
    if (lg.length) byLeague[L] = aggBucket(lg);
    const lgr = rec.filter((r) => r.L === L);
    if (lgr.length) byLeagueRec[L] = aggBucket(lgr);
  }

  const byMarket = {};
  const byMarketRec = {};
  for (const m of ["spread", "moneyline", "total"]) {
    const mk = graded.filter((r) => r.market === m);
    if (mk.length) byMarket[m] = aggBucket(mk);
    const mkr = rec.filter((r) => r.market === m);
    if (mkr.length) byMarketRec[m] = aggBucket(mkr);
  }

  const byStar = {};
  for (const s of [5, 4, 3, 2, 1]) {
    const st = graded.filter((r) => r.stars === s);
    if (st.length) byStar[String(s)] = aggBucket(st);
  }

  const byFactor = {};
  const factorKeys = [...new Set(graded.flatMap((r) => (r.reasons || []).map((x) => x.k)))].sort();
  for (const fk of factorKeys) {
    const fl = graded.filter((r) => (r.reasons || []).some((x) => x.k === fk));
    if (fl.length) byFactor[fk] = aggBucket(fl);
  }

  return {
    generatedAt: new Date().toISOString(),
    overall: aggBucket(graded),
    recommended: aggBucket(rec),
    locks: aggBucket(locks),
    byLeague,
    byLeagueRec,
    byMarket,
    byMarketRec,
    byStar,
    byFactor,
  };
}

export function writeClvSummary(filePath, picksMap) {
  const summary = buildClvSummary(picksMap);
  const tmp = filePath + ".tmp";
  writeFileSync(tmp, JSON.stringify(summary, null, 2) + "\n", "utf8");
  renameSync(tmp, filePath);
  return summary;
}
