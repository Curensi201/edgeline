// ============================================================================
// EDGELINE SHADOW MODE (Backend/Tooling Only — Never Shown on Site)
// Runs candidate models beside the live model on every snapshot, saves their
// picks to automation/tracker/data/shadow-picks.json, and grades them with
// W-L, units, and CLV completely isolated from the official record.
// ============================================================================
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import path from "node:path";
import { computeClv } from "./clv.mjs";

const START_DATE = "2026-12-28";

export const SHADOW_CANDIDATES = [
  {
    id: "nba-ml-net4",
    name: "NBA ML + Possessions NetRtg >= +4",
    description: "NBA moneyline where live model has 3★+ with >=5% implied-prob value edge AND true possessions Net Rating (ORtg-DRtg) favors our side by >= +4.0 pts/100.",
    startDate: START_DATE,
    active: true,
    league: "NBA",
    market: "moneyline",
  },
  {
    id: "nba-sp-net4",
    name: "NBA Spread + Possessions NetRtg >= +4",
    description: "NBA spread where live model has 3★+ with >=5% implied-prob value edge AND true possessions Net Rating (ORtg-DRtg) favors our side by >= +4.0 pts/100.",
    startDate: START_DATE,
    active: true,
    league: "NBA",
    market: "spread",
  },
  {
    id: "nhl-pl-plus15-ev5",
    name: "NHL Puckline +1.5 + Value Edge >= 5%",
    description: "NHL +1.5 puckline where live model has 3★+ with >=5% implied-prob value edge.",
    startDate: START_DATE,
    active: true,
    league: "NHL",
    market: "spread",
  },
];

function loadGlobal(filePath, globalName) {
  if (!existsSync(filePath)) return null;
  try {
    const w = {};
    new Function("window", readFileSync(filePath, "utf8"))(w);
    return w[globalName] || null;
  } catch {
    return null;
  }
}

export function loadShadowStore(shadowFile) {
  if (!existsSync(shadowFile)) {
    return {
      schemaVersion: 1,
      note: "Shadow-mode candidate picks only. Never displayed on the live site or mixed into the official record.",
      createdAt: new Date().toISOString(),
      lastSnapshotAt: null,
      lastGradeAt: null,
      candidates: SHADOW_CANDIDATES,
      picks: {},
      summary: {},
    };
  }
  const store = JSON.parse(readFileSync(shadowFile, "utf8"));
  // Sync candidate metadata while preserving any historical retired candidates
  const byId = new Map((store.candidates || []).map((c) => [c.id, c]));
  for (const c of SHADOW_CANDIDATES) byId.set(c.id, { ...(byId.get(c.id) || {}), ...c });
  store.candidates = [...byId.values()];
  return store;
}

function summarizeShadow(store) {
  const out = {};
  for (const c of store.candidates || []) {
    const all = Object.values(store.picks || {}).filter((p) => p.candidateId === c.id);
    const graded = all.filter((p) => p.result && p.result !== "V");
    let w = 0, l = 0, p = 0, units = 0, clvN = 0, beat = 0, same = 0, probSum = 0, ptsSum = 0, ptsN = 0;
    for (const r of graded) {
      if (r.result === "W") w++;
      else if (r.result === "L") l++;
      else if (r.result === "P") p++;
      units += (r.units || 0);
      const clv = r.clv || computeClv(r);
      if (clv) {
        clvN++;
        if (clv.beat) beat++;
        if (clv.same) same++;
        if (clv.probDelta != null) probSum += clv.probDelta;
        if (clv.pts != null) { ptsSum += clv.pts; ptsN++; }
      }
    }
    const dec = w + l;
    const clvDec = clvN - same;
    out[c.id] = {
      name: c.name,
      active: !!c.active,
      startDate: c.startDate,
      total: all.length,
      pending: all.filter((x) => !x.result).length,
      w, l, p,
      winPct: dec ? Math.round((w / dec) * 1000) / 10 : null,
      units: Math.round(units * 100) / 100,
      clvBeat: beat,
      clvDecided: clvDec,
      clvBeatPct: clvDec ? Math.round((beat / clvDec) * 1000) / 10 : null,
      avgProbDelta: clvN ? Math.round((probSum / clvN) * 100) / 100 : null,
      avgPts: ptsN ? Math.round((ptsSum / ptsN) * 100) / 100 : null,
    };
  }
  store.summary = out;
  return out;
}

export function saveShadowStore(shadowFile, store) {
  mkdirSync(path.dirname(shadowFile), { recursive: true });
  summarizeShadow(store);
  const tmp = shadowFile + ".tmp";
  writeFileSync(tmp, JSON.stringify(store, null, 2) + "\n", "utf8");
  renameSync(tmp, shadowFile);
}

// Run all active shadow candidates on the current snapshot's upcoming games
export function snapshotShadow(shadowFile, app, appDir, targetDates, localDateKey) {
  const store = loadShadowStore(shadowFile);
  const nbaPace = loadGlobal(path.join(appDir, "data/real/nba-pace-history.js"), "EDGELINE_NBA_PACE");
  const now = new Date();
  const nowIso = now.toISOString();
  let added = 0;

  for (const L of ["NBA", "NHL"]) {
    let lg;
    try { lg = app.D.getLeague(L); } catch { continue; }
    for (const g of lg?.games || []) {
      if (g.status === "final" || g.status === "live") continue;
      if (new Date(g.date).getTime() <= now.getTime()) continue;
      if (!targetDates.has(localDateKey(g.date))) continue;
      if (!g.odds) continue;

      const a = app.analyze(L, g);
      if (!a || !a.pr) continue;

      const hPace = L === "NBA" ? nbaPace?.teams?.[g.home.abbr] : null;
      const aPace = L === "NBA" ? nbaPace?.teams?.[g.away.abbr] : null;
      const hNet = (hPace && hPace.ortg != null && hPace.drtg != null) ? (hPace.ortg - hPace.drtg) : null;
      const aNet = (aPace && aPace.ortg != null && aPace.drtg != null) ? (aPace.ortg - aPace.drtg) : null;

      for (const p of a.picks || []) {
        if (p.market !== "spread" && p.market !== "moneyline") continue;
        if (p.line === undefined) continue;
        if (app.isVoid({ market: p.market, line: p.line, L })) continue;

        const valEdge = (p.prob != null && p.implied != null) ? (p.prob - p.implied) : 0;
        const isHome = p.side === "home";
        const sgn = isHome ? 1 : -1;
        const netDiff = (hNet != null && aNet != null) ? ((hNet - aNet) * sgn) : null;

        const matches = [];
        if (L === "NBA" && p.market === "moneyline" && p.stars >= 3 && !p.noEdge && valEdge >= 0.05 && netDiff != null && netDiff >= 4.0) {
          matches.push({ cid: "nba-ml-net4", meta: { valEdge: Math.round(valEdge * 1000) / 1000, netDiff: Math.round(netDiff * 100) / 100 } });
        }
        if (L === "NBA" && p.market === "spread" && p.stars >= 3 && !p.noEdge && valEdge >= 0.05 && netDiff != null && netDiff >= 4.0) {
          matches.push({ cid: "nba-sp-net4", meta: { valEdge: Math.round(valEdge * 1000) / 1000, netDiff: Math.round(netDiff * 100) / 100 } });
        }
        if (L === "NHL" && p.market === "spread" && p.line > 0 && p.stars >= 3 && !p.noEdge && valEdge >= 0.05) {
          matches.push({ cid: "nhl-pl-plus15-ev5", meta: { valEdge: Math.round(valEdge * 1000) / 1000 } });
        }

        for (const m of matches) {
          const pid = m.cid + "|" + L + "|" + g.id + "|" + p.market;
          if (store.picks[pid]) continue; // append-only
          const oddsVal = p.odds ?? -110;
          store.picks[pid] = {
            id: pid,
            candidateId: m.cid,
            L,
            gid: g.id,
            date: g.date,
            localDate: localDateKey(g.date),
            away: g.away.abbr,
            home: g.home.abbr,
            market: p.market,
            side: p.side,
            line: p.line,
            odds: oddsVal,
            label: app.pickLabel(L, g, p, a),
            stars: p.stars,
            ev: p.ev != null ? Math.round(p.ev * 10000) / 10000 : null,
            meta: m.meta,
            first: { line: p.line, odds: oddsVal, at: nowIso },
            savedAt: nowIso,
            result: null,
            units: null,
            final: null,
            gradedAt: null,
            close: null,
            closeChecked: false,
            closeAt: null,
            clv: null,
          };
          added++;
        }
      }
    }
  }

  store.lastSnapshotAt = nowIso;
  saveShadowStore(shadowFile, store);
  return { added, total: Object.keys(store.picks).length };
}

// Grade pending shadow picks using the ESPN summary fetcher
export async function gradeShadow(shadowFile, app, fetchSummary) {
  if (!existsSync(shadowFile)) return { graded: 0, closes: 0 };
  const store = loadShadowStore(shadowFile);
  const byGame = new Map();
  const nowMs = Date.now();
  for (const r of Object.values(store.picks || {})) {
    if (r.result && r.closeChecked && r.clv) continue;
    if (new Date(r.date).getTime() > nowMs) continue;
    const k = r.L + "|" + r.gid;
    if (!byGame.has(k)) byGame.set(k, []);
    byGame.get(k).push(r);
  }

  let graded = 0, closes = 0;
  for (const [k, recs] of byGame.entries()) {
    const [L, gid] = k.split("|");
    const j = await fetchSummary(L, gid);
    if (!j) continue;
    const comp = j?.header?.competitions?.[0];
    const st = comp?.status?.type || {};
    const statusLabel = (st.name || "") + " " + (st.description || "") + " " + (st.detail || "");
    if (/cancel|postpon|suspend|forfeit|delay/i.test(statusLabel)) {
      for (const r of recs) {
        if (!r.result) { r.result = "V"; r.units = 0; r.gradedAt = new Date().toISOString(); graded++; }
        if (!r.closeChecked) { r.closeChecked = true; r.closeAt = new Date().toISOString(); }
      }
      continue;
    }
    if (!st.completed) continue;
    const h = (comp.competitors || []).find((x) => x.homeAway === "home");
    const a = (comp.competitors || []).find((x) => x.homeAway === "away");
    const hs = h && h.score != null ? Number(h.score) : NaN;
    const as = a && a.score != null ? Number(a.score) : NaN;

    for (const r of recs) {
      if (!r.result && !isNaN(hs) && !isNaN(as)) {
        const g = app.gradeOne(r, hs, as);
        Object.assign(r, g);
        graded++;
      }
      if (!r.closeChecked) {
        r.close = app.closeFor(r, j.pickcenter);
        r.closeChecked = true;
        r.closeAt = new Date().toISOString();
        if (r.close) closes++;
      }
      if (r.close && !r.clv) r.clv = computeClv(r);
    }
  }

  store.lastGradeAt = new Date().toISOString();
  saveShadowStore(shadowFile, store);
  return { graded, closes };
}
