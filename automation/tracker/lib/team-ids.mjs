// Shared data spine (v1): ESPN team ids paired with the abbreviations EdgeLine already stores.
// teamId format: "<LEAGUE>:<ESPN numeric team id>", e.g. "NFL:19" = New York Giants. The league prefix is required
// because ESPN team ids repeat across leagues ("1" is ATL in the NFL and NBA, BOS in the NHL, BAL in MLB).
// Source: data/real/espn-snapshot.js (ESPN public site API). An abbreviation that is not in the snapshot gets no id.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const SNAPSHOT_FILE = path.join(ROOT, "data/real/espn-snapshot.js");
export const SOURCE_MACHINE = "edgeline";
export const SCHEMA_VERSION = 1;

export function loadSnapshot() {
  if (!existsSync(SNAPSHOT_FILE)) return null;
  const c = { window: {} };
  vm.runInNewContext(readFileSync(SNAPSHOT_FILE, "utf8"), c);
  return c.window.ESPN_SNAPSHOT || null;
}

let cached = null;
// { NFL: { NYG: { espnId: "19", name: "New York Giants" }, ... }, ... }
export function teamTable() {
  if (cached) return cached;
  const snap = loadSnapshot();
  const t = {};
  for (const [L, lg] of Object.entries((snap && snap.leagues) || {})) {
    t[L] = {};
    for (const team of Object.values(lg.teams || {})) if (team && team.id != null && team.abbr) t[L][team.abbr] = { espnId: String(team.id), name: team.name || null };
  }
  cached = t;
  return t;
}

export function teamId(L, abbr) {
  const e = L && abbr ? (teamTable()[L] || {})[abbr] : null;
  return e ? L + ":" + e.espnId : null;
}

// Adds awayTeamId / homeTeamId (and teamId (the player team) / oppTeamId for props) next to the existing abbreviations.
// Only fills ids that map from the snapshot; removes nothing and never guesses.
export function addTeamIds(r) {
  if (!r || typeof r !== "object" || !r.L) return r;
  for (const [src, dst] of [["away", "awayTeamId"], ["home", "homeTeamId"], ["team", "teamId"], ["opp", "oppTeamId"]]) {
    if (r[src] == null) continue;
    const id = teamId(r.L, r[src]);
    if (id) r[dst] = id;
  }
  return r;
}

export function stampEnvelope(o) {
  if (!o || typeof o !== "object") return o;
  if (o.schemaVersion == null) o.schemaVersion = SCHEMA_VERSION;
  o.sourceMachine = SOURCE_MACHINE;
  return o;
}
