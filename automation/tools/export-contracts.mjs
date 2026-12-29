#!/usr/bin/env node
// Shared data spine (contract v1, see data/contracts/CONTRACTS.md): writes standalone JSON files other machines can fetch.
//   data/contracts/ids.v1.json             league + abbreviation -> ESPN team id
//   data/contracts/edgeline-picks.v1.json  EdgeLine game picks (spread, moneyline, total)
//   data/contracts/edgeline-props.v1.json  EdgeLine recommended player prop picks
//   data/contracts/edgeline-games.v1.json  one item per game, picks and props rolled up
// Reads only files the tracker already writes; adds nothing that is not in them.
// Every file is checked against data/contracts/schemas/ before it is written; an invalid file is not written
// and the previous file stays. Files are written minified (same parsed content, no whitespace).
// Run by automation/tracker/tracker.mjs after every record export (snapshot, grade, summary),
// and runnable by hand: node automation/tools/export-contracts.mjs
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { addTeamIds, loadSnapshot, teamId, teamTable } from "../tracker/lib/team-ids.mjs";
import { validateFile } from "./validate-schema.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_DIR = path.join(ROOT, "data/contracts");
const SCHEMA_DIR = path.join(OUT_DIR, "schemas");
const RECORD = path.join(ROOT, "automation/tracker/data/record.json");
const PROPS = path.join(ROOT, "automation/tracker/data/prop-picks.json");
export const CONTRACT_VERSION = "1";

// ESPN scoreboard state -> shared status enum (CONTRACTS.md).
export const STATUS_MAP = { pre: "scheduled", in: "in_progress", post: "final" };
// EdgeLine prop key -> shared prop market enum.
export const PROP_MARKETS = {
  pts: "points", reb: "rebounds", ast: "assists", pra: "points_rebounds_assists", threes: "threes_made",
  passYds: "passing_yards", passTD: "passing_touchdowns", carries: "rush_attempts", rushYds: "rushing_yards",
  recYds: "receiving_yards", rec: "receptions",
  sog: "shots_on_goal", g: "goals", // NHL
};

const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const results = {};
function writeJson(name, obj) {
  mkdirSync(OUT_DIR, { recursive: true });
  const schema = path.join(SCHEMA_DIR, name.replace(/\.json$/, ".schema.json"));
  const errs = existsSync(schema) ? validateFile(obj, schema) : ["schema missing: " + schema];
  if (errs.length) {
    results[name] = "INVALID (kept previous): " + errs.slice(0, 5).join("; ");
    console.log("  [contracts] " + name + " failed validation, not written; previous file kept. " + errs.slice(0, 5).join("; "));
    return false;
  }
  const f = path.join(OUT_DIR, name);
  writeFileSync(f + ".tmp", JSON.stringify(obj) + "\n");
  renameSync(f + ".tmp", f);
  results[name] = "valid";
  return true;
}
const envelope = (generatedAt, extra = {}) => ({ version: CONTRACT_VERSION, schemaVersion: 1, sourceMachine: "edgeline", generatedAt, sport: "multi", ...extra });

// "2026-12-18T01:15Z" -> "2026-12-18T01:15:00Z" (adds seconds only; same instant). Full ISO strings pass through.
export function isoFull(s) {
  if (typeof s !== "string") return s;
  const m = s.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})Z$/);
  return m ? m[1] + ":00Z" : s;
}

// Canonical ids and shared fields added next to the fields EdgeLine already stores. Absent when not available.
function withIds(r, prop) {
  const o = { ...r, sport: r.L, gameId: r.gid != null ? String(r.gid) : undefined };
  if (prop && r.pid != null) o.playerId = String(r.pid);
  addTeamIds(o);
  if (prop) { if (PROP_MARKETS[r.key]) o.marketType = PROP_MARKETS[r.key]; }
  else if (r.market) o.marketType = r.market;
  if (r.conf != null) o.confidence = r.conf; // EdgeLine confidence, integer 50-100
  if (r.prob != null) o.probability = r.prob; // model probability of the pick, 0-1
  if (r.date != null) o.startTime = isoFull(r.date);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

const GRADED = new Set(["W", "L", "P"]);

export function exportContracts() {
  for (const k of Object.keys(results)) delete results[k];
  const now = new Date().toISOString();
  const snap = loadSnapshot();
  const table = teamTable();

  const teams = {};
  let teamCount = 0;
  for (const L of Object.keys(table)) {
    teams[L] = {};
    for (const abbr of Object.keys(table[L]).sort()) {
      const e = table[L][abbr];
      teams[L][abbr] = { teamId: L + ":" + e.espnId, espnId: e.espnId, ...(e.name ? { name: e.name } : {}) };
      teamCount++;
    }
  }
  writeJson("ids.v1.json", envelope(snap && snap.fetchedAt ? snap.fetchedAt : now, {
    teamIdFormat: "<LEAGUE>:<ESPN numeric team id>",
    source: "data/real/espn-snapshot.js (ESPN public site API)",
    ...(snap && snap.fetchedAt ? { snapshotFetchedAt: snap.fetchedAt } : {}),
    teamCount,
    teams,
  }));

  const rec = readJson(RECORD);
  const picks = (rec.picks || []).map((r) => withIds(r, false));
  const pulled = (rec.pulledPicks || []).map((r) => withIds(r, false));
  writeJson("edgeline-picks.v1.json", envelope(rec.generatedAt || now, {
    source: "automation/tracker/data/record.json",
    ...(rec.notes ? { notes: rec.notes } : {}),
    counts: { picks: picks.length, pulledPicks: pulled.length },
    picks,
    pulledPicks: pulled,
  }));

  let propLive = [], propPulled = [], propGenerated = now;
  if (existsSync(PROPS)) {
    const ps = readJson(PROPS);
    propGenerated = ps.lastSnapshotAt || now;
    const all = Object.values(ps.picks || {}).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.id).localeCompare(String(b.id)));
    propLive = all.filter((r) => !r.pulled).map((r) => withIds(r, true));
    propPulled = all.filter((r) => r.pulled).map((r) => withIds(r, true));
    writeJson("edgeline-props.v1.json", envelope(propGenerated, {
      source: "automation/tracker/data/prop-picks.json",
      counts: { picks: propLive.length, pulledPicks: propPulled.length },
      picks: propLive,
      pulledPicks: propPulled,
    }));
  }

  // Per-game roll-up.
  const snapGames = new Map();
  for (const [L, lg] of Object.entries((snap && snap.leagues) || {})) for (const g of lg.games || []) snapGames.set(L + "|" + g.id, g);
  const games = new Map();
  const gameFor = (r) => {
    const k = r.sport + "|" + r.gameId;
    if (!games.has(k)) games.set(k, { sport: r.sport, gameId: r.gameId, date: r.date, startTime: isoFull(r.date), away: r.away, home: r.home, picks: [], pulledPicks: [], props: [], pulledProps: [], _src: [] });
    const g = games.get(k);
    for (const f of ["awayTeamId", "homeTeamId"]) if (!g[f] && r[f]) g[f] = r[f];
    return g;
  };
  const pickRef = (p) => {
    const o = { id: p.id, market: p.market, marketType: p.marketType, side: p.side, line: p.line, odds: p.odds, label: p.label, stars: p.stars, recommended: !!p.recommended };
    for (const f of ["confidence", "probability", "isLock", "result", "pulled", "pulledReason"]) if (p[f] !== undefined) o[f] = p[f];
    return o;
  };
  for (const p of picks) { const g = gameFor(p); g.picks.push(pickRef(p)); g._src.push(p); }
  for (const p of pulled) { const g = gameFor(p); g.pulledPicks.push(pickRef(p)); g._src.push(p); }
  const propRef = (p) => {
    const o = { id: p.id, playerId: p.playerId, player: p.player, team: p.team, key: p.key, marketType: p.marketType, stat: p.stat, side: p.side, line: p.line, odds: p.odds, stars: p.stars, recommended: !!p.recommended };
    for (const f of ["teamId", "probability", "proj", "result", "pulled", "pulledReason"]) if (p[f] !== undefined) o[f] = p[f];
    return o;
  };
  for (const p of propLive) gameFor(p).props.push(propRef(p));
  for (const p of propPulled) gameFor(p).pulledProps.push(propRef(p));

  const out = [];
  for (const g of games.values()) {
    const sg = snapGames.get(g.sport + "|" + g.gameId);
    if (sg) {
      g.statusRaw = sg.state;
      if (STATUS_MAP[sg.state]) g.status = STATUS_MAP[sg.state];
      if (sg.statusText) g.statusText = sg.statusText;
    } else {
      // Not in the current snapshot: final only when every saved (not pulled) pick on it is graded W/L/P.
      const live = g._src.filter((p) => !p.pulled);
      if (live.length && live.every((p) => GRADED.has(p.result))) { g.status = "final"; g.statusSource = "graded"; }
    }
    const proj = g._src.find((p) => p.proj && p.proj.home != null && p.proj.away != null);
    if (proj) g.predictedScore = { home: proj.proj.home, away: proj.proj.away, ...(proj.proj.margin != null ? { margin: proj.proj.margin } : {}), ...(proj.proj.total != null ? { total: proj.proj.total } : {}) };
    const scored = g._src.find((p) => p.homeScore != null && p.awayScore != null);
    if (scored) g.finalScore = { home: scored.homeScore, away: scored.awayScore };
    delete g._src;
    for (const k of Object.keys(g)) if (g[k] === undefined) delete g[k];
    out.push(g);
  }
  out.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.gameId).localeCompare(String(b.gameId)));
  writeJson("edgeline-games.v1.json", envelope(rec.generatedAt || now, {
    source: "automation/tracker/data/record.json + prop-picks.json + data/real/espn-snapshot.js (status)",
    counts: { games: out.length },
    games: out,
  }));

  const summary = Object.entries(results).map(([k, v]) => k + ": " + v).join(", ");
  console.log("  [contracts] " + teamCount + " teams, " + picks.length + " picks, " + pulled.length + " pulled, " + (propLive.length + propPulled.length) + " props, " + out.length + " games | " + summary);
  return { teamCount, picks: picks.length, pulled: pulled.length, props: propLive.length + propPulled.length, games: out.length, results: { ...results } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) exportContracts();
