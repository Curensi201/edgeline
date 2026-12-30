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
  // Backtest: 57-23, +8.37u, 2024-25 through 12/28/26 (NHL home team returning from 4+ road games, equal rest, visitor +1.5).
  {
    id: "nhl-pl-homecoming-eqrest",
    name: "NHL Visitor +1.5 vs Home Team Returning from 4+ Road Games",
    description: "NHL visitor +1.5 puckline at the actual available price when the home team plays its first home game after 4+ consecutive road games and both teams have equal rest.",
    startDate: "2026-12-29",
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
  writeFileSync(tmp, JSON.stringify(store) + "\n", "utf8");
  renameSync(tmp, shadowFile);
}

// Same definitions as the travel backtest: regular-season games only, reset each season;
// a designated away game adds to the road trip and a designated home game resets it.
// Game days follow the backtest's fixed UTC-5 convention; rest counts calendar days since each team's previous game.
const HOMECOMING_ID = "nhl-pl-homecoming-eqrest";
const NHL_ALIASES = { LAK: "LA", NJD: "NJ", SJS: "SJ", TBL: "TB", WAS: "WSH", UTAH: "UTA", ARI: "UTA", PHX: "UTA", UTH: "UTA" };
const nhlTeam = (t) => { const s = String(t || "").toUpperCase(); return NHL_ALIASES[s] || s; };
const nhlDay = (ts) => new Date(new Date(ts).getTime() - 5 * 3600e3).toISOString().slice(0, 10);
const nhlSeason = (ts) => { const d = nhlDay(ts); return Number(d.slice(0, 4)) + (Number(d.slice(5, 7)) >= 8 ? 1 : 0); };
const canceled = (s) => /cancel|postpon|suspend|forfeit/i.test(String(s || ""));
const hasScore = (v) => v != null && Number.isFinite(Number(v));
const compareNhl = (a, b) => (Date.parse(a.ts) - Date.parse(b.ts)) || String(a.id).localeCompare(String(b.id));

function readJsonSafe(file) {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null; } catch { return null; }
}

export function nhlHomecomingInfo(g, history) {
  if (g.neutral || g.neutralSite || (g.seasonType && g.seasonType !== 2) || canceled(g.statusText)) return null;
  const season = nhlSeason(g.date);
  const home = nhlTeam(g.home.abbr), away = nhlTeam(g.away.abbr);
  const current = { id: String(g.id), ts: g.date };
  const prior = [...history.values()]
    .filter((x) => String(x.id) !== current.id && x.season === season && compareNhl(x, current) < 0)
    .sort(compareNhl);
  let hPrev = null, aPrev = null, road = 0;
  for (const x of prior) {
    if (x.away === home) { hPrev = x; road++; }
    else if (x.home === home) { hPrev = x; road = 0; }
    if (x.away === away || x.home === away) aPrev = x;
  }
  if (!hPrev || !aPrev || road < 4) return null;
  const today = Date.parse(nhlDay(g.date) + "T00:00:00Z");
  const gap = (x) => Math.round((today - Date.parse(x.date + "T00:00:00Z")) / 86400000);
  const homeRest = gap(hPrev), awayRest = gap(aPrev);
  if (homeRest !== awayRest) return null;
  return { homeRoadGames: road, homeRest, awayRest, prevGameHome: hPrev.date, prevGameAway: aPrev.date };
}

function visitorPlusPrice(g) {
  const o = g.odds;
  if (!o) return null;
  const line = o.spreadAway != null ? Number(o.spreadAway) : o.spreadHome != null ? -Number(o.spreadHome) : null;
  if (line !== 1.5 || (o.spreadHome != null && Number(o.spreadHome) !== -1.5)) return null;
  const v = o.spreadOddsAway;
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) >= 100 ? n : null;
}

function loadNhlHistory(lg, appDir, season, now) {
  const history = new Map();
  const addCached = (x) => {
    if (!x || x.season !== season || x.hs == null || x.as == null) return;
    const ts = x.ts || x.date;
    if (!ts || !Number.isFinite(Date.parse(ts))) return;
    history.set(String(x.id), { id: String(x.id), season, ts, date: x.ts ? nhlDay(ts) : x.date, home: nhlTeam(x.home), away: nhlTeam(x.away), completed: true });
  };
  for (const x of readJsonSafe(path.join(appDir, "automation/trends/cache/nhl-" + season + ".json"))?.games || []) addCached(x);
  for (const x of readJsonSafe(path.join(appDir, "automation/tracker/data/shadow-nhl-schedule.json"))?.games || []) {
    if (!history.has(String(x.id))) addCached(x);
  }
  for (const x of lg.games || []) {
    if (!x.home || !x.away || nhlSeason(x.date) !== season) continue;
    if (x.seasonType && x.seasonType !== 2) continue;
    if (canceled(x.statusText)) { if (!history.has(String(x.id))) continue; }
    const completed = x.state === "post" && !canceled(x.statusText) && hasScore(x.home.score) && hasScore(x.away.score);
    // Earlier games still to be played (e.g. tonight's game before tomorrow's) affect the later game's rest and road trip.
    const upcoming = !canceled(x.statusText) && (x.state === "in" || (x.state === "pre" && Date.parse(x.date) > now.getTime()));
    if (!completed && !upcoming) continue;
    if (history.has(String(x.id)) && history.get(String(x.id)).completed) continue;
    history.set(String(x.id), { id: String(x.id), season, ts: x.date, date: nhlDay(x.date), home: nhlTeam(x.home.abbr), away: nhlTeam(x.away.abbr), completed });
  }
  return history;
}

function nhlHistoryMissing(lg, g, side, history) {
  const t = g[side], team = nhlTeam(t.abbr);
  const completed = [...history.values()].filter((x) => x.completed && (x.home === team || x.away === team));
  const gp = lg.teams?.[t.id]?.rec?.gp;
  if (Number.isFinite(gp) && completed.length < gp) return true;
  const season = nhlSeason(g.date);
  return (g.last5?.[side] || []).some((x) => x.date && Date.parse(x.date) < Date.parse(g.date) && nhlSeason(x.date) === season
    && !completed.some((c) => c.date === nhlDay(x.date)));
}

// Fallback only when existing cached and live data are incomplete. Prefer the tracker's existing schedule cache.
const nhlFallbackMemory = new Map();
async function fetchNhlFallback(lg, g, side, appDir, getSchedule) {
  const season = nhlSeason(g.date), t = g[side];
  if (t?.id == null) return null;
  const key = season + "|" + t.id;
  if (!nhlFallbackMemory.has(key)) {
    nhlFallbackMemory.set(key, (async () => {
      try {
        let j = getSchedule ? await getSchedule(t.id) : null;
        if (!j || !Array.isArray(j.events)) {
          const res = await fetch("https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/teams/" + t.id + "/schedule?season=" + season + "&seasontype=2", { signal: AbortSignal.timeout(15000) });
          j = res.ok ? await res.json() : null;
        }
        if (!j || !Array.isArray(j.events) || (j.season?.year && Number(j.season.year) !== season)) return null;
        const out = [];
        for (const e of j.events) {
          const c = e.competitions?.[0], st = c?.status?.type || {};
          if (!c || Number(e.season?.year || season) !== season || Number(e.seasonType?.type || e.seasonType || 2) !== 2) continue;
          if (canceled([st.name, st.description, st.detail].join(" "))) continue;
          const h = c.competitors?.find((x) => x.homeAway === "home"), a = c.competitors?.find((x) => x.homeAway === "away");
          const hs = h?.score?.value ?? h?.score, as = a?.score?.value ?? a?.score;
          if (!h || !a || !st.completed || typeof hs === "object" || typeof as === "object" || !hasScore(hs) || !hasScore(as)) continue;
          out.push({ id: String(e.id), season, date: nhlDay(e.date), ts: e.date, home: nhlTeam(h.team?.abbreviation), away: nhlTeam(a.team?.abbreviation), hs: Number(hs), as: Number(as), neutral: !!c.neutralSite });
        }
        if (out.length) {
          const file = path.join(appDir, "automation/tracker/data/shadow-nhl-schedule.json");
          const old = readJsonSafe(file);
          const merged = new Map((old?.season === season ? old.games || [] : []).map((x) => [String(x.id), x]));
          for (const x of out) merged.set(x.id, x);
          mkdirSync(path.dirname(file), { recursive: true });
          writeFileSync(file + ".tmp", JSON.stringify({ season, fetchedAt: new Date().toISOString(), games: [...merged.values()] }) + "\n", "utf8");
          renameSync(file + ".tmp", file);
        }
        return out;
      } catch (e) {
        console.log("  [shadow] NHL schedule fallback failed: " + e.message);
        return null;
      }
    })());
  }
  return nhlFallbackMemory.get(key);
}

// Run all active shadow candidates on the current snapshot's upcoming games
export async function snapshotShadow(shadowFile, app, appDir, targetDates, localDateKey, getNhlSchedule) {
  const store = loadShadowStore(shadowFile);
  const nbaPace = loadGlobal(path.join(appDir, "data/real/nba-pace-history.js"), "EDGELINE_NBA_PACE");
  const now = new Date();
  const nowIso = now.toISOString();
  let added = 0;
  const nhlHistories = new Map();

  for (const L of ["NBA", "NHL"]) {
    let lg;
    try { lg = app.D.getLeague(L); } catch { continue; }
    for (const g of lg?.games || []) {
      if (g.status === "final" || g.status === "live") continue;
      if (new Date(g.date).getTime() <= now.getTime()) continue;
      if (!targetDates.has(localDateKey(g.date))) continue;
      if (!g.odds) continue;

      if (L === "NHL" && localDateKey(g.date) >= "2026-12-29") {
        try {
          const pid = HOMECOMING_ID + "|NHL|" + g.id + "|spread";
          const price = visitorPlusPrice(g);
          if (!store.picks[pid] && price != null && !g.neutral && !g.neutralSite && (!g.seasonType || g.seasonType === 2)) {
            const season = nhlSeason(g.date);
            if (!nhlHistories.has(season)) nhlHistories.set(season, loadNhlHistory(lg, appDir, season, now));
            const history = nhlHistories.get(season);
            for (const side of ["home", "away"]) {
              if (!nhlHistoryMissing(lg, g, side, history)) continue;
              const fetched = await fetchNhlFallback(lg, g, side, appDir, getNhlSchedule);
              if (!fetched) continue;
              // Use the complete regular-season schedule for this team, retaining only scheduled future games.
              const team = nhlTeam(g[side].abbr);
              for (const [id, x] of history) if (x.completed && (x.home === team || x.away === team)) history.delete(id);
              for (const x of fetched) history.set(x.id, { id: x.id, season, ts: x.ts, date: x.date, home: x.home, away: x.away, completed: true });
            }
            if (!nhlHistoryMissing(lg, g, "home", history) && !nhlHistoryMissing(lg, g, "away", history)) {
              const meta = nhlHomecomingInfo(g, history);
              if (meta) {
                const analysis = app.analyze(L, g);
                const modelPick = (analysis?.picks || []).find((x) => x.market === "spread" && x.side === "away" && x.line === 1.5);
                store.picks[pid] = {
                  id: pid,
                  candidateId: HOMECOMING_ID,
                  L,
                  gid: g.id,
                  date: g.date,
                  localDate: localDateKey(g.date),
                  away: g.away.abbr,
                  home: g.home.abbr,
                  market: "spread",
                  side: "away",
                  line: 1.5,
                  odds: price,
                  label: analysis ? app.pickLabel(L, g, { market: "spread", side: "away", line: 1.5 }, analysis) : g.away.abbr + " +1.5",
                  stars: modelPick?.stars ?? null,
                  ev: modelPick?.ev != null ? Math.round(modelPick.ev * 10000) / 10000 : null,
                  meta,
                  first: { line: 1.5, odds: price, at: nowIso },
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
        } catch (e) {
          console.log("  [shadow] " + HOMECOMING_ID + " skipped for " + g.id + ": " + e.message);
        }
      }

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
