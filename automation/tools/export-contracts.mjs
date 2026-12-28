#!/usr/bin/env node
// Shared data spine (contract v1): writes standalone JSON files other machines can fetch.
//   data/contracts/ids.v1.json             league + abbreviation -> ESPN team id
//   data/contracts/edgeline-picks.v1.json  EdgeLine game picks (spread, moneyline, total)
//   data/contracts/edgeline-props.v1.json  EdgeLine recommended player prop picks
// Reads only files the tracker already writes; adds nothing that is not in them.
// Run by automation/tracker/tracker.mjs after every record export (snapshot, grade, summary),
// and runnable by hand: node automation/tools/export-contracts.mjs
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { addTeamIds, loadSnapshot, teamId, teamTable } from "../tracker/lib/team-ids.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_DIR = path.join(ROOT, "data/contracts");
const RECORD = path.join(ROOT, "automation/tracker/data/record.json");
const PROPS = path.join(ROOT, "automation/tracker/data/prop-picks.json");
export const CONTRACT_VERSION = "1";

const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
function writeJson(name, obj) {
  mkdirSync(OUT_DIR, { recursive: true });
  const f = path.join(OUT_DIR, name);
  writeFileSync(f + ".tmp", JSON.stringify(obj, null, 1) + "\n");
  renameSync(f + ".tmp", f);
}
const envelope = (generatedAt, extra = {}) => ({ version: CONTRACT_VERSION, schemaVersion: 1, sourceMachine: "edgeline", generatedAt, sport: "multi", ...extra });

// Canonical ids added next to the fields EdgeLine already stores. Absent when not mappable.
function withIds(r, prop) {
  const o = { ...r, sport: r.L, gameId: r.gid != null ? String(r.gid) : undefined };
  if (prop && r.pid != null) o.playerId = String(r.pid);
  addTeamIds(o);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

export function exportContracts() {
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
  writeJson("ids.v1.json", envelope(now, {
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

  let propCount = 0;
  if (existsSync(PROPS)) {
    const ps = readJson(PROPS);
    const all = Object.values(ps.picks || {}).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.id).localeCompare(String(b.id)));
    const live = all.filter((r) => !r.pulled).map((r) => withIds(r, true));
    const pp = all.filter((r) => r.pulled).map((r) => withIds(r, true));
    propCount = live.length + pp.length;
    writeJson("edgeline-props.v1.json", envelope(ps.lastSnapshotAt || now, {
      source: "automation/tracker/data/prop-picks.json",
      counts: { picks: live.length, pulledPicks: pp.length },
      picks: live,
      pulledPicks: pp,
    }));
  }
  console.log("  [contracts] wrote ids.v1.json (" + teamCount + " teams), edgeline-picks.v1.json (" + picks.length + " picks, " + pulled.length + " pulled), edgeline-props.v1.json (" + propCount + " props)");
  return { teamCount, picks: picks.length, pulled: pulled.length, props: propCount };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) exportContracts();
