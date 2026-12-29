#!/usr/bin/env node
// ============================================================================
// REAL DATA BACKFILL & INCREMENTAL UPDATER (100% free public ESPN API + cache)
// Builds three compact data-only files:
//   1. data/real/h2h-history.js      — NBA/NHL/MLB head-to-head meetings (scores + closing lines where available)
//   2. data/real/nba-pace-history.js — 2026-27 NBA per-game possessions, pace, ORtg/DRtg + team season pace
//   3. data/real/goalie-history.js   — 2026-27 NHL per-game starting goalies (SV, SA, GA, TOI) + season SV%
// Incremental: caches fetched game summaries in automation/trends/cache/{nba-box-2027,nhl-goalies-2027}.json
// so every 2-hour workflow run only fetches newly finished games.
// ============================================================================
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CACHE = path.join(ROOT, "automation/trends/cache");
const OUT = path.join(ROOT, "data/real");

const CONCURRENCY = 16;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "EdgeLine/1.0" }, signal: AbortSignal.timeout(15000) });
      if (res.ok) return await res.json();
      if (res.status === 404) return null;
    } catch {}
    if (i < retries) await sleep(350 * (i + 1));
  }
  return null;
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

function readJson(p, fallback) {
  if (!existsSync(p)) return fallback;
  try { return JSON.parse(readFileSync(p, "utf8")); } catch { return fallback; }
}

const r1 = (x) => x == null || isNaN(x) ? null : Math.round(x * 10) / 10;
const r3 = (x) => x == null || isNaN(x) ? null : Math.round(x * 1000) / 1000;

// ---- 1. H2H HISTORY (NBA, NHL, MLB) ----
function buildH2H() {
  const leagues = {};
  const addLeague = (L, files) => {
    const byId = new Map();
    for (const f of files) {
      const d = readJson(path.join(CACHE, f), null);
      const arr = Array.isArray(d) ? d : (d && Array.isArray(d.games) ? d.games : []);
      for (const g of arr) {
        if (!g || !g.home || !g.away || g.hs == null || g.as == null || !g.date) continue;
        const k = String(g.id || (g.date + "|" + g.away + "|" + g.home));
        const prev = byId.get(k);
        const merged = prev ? { ...prev, ...g, odds: g.odds || prev.odds || null } : g;
        byId.set(k, merged);
      }
    }
    const pairs = {};
    const all = [...byId.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    for (const g of all) {
      const pk = [g.home, g.away].sort().join("-");
      if (!pairs[pk]) pairs[pk] = [];
      if (pairs[pk].length >= 8) continue; // keep latest 8 meetings per pair
      const sh = g.odds && g.odds.spreadHome != null ? g.odds.spreadHome : null;
      const tl = g.odds && g.odds.total != null ? g.odds.total : null;
      const cov = sh != null ? (g.hs - g.as) + sh : null;
      const tot = tl != null ? (g.hs + g.as) - tl : null;
      pairs[pk].push({
        d: g.date,
        s: g.season || null,
        h: g.home,
        a: g.away,
        hs: g.hs,
        as: g.as,
        ...(sh != null ? { sh, ats: cov > 0 ? "W" : cov < 0 ? "L" : "P" } : {}),
        ...(tl != null ? { tl, ou: tot > 0 ? "O" : tot < 0 ? "U" : "P" } : {}),
      });
    }
    leagues[L] = { pairs, totalGames: all.length, pairCount: Object.keys(pairs).length };
  };

  addLeague("NBA", ["nba-espn.json", "nba-2027.json"]);
  addLeague("NHL", ["nhl-espn.json", "nhl-2027.json"]);
  if (existsSync(path.join(CACHE, "mlb-statsapi.json"))) addLeague("MLB", ["mlb-statsapi.json"]);

  const payload = { fetchedAt: new Date().toISOString(), source: "ESPN public site API (cached game logs)", leagues };
  writeFileSync(
    path.join(OUT, "h2h-history.js"),
    "// REAL DATA: NBA/NHL/MLB head-to-head history. Generated " + payload.fetchedAt + "\nwindow.EDGELINE_H2H_HISTORY = " + JSON.stringify(payload) + ";\n"
  );
  console.log("[h2h] NBA:", leagues.NBA.totalGames, "games /", leagues.NBA.pairCount, "pairs | NHL:", leagues.NHL.totalGames, "games /", leagues.NHL.pairCount, "pairs", leagues.MLB ? "| MLB: " + leagues.MLB.totalGames + " games / " + leagues.MLB.pairCount + " pairs" : "");
}

// ---- 2. NBA PACE / POSSESSIONS + ACTIVE PLAYERS (2026-27) ----
function parseMadeAtt(val) {
  const m = String(val || "").match(/^(\d+)-(\d+)$/);
  return m ? { made: +m[1], att: +m[2] } : null;
}

function parseNbaSummary(g, sum) {
  const teams = sum && sum.boxscore && Array.isArray(sum.boxscore.teams) ? sum.boxscore.teams : [];
  if (teams.length < 2) return null;
  const byTeam = {};
  for (const t of teams) {
    const ab = t.team && t.team.abbreviation;
    if (!ab) continue;
    const sm = {};
    for (const st of t.statistics || []) sm[st.name] = st.displayValue;
    const fg = parseMadeAtt(sm["fieldGoalsMade-fieldGoalsAttempted"]);
    const ft = parseMadeAtt(sm["freeThrowsMade-freeThrowsAttempted"]);
    const oreb = parseFloat(sm["offensiveRebounds"]);
    const tov = parseFloat(sm["totalTurnovers"] ?? sm["turnovers"]);
    const fgPct = parseFloat(sm["fieldGoalPct"]);
    if (!fg || !ft || isNaN(oreb) || isNaN(tov)) continue;
    const poss = fg.att - oreb + tov + 0.44 * ft.att;
    byTeam[ab] = { fga: fg.att, oreb, tov, fta: ft.att, poss: r1(poss), fgPct: isNaN(fgPct) ? null : fgPct };
  }
  const h = byTeam[g.home] || byTeam[Object.keys(byTeam).find((k) => k === g.home)];
  const a = byTeam[g.away] || byTeam[Object.keys(byTeam).find((k) => k === g.away)];
  if (!h || !a) return null;

  // Detect OT periods from header linescores to normalize pace to 48 min
  const comp = sum.header && sum.header.competitions && sum.header.competitions[0];
  const ls = comp && comp.competitors && comp.competitors[0] && comp.competitors[0].linescores;
  const periods = Array.isArray(ls) && ls.length > 4 ? ls.length : 4;
  const mins = 48 + Math.max(0, periods - 4) * 5;
  const avgPoss = (h.poss + a.poss) / 2;
  const pace48 = r1(avgPoss * (48 / mins));

  // Extract who actually played (with minutes > 0) for point-in-time active player log
  const played = { h: [], a: [] };
  for (const grp of (sum.boxscore && sum.boxscore.players) || []) {
    const ab = grp.team && grp.team.abbreviation;
    const target = ab === g.home ? played.h : ab === g.away ? played.a : null;
    if (!target) continue;
    const st = grp.statistics && grp.statistics[0];
    const labels = (st && (st.names || st.labels)) || [];
    const minIdx = labels.findIndex((x) => /^min$/i.test(String(x)));
    for (const ath of (st && st.athletes) || []) {
      if (ath.didNotPlay) continue;
      const mv = minIdx >= 0 && ath.stats ? parseInt(ath.stats[minIdx], 10) : 1;
      if (mv > 0 && ath.athlete && ath.athlete.displayName) target.push(ath.athlete.displayName);
    }
  }

  return {
    id: String(g.id),
    d: g.date,
    h: g.home,
    a: g.away,
    hs: g.hs,
    as: g.as,
    mins,
    pace: pace48,
    hPoss: h.poss,
    aPoss: a.poss,
    hOrtg: h.poss ? r1((g.hs / h.poss) * 100) : null,
    aOrtg: a.poss ? r1((g.as / a.poss) * 100) : null,
    hFg: h.fgPct,
    aFg: a.fgPct,
    hTov: h.tov,
    aTov: a.tov,
    played,
  };
}

async function backfillNbaPace() {
  const nba27 = readJson(path.join(CACHE, "nba-2027.json"), { games: [] });
  const cacheFile = path.join(CACHE, "nba-box-2027.json");
  const cached = readJson(cacheFile, { games: {} });
  const todo = (nba27.games || []).filter((g) => g.hs != null && g.as != null && !cached.games[String(g.id)]);
  console.log("[nba-pace] total 2026-27 games:", (nba27.games || []).length, "| cached:", Object.keys(cached.games).length, "| fetching:", todo.length);

  let ok = 0;
  if (todo.length) {
    await mapPool(todo, CONCURRENCY, async (g) => {
      const sum = await fetchJson("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=" + g.id);
      const parsed = sum ? parseNbaSummary(g, sum) : null;
      if (parsed) { cached.games[String(g.id)] = parsed; ok++; }
    });
    cached.updatedAt = new Date().toISOString();
    writeFileSync(cacheFile, JSON.stringify(cached));
  }

  // Build compact data/real/nba-pace-history.js (per-game pace/ORtg + current team averages, without player names to keep site file tiny)
  const games = Object.values(cached.games).sort((a, b) => a.d.localeCompare(b.d));
  const tAcc = {};
  const addT = (ab, pace, ortg, drtg, fg, tov) => {
    const x = (tAcc[ab] ||= { n: 0, pace: 0, ortg: 0, drtg: 0, fg: 0, tov: 0 });
    x.n++; x.pace += pace; x.ortg += ortg; x.drtg += drtg; x.fg += (fg || 0); x.tov += (tov || 0);
  };
  const compactGames = games.map((g) => {
    if (g.pace != null && g.hOrtg != null && g.aOrtg != null) {
      addT(g.h, g.pace, g.hOrtg, g.aOrtg, g.hFg, g.hTov);
      addT(g.a, g.pace, g.aOrtg, g.hOrtg, g.aFg, g.aTov);
    }
    return { id: g.id, d: g.d, h: g.h, a: g.a, hs: g.hs, as: g.as, pace: g.pace, hOrtg: g.hOrtg, aOrtg: g.aOrtg };
  });
  const teams = {};
  let lgP = 0, lgO = 0, lgN = 0;
  for (const [ab, x] of Object.entries(tAcc)) {
    teams[ab] = { gp: x.n, pace: r1(x.pace / x.n), ortg: r1(x.ortg / x.n), drtg: r1(x.drtg / x.n) };
    lgP += x.pace; lgO += x.ortg; lgN += x.n;
  }
  const payload = {
    fetchedAt: new Date().toISOString(),
    season: 2027,
    source: "ESPN public site API box scores (poss = FGA - OREB + TOV + 0.44*FTA)",
    leagueAvg: lgN ? { pace: r1(lgP / lgN), ortg: r1(lgO / lgN) } : null,
    teams,
    games: compactGames,
  };
  writeFileSync(
    path.join(OUT, "nba-pace-history.js"),
    "// REAL DATA: 2026-27 NBA possessions, pace, ORtg/DRtg. Generated " + payload.fetchedAt + "\nwindow.EDGELINE_NBA_PACE = " + JSON.stringify(payload) + ";\n"
  );
  console.log("[nba-pace] fetched:", ok, "| total games:", compactGames.length, "| leagueAvg:", payload.leagueAvg);
}

// ---- 3. NHL STARTING GOALIES & SAVE% HISTORY (2026-27) ----
function parseToiSec(s) {
  const m = String(s || "").match(/^(\d+):(\d+)$/);
  return m ? (+m[1] * 60 + +m[2]) : 0;
}

function parseNhlSummary(g, sum) {
  const pGrps = sum && sum.boxscore && Array.isArray(sum.boxscore.players) ? sum.boxscore.players : [];
  if (pGrps.length < 2) return null;
  const starterFor = {};
  for (const pg of pGrps) {
    const ab = pg.team && pg.team.abbreviation;
    if (!ab) continue;
    const gGrp = (pg.statistics || []).find((s) => /goal/i.test(String(s.name || "")));
    if (!gGrp || !Array.isArray(gGrp.athletes) || !gGrp.athletes.length) continue;
    const labels = (gGrp.names || gGrp.labels || []).map((x) => String(x).toUpperCase());
    const idxOf = (k) => labels.indexOf(k);
    const iGA = idxOf("GA"), iSA = idxOf("SA"), iSV = idxOf("SV"), iTOI = idxOf("TOI");
    let best = null;
    for (const ath of gGrp.athletes) {
      const st = ath.stats || [];
      const toi = iTOI >= 0 ? parseToiSec(st[iTOI]) : 0;
      const sa = iSA >= 0 ? parseInt(st[iSA], 10) : NaN;
      const sv = iSV >= 0 ? parseInt(st[iSV], 10) : NaN;
      const ga = iGA >= 0 ? parseInt(st[iGA], 10) : NaN;
      if (isNaN(sa) || isNaN(sv)) continue;
      const obj = { id: String(ath.athlete?.id || ""), name: ath.athlete?.displayName || "", ga: isNaN(ga) ? sa - sv : ga, sa, sv, toi };
      if (!best || obj.toi > best.toi) best = obj;
    }
    if (best) starterFor[ab] = best;
  }
  const h = starterFor[g.home], a = starterFor[g.away];
  if (!h || !a) return null;
  return { id: String(g.id), d: g.date, h: g.home, a: g.away, hs: g.hs, as: g.as, hg: h, ag: a };
}

async function backfillNhlGoalies() {
  const nhl27 = readJson(path.join(CACHE, "nhl-2027.json"), { games: [] });
  const cacheFile = path.join(CACHE, "nhl-goalies-2027.json");
  const cached = readJson(cacheFile, { games: {} });
  const todo = (nhl27.games || []).filter((g) => g.hs != null && g.as != null && !cached.games[String(g.id)]);
  console.log("[nhl-goalies] total 2026-27 games:", (nhl27.games || []).length, "| cached:", Object.keys(cached.games).length, "| fetching:", todo.length);

  let ok = 0;
  if (todo.length) {
    await mapPool(todo, CONCURRENCY, async (g) => {
      const sum = await fetchJson("https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=" + g.id);
      const parsed = sum ? parseNhlSummary(g, sum) : null;
      if (parsed) { cached.games[String(g.id)] = parsed; ok++; }
    });
    cached.updatedAt = new Date().toISOString();
    writeFileSync(cacheFile, JSON.stringify(cached));
  }

  const games = Object.values(cached.games).sort((a, b) => a.d.localeCompare(b.d));
  const goalies = {}; // id or normName -> { id, name, team, starts, sv, sa, ga, svPct, gaa }
  const acc = (team, gl) => {
    const k = gl.id || gl.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const x = (goalies[k] ||= { id: gl.id, name: gl.name, team, starts: 0, sv: 0, sa: 0, ga: 0, toi: 0 });
    x.team = team; x.starts++; x.sv += gl.sv; x.sa += gl.sa; x.ga += gl.ga; x.toi += gl.toi;
  };
  for (const g of games) { acc(g.h, g.hg); acc(g.a, g.ag); }
  for (const x of Object.values(goalies)) {
    x.svPct = x.sa > 0 ? r3(x.sv / x.sa) : null;
    x.gaa = x.toi > 0 ? r1((x.ga * 3600) / x.toi) : null;
    delete x.toi;
  }

  const payload = {
    fetchedAt: new Date().toISOString(),
    season: 2027,
    source: "ESPN public site API NHL box scores (starting goalie = max TOI)",
    goalies,
    games,
  };
  writeFileSync(
    path.join(OUT, "goalie-history.js"),
    "// REAL DATA: 2026-27 NHL starting goalies & season save%. Generated " + payload.fetchedAt + "\nwindow.EDGELINE_GOALIE_HISTORY = " + JSON.stringify(payload) + ";\n"
  );
  console.log("[nhl-goalies] fetched:", ok, "| total games:", games.length, "| unique goalies:", Object.keys(goalies).length);
}

buildH2H();
await backfillNbaPace();
await backfillNhlGoalies();
