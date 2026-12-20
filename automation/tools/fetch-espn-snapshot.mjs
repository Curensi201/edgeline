// OPTIONAL snapshot tool (needs Node 18+). Not required to use the app.
// Rebuilds data/real/espn-snapshot.js from the free ESPN public API using the same
// normalizer the browser uses (js/espn-normalize.js). Run from the app folder:
//    node tools/fetch-espn-snapshot.mjs
import { writeFileSync, mkdirSync, renameSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."); // repo root (site root)
process.chdir(ROOT);
const N = require(path.join(ROOT, "js/espn-normalize.js"));
async function get(url) {
  for (let i = 0; i < 3; i++) { try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); if (r.status === 429) await new Promise((s) => setTimeout(s, 5000)); } catch (e) {} await new Promise((s) => setTimeout(s, 800)); }
  console.error("FAILED", url); return null;
}
const out = { source: "ESPN public site API (site.api.espn.com) — free, no key", fetchedAt: new Date().toISOString(), leagues: {} };
for (const L of ["NFL", "NBA", "NHL", "MLB"]) {
  try { out.leagues[L] = await N.fetchLeague(L, get, { concurrency: 6 }); const d = out.leagues[L]; console.log(L, "teams", Object.keys(d.teams).length, "games", d.games.length, "withOdds", d.games.filter((g) => g.odds).length); }
  catch (e) { console.error(L, "failed:", e.message); process.exitCode = 1; }
}
if (Object.keys(out.leagues).length < 4) { console.error("Incomplete fetch; keeping the previous snapshot."); process.exit(1); }
mkdirSync("data/real", { recursive: true });
writeFileSync("data/real/espn-snapshot.js.tmp", "// REAL DATA snapshot from ESPN public API. Generated " + out.fetchedAt + " by tools/fetch-espn-snapshot.mjs\nwindow.ESPN_SNAPSHOT = " + JSON.stringify(out) + ";\n");
renameSync("data/real/espn-snapshot.js.tmp", "data/real/espn-snapshot.js"); // atomic swap: never leaves a half-written file
console.log("wrote data/real/espn-snapshot.js");
