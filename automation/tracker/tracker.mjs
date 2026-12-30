#!/usr/bin/env node
// ============================================================================
// EDGELINE SPORTS — HEADLESS DAILY PICK TRACKER
// Commands:
//   node tracker.mjs snapshot [--days=2]
//   node tracker.mjs grade
//   node tracker.mjs summary
//
// Reuses /workspace/sport-app-v9/js/model.js, js/espn-normalize.js,
// js/data-layer.js, js/tracker.js, data/real/nflverse-nfl.js, and
// data/sample/sample-data.js via vm sandbox so picks match the app exactly.
// ============================================================================
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_APP_DIR, LEAGUES, loadAppSandbox } from "./lib/app-bridge.mjs";
import { fetchPublicBets } from "./lib/fetch-public-bets.mjs";
import { snapshotProps, gradeProps, propExport } from "./lib/prop-picks.mjs";
import { addTeamIds, stampEnvelope } from "./lib/team-ids.mjs";
import { exportContracts } from "../tools/export-contracts.mjs";
import { computeClv, writeClvSummary } from "./lib/clv.mjs";
import { snapshotShadow, gradeShadow, loadShadowStore } from "./lib/shadow.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const PICKS_FILE = path.join(DATA_DIR, "picks.json");
const RECORD_JSON = path.join(DATA_DIR, "record.json");
const RECORD_JS = path.join(DATA_DIR, "record.js");
const PICKS_CSV = path.join(DATA_DIR, "picks.csv");
const SHADOW_FILE = path.join(DATA_DIR, "shadow-picks.json");
const CLV_SUMMARY_FILE = path.join(DATA_DIR, "clv-summary.json");

const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports";

// Local YYYY-MM-DD (matches app.js dkey(), using box local timezone America/Los_Angeles)
function localDateKey(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

function addDaysLocal(baseDate, offsetDays) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays, 12, 0, 0);
  return localDateKey(d);
}

async function fetchJSON(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
      if (res.status === 429) await new Promise((s) => setTimeout(s, 4000));
    } catch {
      // retry
    }
    await new Promise((s) => setTimeout(s, 700));
  }
  return null;
}

function ensureDirs() {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(BACKUP_DIR, { recursive: true });
}

function loadStore() {
  if (!existsSync(PICKS_FILE)) {
    return {
      schemaVersion: 1,
      source: "EdgeLine Sports headless tracker (ESPN public site API + DraftKings lines)",
      createdAt: new Date().toISOString(),
      lastSnapshotAt: null,
      lastGradeAt: null,
      picks: {},
      runs: [],
    };
  }
  return JSON.parse(readFileSync(PICKS_FILE, "utf8"));
}

function atomicWrite(filePath, content) {
  const tmp = filePath + ".tmp";
  writeFileSync(tmp, content, "utf8");
  renameSync(tmp, filePath);
}

function saveStore(store) {
  ensureDirs();
  // Shared data spine: envelope + ESPN team ids paired with the existing abbreviations.
  stampEnvelope(store);
  for (const r of Object.values(store.picks || {})) addTeamIds(r);
  const payload = JSON.stringify(store) + "\n";
  atomicWrite(PICKS_FILE, payload);
  const todayKey = localDateKey(new Date());
  const backupPath = path.join(BACKUP_DIR, `picks-${todayKey}.json`);
  atomicWrite(backupPath, payload);
  return backupPath;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// LOCK TIER (R5) — a filter on top of the model's existing output. Model math is untouched.
// A pick is a Lock only when ALL hold:
//   1. recommended (3+ stars with positive value at the price)
//   2. spread or moneyline (never a total)
//   3. modelEdge > 0 (our projected score agrees with the pick)
//   4. the picked team has at least 1 more day of rest than its opponent
// Rest = calendar days between the team's previous completed game this season and this game,
// from live ESPN team schedules, using the same Eastern game-day convention (UTC-5) as the
// Lock backtest in /workspace/edgeline-locks. If rest can't be determined, isLock = false.
// ---------------------------------------------------------------------------
const LOCK_RULE = "v25.3.0: Totals capped at 3★ while the totals model is reworked; totals are never recommended or Locks. R5+PD + v24.2: 5 stars, or 4 stars with a player-depth plus + recommended (4+ stars, positive value) + spread or moneyline (never totals) + modelEdge > 0 + picked team has at least 1 more day of rest than opponent + player depth not negative. Public betting is info only: it does not move stars and is not a Lock requirement or blocker. 3 stars or lower can never be a Lock.";
const PUBLIC_BETS_RULE = "Public betting (js/public-bets.js) is info only since v24.2: its direction (plus / minus / neutral) is still recorded for tracking, but it never changes stars and never helps or blocks a Lock.";
const PUBLIC_SPLITS_FILE = path.join(DATA_DIR, "public-splits.json");

// Append a dated copy of every split seen this run, so history builds up for later testing.
function storeSplitsHistory(data) {
  if (!data) return;
  let hist = { note: "Public betting splits captured at each tracker snapshot. Key: LEAGUE|away|home|startISO", snapshots: [] };
  if (existsSync(PUBLIC_SPLITS_FILE)) { try { hist = JSON.parse(readFileSync(PUBLIC_SPLITS_FILE, "utf8")); } catch {} }
  hist.snapshots.push({ fetchedAt: data.fetchedAt, leagues: data.leagues });
  if (hist.snapshots.length > 2000) hist.snapshots = hist.snapshots.slice(-2000);
  atomicWrite(PUBLIC_SPLITS_FILE, JSON.stringify(hist) + "\n");
}

function publicBetsRecord(p, a) {
  const q = p.publicBets || null;
  const pb = a && a.pb;
  const mk = pb && pb.markets ? pb.markets[p.market] : null;
  return {
    available: !!(q && q.available),
    direction: q ? q.direction : "neutral",
    ratingDelta: q ? q.ratingDelta : 0,
    depthDelta: q ? q.depthDelta : (p.playerDepth ? p.playerDepth.ratingDelta || 0 : 0),
    netDelta: q ? q.netDelta : null,
    starsBeforePublic: q ? q.starsBeforePublic : null,
    betsPct: q ? q.betsPct : null,
    moneyPct: q ? q.moneyPct : null,
    sides: mk || null,
    blocksLock: !!(q && q.blocksLock),
    source: pb ? pb.sourceName : null,
    sourceUpdatedAt: pb ? pb.updatedAt : null,
    summary: q ? q.summary : "",
    note: q ? q.note : "",
  };
}
const schedCache = new Map();

function etGameDay(iso) {
  return new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
}
function daysBetweenDays(d1, d2) {
  return Math.max(0, Math.round((new Date(d2 + "T12:00:00Z") - new Date(d1 + "T12:00:00Z")) / 864e5));
}

async function teamSchedule(L, app, tid) {
  const k = L + "|" + tid;
  if (!schedCache.has(k)) {
    schedCache.set(k, fetchJSON(ESPN_BASE + "/" + app.N.PATHS[L] + "/teams/" + tid + "/schedule"));
  }
  return schedCache.get(k);
}

// Returns { days, prevDate } or { days: null, reason }
async function restDaysFor(L, app, tid, abbr, game) {
  if (!tid) return { days: null, reason: "no ESPN team id for " + abbr };
  const s = await teamSchedule(L, app, tid);
  if (!s || !Array.isArray(s.events)) return { days: null, reason: "ESPN schedule unavailable for " + abbr };
  const gMs = new Date(game.date).getTime();
  const prev = s.events
    .filter((e) => e.id !== String(game.id) && e.competitions?.[0]?.status?.type?.completed && new Date(e.date).getTime() < gMs)
    .map((e) => e.date)
    .sort()
    .pop();
  if (!prev) return { days: null, reason: "no earlier completed game this season for " + abbr };
  return { days: daysBetweenDays(etGameDay(prev), etGameDay(game.date)), prevDate: prev };
}

// modelEdge from the pick's own factor list (score is already relative to the picked side).
function modelEdgeFromPick(p) {
  const f = (p.factors || []).find((x) => x.key === "modelEdge");
  return f && f.available && typeof f.score === "number" ? Math.round(f.score * 1000) / 1000 : null;
}

// modelEdge rebuilt from the values stored with a recorded pick (projection, line, side),
// using the same formula as js/model.js. Used only to backfill picks recorded before the Lock tier.
function modelEdgeFromStored(r, app) {
  const c = app.M.CFG[r.L];
  if (!c || !r.proj) return null;
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  const sign = r.side === "home" || r.side === "over" ? 1 : -1;
  const rd = (x) => Math.round(x * 1000) / 1000;
  if (r.market === "moneyline") return rd(clamp((app.M.phi(r.proj.margin / c.sigmaM) - 0.5) * 0.4 * 10) * sign);
  if (r.line == null) return null;
  if (r.market === "spread") {
    const sh = r.side === "home" ? r.line : -r.line;
    return rd(clamp((app.M.phi((r.proj.margin + sh) / c.sigmaM) - 0.5) * 0.4 * 10) * sign);
  }
  return rd(clamp((app.M.phi((r.proj.total - r.line) / c.sigmaT) - 0.5) * 0.4 * 10) * sign);
}

// v23.7 value cap (Jonathan, Dec 23, 2026): 4 or 5 stars need "Good value" (our chance at least 3 points
// above break-even). Ungraded stored picks are re-checked on every run: stars, rating, recommended flag and
// Lock flag. Graded picks and the record are never changed.
function priceVerdictOf(r) {
  if (r.prob == null || r.implied == null) return null;
  const e = (r.prob - r.implied) * 100;
  return (r.noEdge || e <= 0) ? "No value" : e < 1 ? "Fair price" : e < 3 ? "Some value" : "Good value";
}
function enforceValueCap(store, app) {
  const changed = [];
  for (const r of Object.values(store.picks || {})) {
    if (r.result || r.pulled) continue; // graded: history, untouched
    if (r.stars == null || r.stars <= 3) continue;
    if (priceVerdictOf(r) === "Good value") continue;
    const before = { stars: r.stars, recommended: !!r.recommended, isLock: !!r.isLock };
    r.starsBeforeValueCap = r.stars;
    r.stars = 3;
    r.rating = app.RATING(r);
    r.recommended = r.stars >= 4 && !r.noEdge;
    if (r.isLock === true) {
      r.isLock = false;
      r.lockReason = "Not a Lock under the current Lock rule: " + lockStarFails(r).concat(["the price is not Good value, so it stays at 3 stars"]).join("; ");
      r.lockRemovedAt = new Date().toISOString();
    }
    r.valueCapAppliedAt = new Date().toISOString();
    changed.push(r.id + " (" + before.stars + "* -> 3*, recommended " + before.recommended + " -> " + r.recommended + ", Lock " + before.isLock + " -> " + !!r.isLock + ")");
  }
  if (changed.length) console.log("  [stars] Value cap applied to " + changed.length + " ungraded pick(s): " + changed.join("; "));
  return changed;
}

// v25.3.0: totals for games that have not started are capped at 3 stars. Started and graded picks,
// pulled picks, and the official record stay exactly as saved.
const TOTALS_CAP_NOTE = "Totals capped at 3★ while the totals model is reworked";
function enforceTotalsCap(store, app) {
  const changed = [];
  const now = Date.now();
  for (const r of Object.values(store.picks || {})) {
    if (r.market !== "total" || r.result || r.pulled) continue;
    if (!(new Date(r.date).getTime() > now)) continue;
    if (!((r.stars != null && r.stars > 3) || r.recommended || r.isLock)) continue;
    r.starsBeforeTotalsCap = r.stars;
    if (r.stars != null && r.stars > 3) r.stars = 3;
    if (r.recommended) r.recommendedBeforeTotalsCap = true;
    r.recommended = false;
    if (r.isLock) {
      r.isLock = false;
      r.lockReason = "Not a Lock: " + TOTALS_CAP_NOTE;
      r.lockRemovedAt = new Date().toISOString();
    }
    r.totalsCapNote = TOTALS_CAP_NOTE;
    r.totalsCapAppliedAt = new Date().toISOString();
    r.rating = app.RATING(r);
    if (r.lockInputs) r.lockInputs.recommended = false;
    changed.push(r.id);
  }
  if (changed.length) console.log("  [stars] Totals cap applied to " + changed.length + " upcoming pick(s): " + changed.join("; "));
  return changed;
}

// v23.5 Lock star rule. Returns the list of failed star conditions (empty = passes).
function lockStarFails(rec) {
  const fails = [];
  const stars = Number(rec.stars);
  const recommended = rec.recommended !== false && stars >= 4 && !rec.noEdge;
  if (!recommended) fails.push("not a recommended pick (needs 4+ stars and positive value)");
  if (!(stars >= 5)) {
    if (stars === 4) {
      const plus = !!(rec.playerDepth && rec.playerDepth.direction === "plus"); // v24.2: player depth only
      if (!plus) fails.push("4-star pick without a player-depth plus");
    } else {
      fails.push((Number.isFinite(stars) ? stars : "?") + "-star pick (a Lock needs 5 stars, or 4 stars with a stacking-layer plus)");
    }
  }
  return fails;
}

// v23.5: a Lock flag, once set, is never recomputed, so re-check stored Locks against the star rule on every
// run. A stored Lock that breaks it is unflagged only if it is not graded yet (only the Lock fields change).
function enforceLockRule(store) {
  const changed = [];
  for (const r of Object.values(store.picks || {})) {
    if (r.isLock !== true) continue;
    // Already-graded picks are history: never unflag or recompute them (Jonathan, Dec 23, 2026).
    if (r.result) continue;
    const fails = lockStarFails(r);
    if (!fails.length) continue;
    r.isLock = false;
    r.lockReason = "Not a Lock under the current Lock rule: " + fails.join("; ");
    r.lockRemovedAt = new Date().toISOString();
    changed.push(r.id);
  }
  if (changed.length) console.log("  [locks] Unflagged " + changed.length + " stored Lock(s) that break the Lock star rule: " + changed.join(", "));
  return changed;
}

async function computeLock(L, app, game, rec, modelEdge, modelEdgeSrc) {
  const [rh, ra] = await Promise.all([
    restDaysFor(L, app, game.home?.id, rec.home, game),
    restDaysFor(L, app, game.away?.id, rec.away, game),
  ]);
  const sideTeam = rec.side === "home" || rec.side === "away" ? rec.side : null;
  const restPicked = sideTeam === "home" ? rh.days : sideTeam === "away" ? ra.days : null;
  const restOpp = sideTeam === "home" ? ra.days : sideTeam === "away" ? rh.days : null;
  const restAdv = restPicked != null && restOpp != null ? restPicked - restOpp : null;
  const inputs = {
    rule: "R5",
    recommended: !!rec.recommended,
    market: rec.market,
    side: rec.side,
    modelEdge,
    modelEdgeSrc,
    restHome: rh.days,
    restAway: ra.days,
    restPicked,
    restOpp,
    restAdv,
    prevGameHome: rh.prevDate || null,
    prevGameAway: ra.prevDate || null,
    restSrc: "ESPN team schedule, calendar days between games (Eastern game day)",
  };
  const fails = [];
  // v23.5 Lock rule (Jonathan, Dec 21 + Dec 23, 2026): a Lock is 5 stars, or 4 stars with at least one
  // stacking-layer plus (player depth or public betting). It must also be recommended (4+ stars, positive value).
  // 3 stars or lower can never be a Lock. Uses the pick's final stored stars.
  fails.push(...lockStarFails(rec));
  if (rec.playerDepth && rec.playerDepth.direction === "minus") fails.push("player depth works against this pick (" + rec.playerDepth.summary + ")");
  if (false && rec.publicBets && rec.publicBets.direction === "minus") fails.push("public betting works against this pick (" + (rec.publicBets.summary || "public clearly against our side") + ")");
  if (rec.market === "total") fails.push("totals are never Locks");
  if (rec.market !== "total") {
    if (modelEdge == null) fails.push("modelEdge unavailable");
    else if (!(modelEdge > 0)) fails.push("our projected score does not agree with the pick (modelEdge " + modelEdge + ")");
    if (restAdv == null) fails.push("rest unknown: " + [rh.reason, ra.reason].filter(Boolean).join("; "));
    else if (restAdv < 1) fails.push("picked team does not have at least 1 more day of rest (" + restPicked + " vs " + restOpp + ")");
  }
  return {
    isLock: fails.length === 0,
    lockReason: fails.length ? fails.join("; ") : "Lock: recommended side pick, projected score agrees, rest advantage " + restAdv + " day(s)",
    lockInputs: inputs,
  };
}

function summarizeGroup(recs, app) {
  const valid = recs.filter((r) => r.result !== "V" && !app.isVoid(r));
  const voided = recs.filter((r) => r.result === "V" || app.isVoid(r));
  const graded = valid.filter((r) => r.result === "W" || r.result === "L" || r.result === "P");
  const pending = valid.filter((r) => !r.result);
  const w = graded.filter((r) => r.result === "W").length;
  const l = graded.filter((r) => r.result === "L").length;
  const p = graded.filter((r) => r.result === "P").length;
  const units = round2(graded.reduce((s, r) => s + (r.units || 0), 0));
  const decided = w + l;
  const winPct = decided > 0 ? round2((w / decided) * 100) : null;
  const roiPct = graded.length > 0 ? round2((units / graded.length) * 100) : null;
  const withClv = graded.map((r) => ({ r, c: app.clv(r) })).filter((x) => x.c);
  const clv = {
    n: withClv.length,
    beat: withClv.filter((x) => x.c.beat).length,
    same: withClv.filter((x) => x.c.same).length,
    missing: graded.filter((r) => r.closeChecked && !r.close).length,
    waiting: graded.filter((r) => !r.closeChecked).length,
  };
  return {
    total: recs.length,
    graded: graded.length,
    pending: pending.length,
    voided: voided.length,
    w,
    l,
    p,
    units,
    winPct,
    roiPct,
    clv,
  };
}

function lockGroup(recs, app) {
  const s = summarizeGroup(recs, app);
  const graded = recs.filter((r) => r.result === "W" || r.result === "L" || r.result === "P");
  const withImp = graded.filter((r) => r.implied != null);
  s.breakEvenPct = withImp.length ? round2((withImp.reduce((a, r) => a + r.implied, 0) / withImp.length) * 100) : null;
  s.standardBreakEvenPct = 52.4;
  s.winPctVsBreakEven = s.winPct != null && s.breakEvenPct != null ? round2(s.winPct - s.breakEvenPct) : null;
  return s;
}

function buildLockBreakdown(locks, app, all) {
  const byLeague = {};
  for (const L of LEAGUES) byLeague[L] = lockGroup(locks.filter((r) => r.L === L), app);
  const byMarket = {};
  for (const m of ["spread", "moneyline"]) byMarket[m] = lockGroup(locks.filter((r) => r.market === m), app);
  return {
    rule: LOCK_RULE,
    flagged: all.filter((r) => r.isLock !== undefined).length,
    notFlagged: all.filter((r) => r.isLock === undefined).length,
    overall: lockGroup(locks, app),
    byLeague,
    byMarket,
    picks: locks.map((r) => ({
      id: r.id, L: r.L, localDate: r.localDate, date: r.date, game: r.away + " @ " + r.home, label: r.label,
      line: r.line, odds: r.odds, stars: r.stars,
      modelEdge: r.lockInputs?.modelEdge ?? null, restPicked: r.lockInputs?.restPicked ?? null, restOpp: r.lockInputs?.restOpp ?? null,
      result: r.result || null, units: r.result ? r.units : null,
    })),
  };
}

function buildBreakdowns(recs, app) {
  const byLeague = {};
  for (const L of LEAGUES) {
    byLeague[L] = summarizeGroup(recs.filter((r) => r.L === L), app);
  }
  const byMarket = {};
  for (const m of ["spread", "moneyline", "total"]) {
    byMarket[m] = summarizeGroup(recs.filter((r) => r.market === m), app);
  }
  const byStars = {};
  for (const s of [5, 4, 3, 2, 1]) {
    byStars[s + "★"] = summarizeGroup(recs.filter((r) => r.stars === s), app);
  }
  const byRating = {};
  for (const rt of ["Strong", "Solid", "Lean", "No value"]) {
    byRating[rt] = summarizeGroup(recs.filter((r) => r.rating === rt), app);
  }
  const byVerdict = {};
  for (const vd of ["Good value", "Some value", "Fair price", "No value"]) {
    byVerdict[vd] = summarizeGroup(recs.filter((r) => r.verdict === vd || (vd === "Some value" && r.verdict === "Small value")), app); // v23.9: "Small value" renamed "Some value"; older saved picks keep the old label
  }
  const byPlayerDepth = {};
  for (const dir of ["plus", "neutral", "minus"]) {
    byPlayerDepth[dir] = summarizeGroup(recs.filter((r) => r.playerDepth && r.playerDepth.direction === dir), app);
  }
  const byPublicBets = {};
  for (const dir of ["plus", "neutral", "minus"]) {
    byPublicBets[dir] = summarizeGroup(recs.filter((r) => r.publicBets && r.publicBets.available && r.publicBets.direction === dir), app);
  }
  byPublicBets.noData = summarizeGroup(recs.filter((r) => r.publicBets && !r.publicBets.available), app);
  byPublicBets.notTracked = recs.filter((r) => !r.publicBets).length;
  return {
    overall: summarizeGroup(recs, app),
    byLeague,
    byMarket,
    byStars,
    byRating,
    byVerdict,
    byPlayerDepth,
    byPublicBets,
  };
}

function buildExports(store, app) {
  ensureDirs();
  const allStored = Object.values(store.picks).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const all = allStored.filter((r) => !r.pulled); // v24.0: pulled picks count in no record
  const pulledPicks = allStored.filter((r) => r.pulled).map((r) => ({ id: r.id, L: r.L, gid: r.gid, date: r.date, localDate: r.localDate, away: r.away, home: r.home, market: r.market, side: r.side, line: r.line, odds: r.odds, label: r.label, stars: r.stars, verdict: r.verdict, recommendedBeforePull: !!r.recommendedBeforePull, pulled: true, pulledAt: r.pulledAt, pulledReason: r.pulledReason, pulledLine: r.pulledLine, ...(r.pulledByInjury ? { pulledByInjury: true } : {}) }));
  const recommended = all.filter((r) => r.recommended);
  const bestOnly = all.filter((r) => r.isBestPick);

  const generatedAt = new Date().toISOString();
  const firstSavedAt = all.length ? all.reduce((m, r) => (r.savedAt < m ? r.savedAt : m), all[0].savedAt) : null;

  // Browser Proof-page compatible map (same shape as localStorage "edgeline.picks.v1")
  const proofPicksMap = {};
  for (const r of recommended) {
    proofPicksMap[r.id] = {
      id: r.id,
      L: r.L,
      gid: r.gid,
      date: r.date,
      away: r.away,
      home: r.home,
      market: r.market,
      side: r.side,
      line: r.line,
      odds: r.odds,
      conf: r.conf,
      stars: r.stars,
      label: r.label,
      prob: r.prob,
      implied: r.implied,
      reasons: r.reasons,
      first: r.first,
      savedAt: r.savedAt,
      updatedAt: r.savedAt,
      ...(r.result ? { result: r.result, units: r.units, final: r.final, gradedAt: r.gradedAt } : {}),
      ...(r.closeChecked ? { close: r.close, closeChecked: true, closeAt: r.closeAt } : {}),
    };
  }

  const record = {
    schemaVersion: 1,
    sourceMachine: "edgeline",
    generatedAt,
    firstSavedAt,
    lastSnapshotAt: store.lastSnapshotAt,
    lastGradeAt: store.lastGradeAt,
    source: store.source,
    notes: {
      lockRule: LOCK_RULE,
      publicBetsRule: PUBLIC_BETS_RULE,
      recommendedRule: "From v25.3.0 (Dec 28, 2026): Totals capped at 3★ while the totals model is reworked; only spreads and moneylines can be recommended. 4+ stars with positive expected value from v22 on (matches the web app Proof page). Picks saved before v22 used 3+ stars and keep their original Recommended flag.",
      allPicksRule: "Every pre-game spread, moneyline, and total pick produced by EdgeLine's model at snapshot time, never overwritten.",
    },
    recommended: buildBreakdowns(recommended, app),
    allPicks: buildBreakdowns(all, app),
    locks: buildLockBreakdown(all.filter((r) => r.isLock === true), app, all),
    bestPicksOnly: buildBreakdowns(bestOnly, app),
    picks: all,
    pulledPicks,
    proofPicksMap,
  };
  try { record.props = propExport(); } catch (e) { console.log("  [props] export failed: " + e.message); } // v25.1: recommended player props

  // Shared data spine: pair ESPN team ids with abbreviations on every exported pick (pulled and proof picks included).
  for (const r of record.picks || []) addTeamIds(r);
  for (const r of record.pulledPicks || []) addTeamIds(r);
  for (const r of Object.values(record.proofPicksMap || {})) addTeamIds(r);
  if (record.props) { for (const r of record.props.picks || []) addTeamIds(r); for (const r of record.props.pulled || []) addTeamIds(r); }

  atomicWrite(RECORD_JSON, JSON.stringify(record) + "\n");
  atomicWrite(
    RECORD_JS,
    `// EdgeLine Sports live track record export. Generated ${generatedAt}\nwindow.EDGELINE_LIVE_RECORD = ${JSON.stringify(record)};\n`
  );
  // Shared data spine: refresh data/contracts/*.json (never fails the tracker).
  try { exportContracts(); } catch (e) { console.log("  [contracts] export failed: " + e.message); }

  // CSV export
  const cols = [
    "id",
    "local_date",
    "date",
    "league",
    "game",
    "pick",
    "market",
    "side",
    "line",
    "odds",
    "provider",
    "base_stars",
    "stars",
    "player_depth_dir",
    "player_depth_delta",
    "player_depth_summary",
    "public_bets_dir",
    "public_bets_delta",
    "public_bets_pct",
    "public_money_pct",
    "public_bets_source",
    "rating",
    "verdict",
    "recommended",
    "is_best_pick",
    "isLock",
    "lock_reason",
    "lock_model_edge",
    "lock_rest_home",
    "lock_rest_away",
    "lock_flagged_at",
    "prob",
    "implied",
    "ev",
    "confidence",
    "saved_at",
    "close_line",
    "close_odds",
    "clv",
    "result",
    "units",
    "final_score",
    "void_reason",
    "reasons",
  ];
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const rows = all.map((r) => {
    const c = app.clv(r);
    const obj = {
      id: r.id,
      local_date: r.localDate,
      date: r.date,
      league: r.L,
      game: r.away + " @ " + r.home,
      pick: r.label,
      market: r.market,
      side: r.side,
      line: r.line ?? "",
      odds: r.odds ?? "",
      provider: r.provider || "",
      base_stars: r.baseStars ?? r.stars,
      stars: r.stars,
      player_depth_dir: r.playerDepth ? r.playerDepth.direction : "",
      player_depth_delta: r.playerDepth ? r.playerDepth.ratingDelta : "",
      player_depth_summary: r.playerDepth ? r.playerDepth.summary : "",
      public_bets_dir: r.publicBets ? (r.publicBets.available ? r.publicBets.direction : "no data") : "",
      public_bets_delta: r.publicBets ? r.publicBets.ratingDelta : "",
      public_bets_pct: r.publicBets && r.publicBets.betsPct != null ? r.publicBets.betsPct : "",
      public_money_pct: r.publicBets && r.publicBets.moneyPct != null ? r.publicBets.moneyPct : "",
      public_bets_source: r.publicBets && r.publicBets.source ? r.publicBets.source : "",
      rating: r.rating,
      verdict: r.verdict || "",
      recommended: r.recommended ? "yes" : "no",
      is_best_pick: r.isBestPick ? "yes" : "no",
      isLock: r.isLock === undefined ? "" : r.isLock ? "yes" : "no",
      lock_reason: r.lockReason || "",
      lock_model_edge: r.lockInputs && r.lockInputs.modelEdge != null ? r.lockInputs.modelEdge : "",
      lock_rest_home: r.lockInputs && r.lockInputs.restHome != null ? r.lockInputs.restHome : "",
      lock_rest_away: r.lockInputs && r.lockInputs.restAway != null ? r.lockInputs.restAway : "",
      lock_flagged_at: r.lockFlaggedAt || "",
      prob: r.prob != null ? (r.prob * 100).toFixed(1) + "%" : "",
      implied: r.implied != null ? (r.implied * 100).toFixed(1) + "%" : "",
      ev: r.ev != null ? round2(r.ev * 100) + "%" : "",
      confidence: r.conf,
      saved_at: r.savedAt,
      close_line: r.close && r.close.line != null ? r.close.line : "",
      close_odds: r.close && r.close.odds != null ? r.close.odds : "",
      clv: c ? c.pts + (c.kind === "price" ? " price pts" : " pts") : r.closeChecked ? "close not available" : "",
      result: r.result || "pending",
      units: r.result ? r.units : "",
      final_score: r.final || "",
      void_reason: r.voidReason || "",
      reasons: (r.reasons || []).map((x) => x.l).join("; "),
    };
    return cols.map((col) => q(obj[col])).join(",");
  });
  atomicWrite(PICKS_CSV, [cols.join(","), ...rows].join("\r\n") + "\r\n");

  return record;
}


// v24.3: injury history + newly-Out key players (for "Pulled, key injury").
const INJ_HIST_FILE = path.join(DATA_DIR, "injury-history.json");
const INJ_SEEN_FILE = path.join(DATA_DIR, "injury-status-latest.json");
const outTier = (st) => /^(out|injured reserve|ir|suspension|suspended)/i.test(String(st || ""));
function currentInjuries(app) {
  const teams = {}; // L|abbr -> [{name,pos,status,date}]
  for (const L of LEAGUES) {
    let gs = []; try { gs = app.D.getLeague(L).games || []; } catch {}
    for (const g of gs) {
      if (!g.injuries) continue;
      for (const sd of ["away", "home"]) {
        const t = g[sd]; if (!t) continue;
        const k = L + "|" + t.abbr;
        const list = (g.injuries[sd] || []).map((i) => ({ name: i.name, pos: i.pos || null, status: i.status || null, date: i.date || null }));
        if (!teams[k] || g.state === "pre") teams[k] = list;
      }
    }
  }
  return teams;
}
function recordInjuryHistory(app) {
  const now = new Date().toISOString();
  const teams = currentInjuries(app);
  let hist = { note: "Injury status history. Each run stores the teams whose injury list changed since the previous run (player, status, source update time). latest = full list at the last run.", runs: [] , latest: {} };
  if (existsSync(INJ_HIST_FILE)) { try { hist = JSON.parse(readFileSync(INJ_HIST_FILE, "utf8")); } catch {} }
  const prev = hist.latest || {};
  const key = (i) => (i.name || "") + "";
  const changes = {};
  for (const k of new Set([...Object.keys(teams), ...Object.keys(prev)])) {
    const a = prev[k] || [], b = teams[k] || [];
    const am = new Map(a.map((i) => [key(i), i.status])), bm = new Map(b.map((i) => [key(i), i.status]));
    const ch = [];
    for (const i of b) { if (!am.has(key(i))) ch.push({ name: i.name, pos: i.pos, from: null, to: i.status, date: i.date }); else if (am.get(key(i)) !== i.status) ch.push({ name: i.name, pos: i.pos, from: am.get(key(i)), to: i.status, date: i.date }); }
    for (const i of a) if (!bm.has(key(i))) ch.push({ name: i.name, pos: i.pos, from: i.status, to: "removed from list", date: null });
    if (ch.length) changes[k] = { list: b, changes: ch };
  }
  hist.runs.push({ at: now, changedTeams: Object.keys(changes).length, changes });
  if (hist.runs.length > 3000) hist.runs = hist.runs.slice(-3000);
  hist.latest = teams;
  hist.updatedAt = now;
  stampEnvelope(hist);
  atomicWrite(INJ_HIST_FILE, JSON.stringify(hist) + "\n");
  console.log("  [injuries] history saved: " + Object.keys(changes).length + " team(s) changed");
}
// players newly Out since the pick was saved: Out/IR now, and not Out/IR in the injury factors saved with the pick
function newlyOutKey(r, a) {
  const d = a && a.depth; if (!d || !d.available) return [];
  const saved = [].concat((r.playerDepth && r.playerDepth.awayFactors) || [], (r.playerDepth && r.playerDepth.homeFactors) || []);
  const savedOut = new Set(saved.filter((f) => /—\s*(Out|IR|Injured Reserve|Doubtful)\b/i.test(String(f)) && !/Questionable/i.test(String(f))).map((f) => String(f).split(" (")[0].trim().toLowerCase()));
  const res = [];
  for (const sd of ["away", "home"]) for (const p of ((d[sd] && d[sd].keyOut) || [])) {
    if (!outTier(p.status)) continue;
    if (!(p.isStar || (p.weight || 0) >= 0.75)) continue;
    if (savedOut.has(String(p.name).toLowerCase())) continue;
    res.push({ name: p.name, team: d[sd].abbr, status: p.status });
  }
  return res;
}

// v24.3: Upset watch tracking (info only). A side is flagged when it has 10% or less of the moneyline bets
// AND 10% or less of the moneyline money, AND the line moved toward it since open (spread moved in its
// favor, or its moneyline price shortened). Later rule, not built: it may move stars only once it is over
// 60% on 10+ graded games.
const UPSET_FILE = path.join(DATA_DIR, "upset-watch.json");
const UPSET_RULE = "Upset watch (info only, no star changes): a side with 10% or less of moneyline bets AND 10% or less of moneyline money, and the line moved toward it since open. Tracked only; it can move stars later only once it is over 60% on 10+ graded games.";
function loadUpset() { if (existsSync(UPSET_FILE)) { try { return JSON.parse(readFileSync(UPSET_FILE, "utf8")); } catch {} } return { rule: UPSET_RULE, flags: [] }; }
const mlImpT = (o) => (o == null || !isFinite(+o) || +o === 0 ? null : (+o > 0 ? 100 / (+o + 100) : -o / (-o + 100)));
function upsetFlagsFor(L, g, pb) {
  const o = g.odds; if (!pb || !pb.markets || !pb.markets.moneyline || !o || !o.open) return [];
  const ml = pb.markets.moneyline, out = [];
  for (const sd of ["away", "home"]) {
    const m = ml[sd]; if (!m || m.bets == null || m.money == null) continue;
    if (!(m.bets <= 10 && m.money <= 10)) continue;
    let movedBy = null;
    if (o.open.spreadHome != null && o.spreadHome != null) {
      const toward = sd === "home" ? o.open.spreadHome - o.spreadHome : o.spreadHome - o.open.spreadHome;
      if (toward > 0) movedBy = "spread";
    }
    if (!movedBy) { const k = sd === "home" ? "mlHome" : "mlAway"; const oi = mlImpT(o.open[k]), ni = mlImpT(o[k]); if (oi != null && ni != null && ni > oi + 1e-9) movedBy = "moneyline"; }
    if (!movedBy) continue;
    out.push({ side: sd, betsPct: m.bets, moneyPct: m.money, movedBy,
      openSpreadHome: o.open.spreadHome ?? null, spreadHome: o.spreadHome ?? null,
      openMlAway: o.open.mlAway ?? null, openMlHome: o.open.mlHome ?? null, mlAway: o.mlAway ?? null, mlHome: o.mlHome ?? null });
  }
  return out;
}
function recordUpsetWatch(app) {
  const store = loadUpset(); const seen = new Set(store.flags.map((f) => f.key));
  const now = Date.now(); let added = 0;
  for (const L of LEAGUES) {
    let gs = []; try { gs = app.D.getLeague(L).games || []; } catch {}
    for (const g of gs) {
      if (g.state !== "pre" || new Date(g.date).getTime() <= now) continue;
      let pb = null; try { const an = app.analyze(L, g); pb = an ? an.pb : null; } catch { pb = null; }
      for (const f of upsetFlagsFor(L, g, pb)) {
        const key = L + "|" + g.id + "|" + f.side;
        if (seen.has(key)) { const e = store.flags.find((x) => x.key === key); if (e) e.lastSeenAt = new Date().toISOString(); continue; }
        seen.add(key);
        store.flags.push(Object.assign({ key, L, gid: String(g.id), date: g.date, away: g.away.abbr, home: g.home.abbr, team: g[f.side].abbr, flaggedAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), mlResult: null, atsResult: null }, f));
        added++;
      }
    }
  }
  store.rule = UPSET_RULE;
  atomicWrite(UPSET_FILE, JSON.stringify(store, null, 1) + "\n");
  console.log("  [upset watch] " + added + " new flag(s), " + store.flags.length + " tracked");
}
async function gradeUpsetWatch() {
  const store = loadUpset(); const now = Date.now(); let graded = 0;
  for (const f of store.flags) {
    if (f.mlResult && f.atsResult) continue;
    if (new Date(f.date).getTime() > now) continue;
    const j = await fetchJSON(`${ESPN_BASE}/${({ NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" })[f.L]}/summary?event=${f.gid}`);
    const comp = j && j.header && j.header.competitions && j.header.competitions[0];
    if (!comp || !comp.status || !comp.status.type || !comp.status.type.completed) continue;
    const h = (comp.competitors || []).find((x) => x.homeAway === "home"), a = (comp.competitors || []).find((x) => x.homeAway === "away");
    const hs = h && h.score != null ? Number(h.score) : NaN, as = a && a.score != null ? Number(a.score) : NaN;
    if (isNaN(hs) || isNaN(as)) continue;
    const mine = f.side === "home" ? hs : as, theirs = f.side === "home" ? as : hs;
    f.final = f.away + " " + as + " - " + f.home + " " + hs;
    f.mlResult = mine > theirs ? "W" : mine < theirs ? "L" : "P";
    if (f.spreadHome != null) { const line = f.side === "home" ? f.spreadHome : -f.spreadHome; const m = mine + line - theirs; f.atsResult = m > 0 ? "W" : m < 0 ? "L" : "P"; f.spreadLine = line; }
    else f.atsResult = "n/a";
    f.gradedAt = new Date().toISOString(); graded++;
  }
  atomicWrite(UPSET_FILE, JSON.stringify(store, null, 1) + "\n");
  console.log("  [upset watch] graded " + graded + " flag(s)");
}
function upsetSummary() {
  const store = loadUpset();
  const rec = (k) => { const w = store.flags.filter((f) => f[k] === "W").length, l = store.flags.filter((f) => f[k] === "L").length, p = store.flags.filter((f) => f[k] === "P").length; return w + "-" + l + (p ? "-" + p : ""); };
  console.log("\nUPSET WATCH (info only): " + store.flags.length + " flagged side(s); moneyline " + rec("mlResult") + ", spread " + rec("atsResult"));
  for (const f of store.flags) console.log("  " + f.L + " " + f.away + " @ " + f.home + " " + f.team + ": " + f.betsPct + "% bets, " + f.moneyPct + "% money; ML " + (f.mlResult || "pending") + ", spread " + (f.atsResult || "pending") + (f.final ? " (" + f.final + ")" : ""));
}

// SPAB-55 (Jonathan, Dec 25, 2026): key-injury pull. "only pull if against us and means something."
// A saved recommended pick is pulled before tip-off when a player on the side we backed is newly confirmed
// Out / Injured Reserve / Doubtful AND that player is a key player: a team leader in the game's ESPN leaders
// list, the starting QB (NFL), or the expected starting goalie (NHL). For totals, only a newly Out/Doubtful
// key scorer (offensive leader or starting QB) pulls, and only an Over, because a missing scorer works
// against the Over and helps the Under. An opponent's injury helps our side pick, so it never pulls.
// Questionable / Day-To-Day never pulls. A player already Out/Doubtful when the pick was saved never pulls.
// The status must agree between the data the tracker loaded and data/real/espn-snapshot.js.
const SNAPSHOT_FILE = path.join(__dirname, "..", "..", "data", "real", "espn-snapshot.js");
const SNAPSHOT_MAX_AGE_MS = 6 * 3600 * 1000;
const injNorm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
function injTier2(st) {
  const s = String(st || "").toLowerCase().trim();
  if (!s) return "other";
  if (/^(out|injured reserve|ir\b)/.test(s) || /\binjured reserve\b/.test(s)) return "out";
  if (/^doubtful/.test(s)) return "doubtful";
  if (/^(questionable|day-to-day|dtd|probable|game[- ]time)/.test(s)) return "questionable";
  return "other";
}
const isOutOrDoubtful = (st) => { const t = injTier2(st); return t === "out" || t === "doubtful"; };
let snapshotCache;
function loadSnapshotForInjuries() {
  if (snapshotCache !== undefined) return snapshotCache;
  snapshotCache = null;
  try {
    const txt = readFileSync(SNAPSHOT_FILE, "utf8");
    const at = txt.indexOf("window.ESPN_SNAPSHOT");
    const snap = JSON.parse(txt.slice(txt.indexOf("=", at) + 1).trim().replace(/;\s*$/, ""));
    snapshotCache = snap;
  } catch (e) { console.log("  [injury pull] snapshot unreadable: " + e.message); }
  return snapshotCache;
}
function snapshotGame(L, gid) {
  const snap = loadSnapshotForInjuries();
  if (!snap || !snap.leagues || !snap.leagues[L]) return null;
  const t = new Date(snap.fetchedAt || 0).getTime();
  if (!t || Date.now() - t > SNAPSHOT_MAX_AGE_MS) return null; // stale snapshot: cannot verify
  return (snap.leagues[L].games || []).find((g) => String(g.id) === String(gid)) || null;
}
// status of a player on a team at the time the pick was saved, from the injury history (null = not listed)
function statusAtSave(L, abbr, name, savedAt) {
  let hist = null;
  try { hist = JSON.parse(readFileSync(INJ_HIST_FILE, "utf8")); } catch { return { known: false }; }
  const runs = (hist.runs || []).filter((x) => new Date(x.at).getTime() <= new Date(savedAt).getTime());
  if (!runs.length) return { known: false };
  const k = L + "|" + abbr;
  const state = new Map();
  for (const run of runs) {
    const c = run.changes && run.changes[k];
    if (!c) continue;
    if (Array.isArray(c.list)) { state.clear(); for (const i of c.list) state.set(injNorm(i.name), i.status); }
  }
  // a team never listed in changes before savedAt had an empty list only if it appears later; treat as known-empty
  return { known: true, status: state.has(injNorm(name)) ? state.get(injNorm(name)) : null };
}
function savedFactorsSayOut(r, name) {
  const saved = [].concat((r.playerDepth && r.playerDepth.awayFactors) || [], (r.playerDepth && r.playerDepth.homeFactors) || []);
  const n = injNorm(name);
  return saved.some((f) => injNorm(String(f).split(" (")[0]) === n && /—\s*(Out|IR|Injured Reserve|Doubtful)\b/i.test(String(f)) && !/Questionable|Day-To-Day/i.test(String(f)));
}
const OFFENSE_CATS = new Set(["pointspergame", "passingyards", "rushingyards", "receivingyards", "goals", "points", "assists"]);
function keyRole(L, g, sd, inj, forTotal) {
  const leaders = (g.leaders && g.leaders[sd]) || [];
  const pos = String(inj.pos || "").toUpperCase();
  const hit = leaders.filter((l) => (inj.id && l.playerId && String(l.playerId) === String(inj.id)) || injNorm(l.player) === injNorm(inj.name));
  if (forTotal) {
    if (hit.some((l) => OFFENSE_CATS.has(String(l.cat || "").toLowerCase()))) return "team scoring leader";
    if (L === "NFL" && pos === "QB" && leaders.some((l) => String(l.cat || "").toLowerCase() === "passingyards" && injNorm(l.player) === injNorm(inj.name))) return "starting QB";
    return null;
  }
  if (hit.length) return "team leader";
  if (L === "NFL" && pos === "QB") {
    const passLeader = leaders.find((l) => String(l.cat || "").toLowerCase() === "passingyards");
    if (!passLeader) return "starting QB";
  }
  if (L === "NHL" && pos === "G") {
    const gl = (g.goalies && g.goalies[sd]) || [];
    const exp = gl.find((x) => /expected|confirmed|probable|starter/i.test(String(x.status || "")));
    const top = exp || gl.slice().sort((a, b) => (b.gp || 0) - (a.gp || 0))[0];
    if (top && injNorm(top.name) === injNorm(inj.name)) return "starting goalie";
  }
  return null;
}
// returns [{name, team, status, role}] of newly Out/Doubtful key players that hurt this pick
function keyInjuryAgainst(r, g) {
  if (!r.recommended) return [];
  const sg = snapshotGame(r.L, r.gid);
  if (!sg || !sg.injuries) return [];
  const out = [];
  let sides;
  if (r.market === "total") { if (r.side !== "over") return []; sides = ["away", "home"]; }
  else sides = [r.side === "home" ? "home" : "away"];
  for (const sd of sides) {
    const team = g[sd] && g[sd].abbr;
    const live = (g.injuries && g.injuries[sd]) || [];
    const snapList = (sg.injuries && sg.injuries[sd]) || [];
    for (const inj of live) {
      if (!inj || !inj.name || !isOutOrDoubtful(inj.status)) continue;
      const snapInj = snapList.find((x) => (inj.id && x.id && String(x.id) === String(inj.id)) || injNorm(x.name) === injNorm(inj.name));
      if (!snapInj || !isOutOrDoubtful(snapInj.status)) continue; // not confirmed by the snapshot
      const role = keyRole(r.L, sg.leaders ? sg : g, sd, inj, r.market === "total");
      if (!role) continue;
      // already out when saved?
      if (savedFactorsSayOut(r, inj.name)) continue;
      const at = statusAtSave(r.L, team, inj.name, r.savedAt);
      if (at.known) { if (at.status && isOutOrDoubtful(at.status)) continue; }
      else if (inj.date && new Date(inj.date).getTime() <= new Date(r.savedAt).getTime()) continue; // no history: an older Out listing counts as already out
      out.push({ name: inj.name, team, status: snapInj.status, role });
    }
  }
  return out;
}
function keyInjuryReason(list) {
  const parts = list.slice(0, 2).map((x) => x.name + (/^doubtful/i.test(String(x.status)) ? " listed doubtful" : /reserve/i.test(String(x.status)) ? " placed on injured reserve" : " ruled out"));
  return "Pulled · " + parts.join(" and ") + (list.length > 2 ? " and others" : "");
}

// v24.0 (Jonathan, Dec 23, 2026): pre-game re-check. Up until a game starts, every saved ungraded pick is
// re-run on the current line and odds. A recommended pick is pulled when the line moved 2+ points against
// our side (spreads and totals), when the moneyline price got at least 6 percentage points worse (about the
// same as a 2-point spread move, since 1 point is worth roughly 3 points of win chance), or when the
// re-checked pick is no longer recommended with Good value. A line move in our favor never pulls a pick.
// Pulled picks are removed from recommended, never graded and left out of every record.
const ML_PULL_GAP = 0.06;
const impliedOf = (o) => (o == null ? null : o < 0 ? -o / (-o + 100) : 100 / (o + 100));
const fmtLine = (x) => (x > 0 ? "+" + x : String(x));
const fmtOdds = (x) => (x > 0 ? "+" + x : String(x));
function lineAgainst(r, curLine) {
  if (r.line == null || curLine == null) return 0;
  if (r.market === "spread") return r.line - curLine; // picked side's line: smaller is worse
  if (r.market === "total") return r.side === "over" ? curLine - r.line : r.line - curLine;
  return 0;
}
async function recheckSavedPicks(store, app) {
  const now = Date.now();
  const pulled = [];
  const games = {};
  for (const L of LEAGUES) { try { for (const g of app.D.getLeague(L).games || []) games[L + "|" + g.id] = g; } catch {} }
  for (const r of Object.values(store.picks)) {
    if (r.result || r.pulled) continue;
    if (new Date(r.date).getTime() <= now) continue; // started: left alone
    const g = games[r.L + "|" + r.gid];
    if (!g || g.state !== "pre" || !g.odds) continue;
    let a = null;
    try { a = app.analyze(r.L, g); } catch { a = null; }
    if (!a || !a.picks) continue;
    const cur = a.picks.find((p) => p.market === r.market);
    if (!cur) continue;
    const reasons = [];
    let pulledLine = null;
    if (r.market === "moneyline") {
      const curOdds = cur.side === r.side ? cur.odds : null;
      if (curOdds != null && r.odds != null) {
        const worse = impliedOf(curOdds) - impliedOf(r.odds);
        if (worse >= ML_PULL_GAP) { reasons.push("Price moved from " + fmtOdds(r.odds) + " to " + fmtOdds(curOdds)); pulledLine = curOdds; }
      }
    } else {
      const curLine = cur.side === r.side || r.market === "total" ? cur.line : cur.line == null ? null : -cur.line; // v25.1: a total is the same number for both sides (was flipped to a minus)
      const against = lineAgainst(r, curLine);
      if (against >= 2) {
        reasons.push(r.market === "total" ? "Line moved from " + r.line + " to " + curLine : "Line moved from " + fmtLine(r.line) + " to " + fmtLine(curLine));
        pulledLine = curLine;
      }
    }
    let injuryPull = null;
    if (r.recommended) {
      const verdict = app.VERDICT(cur);
      const stillGood = cur.side === r.side && cur.stars >= 4 && !cur.noEdge && verdict === "Good value";
      if (!stillGood) {
        const newly = newlyOutKey(r, a);
        const depthWorse = cur.playerDepth && (cur.playerDepth.direction === "minus" || (r.playerDepth && r.playerDepth.direction !== "minus" && cur.playerDepth.ratingDelta < (r.playerDepth.ratingDelta || 0)));
        if (newly.length && cur.side === r.side && depthWorse) {
          injuryPull = "Pulled, key injury: " + newly.slice(0, 2).map((x) => x.name + " (" + x.team + ")").join(" and ") + (newly.length > 2 ? " and others" : "") + (newly.length === 1 ? " is" : " are") + " now " + (newly.every((x) => /reserve/i.test(x.status)) ? "on injured reserve" : "out") + ". Now " + cur.stars + " star" + (cur.stars === 1 ? "" : "s") + ", no longer a recommended pick with good value.";
        } else reasons.push(cur.side !== r.side ? "Re-check now leans the other side" : "Re-check no longer rates it a recommended pick with good value");
      }
    }
    let keyInj = [];
    if (!reasons.length && !injuryPull) {
      try { keyInj = keyInjuryAgainst(r, g); } catch (e) { keyInj = []; console.log("  [injury pull] check failed for " + r.id + ": " + e.message); }
      if (!keyInj.length) continue;
    }
    if ((reasons.length || injuryPull) && r.recommended) { try { keyInj = keyInjuryAgainst(r, g); } catch { keyInj = []; } }
    r.pulled = true;
    r.pulledAt = new Date().toISOString();
    r.pulledReason = injuryPull ? injuryPull + (reasons.length ? " " + reasons.join(". ") + "." : "") : reasons.join(". ") + ".";
    if (injuryPull) r.pulledByInjury = true;
    if (keyInj.length) {
      const kr = keyInjuryReason(keyInj);
      r.pulledReason = !reasons.length && !injuryPull ? kr : kr + ". " + r.pulledReason;
      r.pulledByInjury = true;
      r.pulledInjuryPlayers = keyInj.map((x) => ({ name: x.name, team: x.team, status: x.status, role: x.role }));
    }
    r.pulledLine = pulledLine;
    if (r.recommended) { r.recommendedBeforePull = true; r.recommended = false; }
    if (r.isLock) { r.isLock = false; }
    pulled.push(r.id + ": " + r.pulledReason);
  }
  if (pulled.length) console.log("  [re-check] Pulled " + pulled.length + " pick(s): " + pulled.join("; "));
  else console.log("  [re-check] No saved picks pulled.");
  return pulled.length;
}

async function runSnapshot(app, opts) {
  const now = new Date();
  const days = opts.days || 2; // today + tomorrow
  const targetDates = new Set();
  for (let d = 0; d < days; d++) targetDates.add(addDaysLocal(now, d));
  const sortedDates = [...targetDates].sort();

  console.log(`[snapshot] Starting at ${now.toISOString()} (local dates: ${sortedDates.join(", ")})`);
  let pbData = null;
  try {
    pbData = await fetchPublicBets();
    if (app.setPublicBets) app.setPublicBets(pbData);
    storeSplitsHistory(pbData);
    for (const L of LEAGUES) { const lg = pbData.leagues[L]; console.log(`  [public bets] ${L}: ${lg ? lg.games.length + " game(s) from " + (lg.source === "dk" ? "DraftKings splits" : "Action Network fallback") : "unavailable"}`); }
  } catch (e) {
    console.log(`  [public bets] fetch failed (${e.message}); using the last saved splits file if it is fresh enough`);
  }
  const store = loadStore();
  const totalsCapFixed = enforceTotalsCap(store, app);
  const valueCapFixed = enforceValueCap(store, app);
  const lockRuleFixed = enforceLockRule(store);

  const report = {
    at: now.toISOString(),
    targetDates: sortedDates,
    leagues: {},
    totalNew: 0,
    totalExisting: 0,
    totalRecommendedNew: 0,
  };

  for (const L of LEAGUES) {
    const lRep = {
      status: "in-season",
      gamesInWindow: 0,
      upcomingInWindow: 0,
      startedOrFinalInWindow: 0,
      gamesWithOdds: 0,
      gamesMissingOdds: [],
      partialMarkets: [],
      newPicks: 0,
      existingPicks: 0,
      recommendedNew: 0,
      error: null,
    };

    try {
      const data = await app.N.fetchLeague(L, fetchJSON, { concurrency: 6, now });
      app.D.applyUpdate(L, data, "live");
      const lg = app.D.getLeague(L);
      lRep.status = lg.status;

      if (!lg.games.length) {
        console.log(`  ${L}: offseason / no scheduled games`);
        report.leagues[L] = lRep;
        continue;
      }

      if (L === "MLB" && app.PD && lg.games.length) {
        for (const dk of sortedDates) {
          try {
            const md = await app.PD.fetchMlbScheduleDepth(dk, fetchJSON);
            if (md && !md.offseason) app.PD.attachMlbDepth(lg.games, md);
          } catch {}
        }
      }
      const inWindow = lg.games.filter((g) => targetDates.has(localDateKey(g.date)));
      lRep.gamesInWindow = inWindow.length;

      for (const g of inWindow) {
        const startMs = new Date(g.date).getTime();
        if (g.state !== "pre" || startMs <= now.getTime()) {
          lRep.startedOrFinalInWindow++;
          continue;
        }
        lRep.upcomingInWindow++;

        if (!g.odds) {
          lRep.gamesMissingOdds.push(`${g.away.abbr} @ ${g.home.abbr} (${localDateKey(g.date)}, id ${g.id})`);
          continue;
        }
        lRep.gamesWithOdds++;

        const a = app.analyze(L, g);
        if (!a || !a.pr) {
          lRep.gamesMissingOdds.push(`${g.away.abbr} @ ${g.home.abbr} (missing team stats)`);
          continue;
        }

        const expectedMarkets = ["spread", "moneyline", "total"];
        const gotMarkets = new Set(a.picks.map((p) => p.market));
        const missingMarkets = expectedMarkets.filter((m) => !gotMarkets.has(m));
        if (missingMarkets.length) {
          lRep.partialMarkets.push(
            `${g.away.abbr} @ ${g.home.abbr} (${localDateKey(g.date)}): missing ${missingMarkets.join(", ")}`
          );
        }

        const best = app.bestPick(a);

        for (const p of a.picks) {
          if (p.line === undefined) continue;
          if (app.isVoid({ market: p.market, line: p.line, L })) continue;

          const id = `${L}|${g.id}|${p.market}`;
          if (store.picks[id]) {
            lRep.existingPicks++;
            report.totalExisting++;
            continue; // append-only: NEVER overwrite a recorded pick
          }

          const nowIso = new Date().toISOString();
          const label = app.pickLabel(L, g, p, a);
          const rating = app.RATING(p);
          const verdict = app.VERDICT(p);
          // v22: Recommended = 4+ stars with positive value (was 3+). Only new picks; saved picks keep their flag.
          if (p.market === "total") app.M.capTotal(p);
          const recommended = p.market !== "total" && p.stars >= 4 && !p.noEdge;
          
          const isBestPick = !!(best && best.market === p.market && best.side === p.side);
          const reasons = (p.pros || []).slice(0, 6).map((f) => ({ k: f.key, l: f.label }));
          const oddsVal = p.odds ?? -110;

          store.picks[id] = {
            id,
            L,
            gid: g.id,
            date: g.date,
            localDate: localDateKey(g.date),
            away: g.away.abbr,
            home: g.home.abbr,
            awayName: g.away.name,
            homeName: g.home.name,
            market: p.market,
            side: p.side,
            line: p.line,
            odds: oddsVal,
            provider: g.odds.provider || "ESPN",
            label,
            baseStars: p.baseStars ?? p.stars,
            stars: p.stars,
            starsBeforeValueCap: p.starsBeforeValueCap ?? null,
            playerDepth: p.playerDepth || null,
            publicBets: publicBetsRecord(p, a),
            leanStars: p.leanStars,
            valueCap: p.valueCap,
            rating,
            verdict,
            recommended,
            ...(p.market === "total" ? { totalsCapNote: TOTALS_CAP_NOTE, ...(p.starsBeforeTotalsCap != null ? { starsBeforeTotalsCap: p.starsBeforeTotalsCap } : {}) } : {}),
            isBestPick,
            noEdge: !!p.noEdge,
            conf: p.confidence,
            score: round2(p.score * 1000) / 1000,
            prob: p.prob != null ? Math.round(p.prob * 10000) / 10000 : null,
            modelProb: p.modelProb != null ? Math.round(p.modelProb * 10000) / 10000 : null,
            implied: p.implied != null ? Math.round(p.implied * 10000) / 10000 : null,
            ev: p.ev != null ? Math.round(p.ev * 10000) / 10000 : null,
            coverage: p.coverage != null ? round2(p.coverage) : null,
            proj: {
              away: round2(a.pr.projAway),
              home: round2(a.pr.projHome),
              margin: round2(a.pr.margin),
              total: round2(a.pr.total),
            },
            reasons,
            first: { line: p.line, odds: oddsVal, at: nowIso },
            savedAt: nowIso,
            result: null,
            units: null,
            final: null,
            homeScore: null,
            awayScore: null,
            gradedAt: null,
            voidReason: null,
            close: null,
            closeChecked: false,
            closeAt: null,
          };

          const lock = await computeLock(L, app, g, store.picks[id], modelEdgeFromPick(p), "model factor at snapshot");
          Object.assign(store.picks[id], lock);

          lRep.newPicks++;
          report.totalNew++;
          if (recommended) {
            lRep.recommendedNew++;
            report.totalRecommendedNew++;
          }
        }
      }

      console.log(
        `  ${L}: ${lRep.upcomingInWindow} upcoming game(s) in window (${lRep.gamesWithOdds} with odds, ${lRep.gamesMissingOdds.length} missing odds) -> ${lRep.newPicks} new pick(s) (${lRep.recommendedNew} recommended 4★+), ${lRep.existingPicks} already recorded`
      );
      if (lRep.gamesMissingOdds.length) {
        console.log(`    Missing odds: ${lRep.gamesMissingOdds.join("; ")}`);
      }
      if (lRep.partialMarkets.length) {
        console.log(`    Partial markets: ${lRep.partialMarkets.join("; ")}`);
      }
    } catch (err) {
      lRep.error = err.message;
      console.error(`  ${L}: FAILED — ${err.message}`);
    }

    report.leagues[L] = lRep;
  }

  await recheckSavedPicks(store, app);
  try { recordInjuryHistory(app); } catch (e) { console.log("  [injuries] history failed: " + e.message); }
  try { snapshotProps(app, (g) => targetDates.has(localDateKey(g.date)), localDateKey); } catch (e) { console.log("  [props] snapshot failed: " + e.message); }
  try { recordUpsetWatch(app); } catch (e) { console.log("  [upset watch] failed: " + e.message); }
  try { const sh = await snapshotShadow(SHADOW_FILE, app, DEFAULT_APP_DIR, targetDates, localDateKey, (tid) => teamSchedule("NHL", app, tid)); console.log(`  [shadow] ${sh.added} new shadow pick(s) (${sh.total} total in shadow-picks.json)`); } catch (e) { console.log("  [shadow] snapshot failed: " + e.message); }

  // Backfill the Lock flag onto picks recorded before the Lock tier existed.
  // Only games that have not started; only Lock fields are added; nothing else changes.
  const backfill = { checked: 0, flagged: 0, locks: 0, skippedStarted: 0, skippedNoGameData: 0 };
  const needBackfill = Object.values(store.picks).filter((r) => r.isLock === undefined);
  if (needBackfill.length) {
    const gameLookup = {};
    for (const L of LEAGUES) {
      try {
        const lg = app.D.getLeague(L);
        for (const g of lg.games || []) gameLookup[L + "|" + g.id] = g;
      } catch {}
    }
    for (const r of needBackfill) {
      backfill.checked++;
      if (new Date(r.date).getTime() <= Date.now()) { backfill.skippedStarted++; continue; }
      const g = gameLookup[r.L + "|" + r.gid];
      if (!g) { backfill.skippedNoGameData++; continue; }
      const lock = await computeLock(r.L, app, g, r, modelEdgeFromStored(r, app), "rebuilt from stored projection, line and side");
      Object.assign(r, lock, { lockFlaggedAt: new Date().toISOString() });
      backfill.flagged++;
      if (lock.isLock) backfill.locks++;
    }
    console.log(`  [locks] Backfill: ${backfill.flagged} unstarted pick(s) flagged (${backfill.locks} Lock), ${backfill.skippedStarted} already started (left alone), ${backfill.skippedNoGameData} without current game data.`);
  }
  report.lockBackfill = backfill;
  const newLocks = Object.values(store.picks).filter((r) => r.isLock && r.savedAt >= now.toISOString());
  console.log(`  [locks] New Lock(s) this snapshot: ${newLocks.length}` + (newLocks.length ? " — " + newLocks.map((r) => `${r.L} ${r.away} @ ${r.home} ${r.label}`).join("; ") : ""));

  store.lastSnapshotAt = new Date().toISOString();
  store.runs.push({ type: "snapshot", ...report });
  if (store.runs.length > 200) store.runs = store.runs.slice(-200);

  const backupPath = saveStore(store);
  buildExports(store, app);

  console.log(
    `[snapshot] Done. Recorded ${report.totalNew} new pick(s) (${report.totalRecommendedNew} recommended 4★+ with value). Total stored: ${Object.keys(store.picks).length}.`
  );
  console.log(`[snapshot] Saved: ${PICKS_FILE} (backup: ${backupPath})`);
  return report;
}

async function runGrade(app) {
  try { await gradeProps(app, fetchJSON, ESPN_BASE); } catch (e) { console.log("  [props] grade failed: " + e.message); }
  try { await gradeUpsetWatch(); } catch (e) { console.log("  [upset watch] grade failed: " + e.message); }
  const now = new Date();
  console.log(`[grade] Starting at ${now.toISOString()}`);
  const store = loadStore();
  const totalsCapFixed = enforceTotalsCap(store, app);
  const valueCapFixed = enforceValueCap(store, app);
  const lockRuleFixed = enforceLockRule(store);
  const picks = Object.values(store.picks);

  if (!picks.length) {
    console.log("[grade] No picks in store yet.");
    buildExports(store, app);
    return;
  }

  const byGame = new Map();
  let voidedImmediate = 0;

  for (const r of picks) {
    if (!r.result && app.isVoid(r)) {
      r.result = "V";
      r.units = 0;
      r.voidReason = "invalid line";
      r.gradedAt = now.toISOString();
      voidedImmediate++;
      continue;
    }
    if (r.result && r.closeChecked) continue;
    const key = `${r.L}|${r.gid}`;
    if (!byGame.has(key)) byGame.set(key, []);
    byGame.get(key).push(r);
  }

  let checkedGames = 0;
  let skippedFuture = 0;
  let newlyGraded = 0;
  let newlyVoided = voidedImmediate;
  let closesCaptured = 0;
  let stillPending = 0;

  const VOID_STATUS = /CANCEL|POSTPONE|ABANDON|FORFEIT|NO[_ ]CONTEST/i;

  for (const [key, recs] of byGame.entries()) {
    const [L, gid] = key.split("|");
    const gameTime = new Date(recs[0].date).getTime();
    if (gameTime > now.getTime()) {
      skippedFuture++;
      stillPending += recs.filter((r) => !r.result).length;
      continue;
    }

    checkedGames++;
    const leaguePath = app.N.PATHS[L];
    const j = await fetchJSON(`${ESPN_BASE}/${leaguePath}/summary?event=${gid}`);
    const comp = j && j.header && j.header.competitions && j.header.competitions[0];
    if (!comp || !comp.status || !comp.status.type) {
      stillPending += recs.filter((r) => !r.result).length;
      continue;
    }

    const st = comp.status.type;
    const statusLabel = `${st.name || ""} ${st.description || ""} ${st.detail || ""}`;

    if (VOID_STATUS.test(statusLabel)) {
      for (const r of recs) {
        if (!r.result) {
          r.result = "V";
          r.units = 0;
          r.voidReason = st.description || st.name || "canceled/postponed";
          r.gradedAt = new Date().toISOString();
          newlyVoided++;
        }
        if (!r.closeChecked) {
          r.closeChecked = true;
          r.closeAt = new Date().toISOString();
        }
      }
      continue;
    }

    if (!st.completed) {
      stillPending += recs.filter((r) => !r.result).length;
      continue;
    }

    const h = (comp.competitors || []).find((x) => x.homeAway === "home");
    const a = (comp.competitors || []).find((x) => x.homeAway === "away");
    const hs = h && h.score != null ? Number(h.score) : NaN;
    const as = a && a.score != null ? Number(a.score) : NaN;

    for (const r of recs) {
      if (r.pulled) continue; // v24.0: pulled picks are never graded
      if (!r.result && !isNaN(hs) && !isNaN(as)) {
        const g = app.gradeOne(r, hs, as);
        Object.assign(r, g);
        newlyGraded++;
      }
      if (!r.closeChecked) {
        r.close = app.closeFor(r, j.pickcenter);
        r.closeChecked = true;
        r.closeAt = new Date().toISOString();
        if (r.close) closesCaptured++;
      }
    }
  }

  store.lastGradeAt = new Date().toISOString();
  store.runs.push({
    type: "grade",
    at: store.lastGradeAt,
    checkedGames,
    skippedFuture,
    newlyGraded,
    newlyVoided,
    closesCaptured,
    stillPending,
  });
  if (store.runs.length > 200) store.runs = store.runs.slice(-200);

  // Record CLV (points + implied prob delta) on all closed picks (never alters stars/record)
  for (const r of Object.values(store.picks || {})) {
    if (r.close && !r.clv) r.clv = computeClv(r);
  }
  try { writeClvSummary(CLV_SUMMARY_FILE, store.picks); } catch (e) { console.log("  [clv] summary failed: " + e.message); }
  try {
    const sh = await gradeShadow(SHADOW_FILE, app, async (L, gid) => {
      const sp = app.ESPN_SPORT?.[L];
      return sp ? await fetchJSON(`${ESPN_BASE}/${sp}/summary?event=${gid}`) : null;
    });
    if (sh.graded || sh.closes) console.log(`  [shadow] graded ${sh.graded} pick(s), ${sh.closes} close(s)`);
  } catch (e) { console.log("  [shadow] grade failed: " + e.message); }

  const backupPath = saveStore(store);
  buildExports(store, app);

  console.log(
    `[grade] Checked ${checkedGames} started game(s), skipped ${skippedFuture} not-yet-started game(s).`
  );
  console.log(
    `[grade] Newly graded: ${newlyGraded}, voided: ${newlyVoided}, closing lines captured: ${closesCaptured}, still pending: ${stillPending}.`
  );
  console.log(`[grade] Saved: ${PICKS_FILE} (backup: ${backupPath})`);
}

function fmtRow(label, s) {
  const recStr = `${s.w}-${s.l}-${s.p}`;
  const pctStr = s.winPct != null ? `${s.winPct.toFixed(1)}%` : "—";
  const uStr = (s.units >= 0 ? "+" : "") + s.units.toFixed(2) + "u";
  const roiStr = s.roiPct != null ? (s.roiPct >= 0 ? "+" : "") + s.roiPct.toFixed(1) + "%" : "—";
  return `  ${label.padEnd(14)} | ${String(s.total).padStart(4)} total | ${String(s.pending).padStart(4)} pend | ${recStr.padStart(9)} | ${pctStr.padStart(6)} | ${uStr.padStart(8)} | ROI ${roiStr.padStart(7)}`;
}

function printSection(title, blk) {
  console.log("\n" + title);
  console.log("=".repeat(title.length));
  console.log(fmtRow("OVERALL", blk.overall));
  console.log("  -- By league --");
  for (const [k, v] of Object.entries(blk.byLeague)) console.log(fmtRow(k, v));
  console.log("  -- By bet type --");
  for (const [k, v] of Object.entries(blk.byMarket)) console.log(fmtRow(k, v));
  console.log("  -- By star tier --");
  for (const [k, v] of Object.entries(blk.byStars)) console.log(fmtRow(k, v));
  console.log("  -- By rating --");
  for (const [k, v] of Object.entries(blk.byRating)) console.log(fmtRow(k, v));
  console.log("  -- By value tier --");
  for (const [k, v] of Object.entries(blk.byVerdict)) console.log(fmtRow(k, v));
}

function runSummary(app) {
  const store = loadStore();
  const totalsCapFixed = enforceTotalsCap(store, app);
  const valueCapFixed = enforceValueCap(store, app);
  const lockRuleFixed = enforceLockRule(store);
  let clvBackfilled = 0;
  for (const r of Object.values(store.picks || {})) { if (r.close && !r.clv) { r.clv = computeClv(r); clvBackfilled++; } }
  if (lockRuleFixed.length || valueCapFixed.length || totalsCapFixed.length || clvBackfilled) saveStore(store);
  try { const cs = writeClvSummary(CLV_SUMMARY_FILE, store.picks); console.log(`\n[clv] Recommended: beat ${cs.recommended.clvBeat}/${cs.recommended.clvN - cs.recommended.clvSame} (${cs.recommended.clvBeatPct ?? '—'}%, avgProb ${cs.recommended.avgProbDelta >= 0 ? '+' : ''}${cs.recommended.avgProbDelta ?? '—'}%, avgPts ${cs.recommended.avgPts >= 0 ? '+' : ''}${cs.recommended.avgPts ?? '—'})`); } catch {}
  try { if (existsSync(SHADOW_FILE)) { const sh = loadShadowStore(SHADOW_FILE); console.log('[shadow] Active candidates: ' + Object.entries(sh.summary || {}).map(([id, s]) => `${id} (${s.w}-${s.l}, pending=${s.pending})`).join(' | ')); } } catch {}
  const record = buildExports(store, app);
  try { upsetSummary(); } catch (e) { console.log("  [upset watch] summary failed: " + e.message); }

  console.log("EdgeLine Sports — Headless Model Track Record");
  console.log(`Generated:     ${record.generatedAt}`);
  console.log(`First pick:    ${record.firstSavedAt || "none yet"}`);
  console.log(`Last snapshot: ${record.lastSnapshotAt || "never"}`);
  console.log(`Last grade:    ${record.lastGradeAt || "never"}`);

  printSection("RECOMMENDED PICKS (3★+ with positive value — matches web app Proof page)", record.recommended);
  printSection("ALL MODEL PICKS (every spread, moneyline & total recorded)", record.allPicks);

  const lk = record.locks;
  const lkTitle = "LOCKS (recommended side pick + projected score agrees + picked team has 1+ more day of rest + player depth not against)";
  console.log("\n" + lkTitle);
  console.log("=".repeat(lkTitle.length));
  const lkRow = (label, s) =>
    fmtRow(label, s) +
    " | break-even " + (s.breakEvenPct != null ? s.breakEvenPct.toFixed(1) + "%" : "—") +
    " (std 52.4%)" +
    (s.winPctVsBreakEven != null ? " | vs break-even " + (s.winPctVsBreakEven >= 0 ? "+" : "") + s.winPctVsBreakEven.toFixed(1) + " pts" : "");
  console.log(lkRow("OVERALL", lk.overall));
  console.log("  -- By league --");
  for (const [k, v] of Object.entries(lk.byLeague)) console.log(lkRow(k, v));
  console.log("  -- By bet type --");
  for (const [k, v] of Object.entries(lk.byMarket)) console.log(lkRow(k, v));
  console.log(`  Picks flagged for Locks: ${lk.flagged}` + (lk.notFlagged ? ` (${lk.notFlagged} recorded before the Lock tier, not flagged)` : ""));
  if (lk.picks.length) {
    console.log("  -- Lock picks --");
    for (const p of lk.picks) console.log(`  ${p.localDate} ${p.L.padEnd(3)} ${p.game} | ${p.label} (${p.odds}) | rest ${p.restPicked} vs ${p.restOpp} | ${p.result || "pending"}`);
  }

  const pbTitle = "PUBLIC BETTING LAYER (byPublicBets: plus = bigger bettors lean our side, minus = public clearly against our side)";
  console.log("\n" + pbTitle);
  console.log("=".repeat(pbTitle.length));
  console.log("  -- Recommended picks --");
  for (const k of ["plus", "neutral", "minus", "noData"]) console.log(fmtRow(k, record.recommended.byPublicBets[k]));
  console.log("  -- All model picks --");
  for (const k of ["plus", "neutral", "minus", "noData"]) console.log(fmtRow(k, record.allPicks.byPublicBets[k]));
  console.log(`  Picks recorded before public betting tracking: ${record.allPicks.byPublicBets.notTracked}`);

  console.log("\nExports updated:");
  console.log("  " + RECORD_JSON);
  console.log("  " + RECORD_JS);
  console.log("  " + PICKS_CSV);
}

function parseArgs(argv) {
  const cmd = argv[2];
  const opts = { days: 2, appDir: DEFAULT_APP_DIR };
  for (const arg of argv.slice(3)) {
    if (arg.startsWith("--days=")) opts.days = Math.max(1, parseInt(arg.slice(7), 10) || 2);
    if (arg.startsWith("--app-dir=")) opts.appDir = arg.slice(10);
  }
  return { cmd, opts };
}

async function main() {
  const { cmd, opts } = parseArgs(process.argv);
  if (!["snapshot", "grade", "summary"].includes(cmd)) {
    console.log("Usage: node tracker.mjs <snapshot|grade|summary> [--days=2] [--app-dir=/workspace/sport-app-v9]");
    process.exit(1);
  }
  const app = loadAppSandbox(opts.appDir);
  if (cmd === "snapshot") await runSnapshot(app, opts);
  else if (cmd === "grade") await runGrade(app);
  else if (cmd === "summary") runSummary(app);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
