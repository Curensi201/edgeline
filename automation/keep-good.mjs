#!/usr/bin/env node
// Runs one data fetch script and keeps the last good file if the fetch fails or comes back empty.
// Usage (from the repo root): node automation/keep-good.mjs <espn|public-bets|player-props|extras|team-betting>
// Exit code is always 0 unless the guard itself breaks, so one failed source never stops the run.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, copyFileSync, rmSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);
const LEAGUES = ["NFL", "NBA", "NHL", "MLB"];

function load(file, globalName) {
  if (!existsSync(file)) return null;
  try { const ctx = { window: {} }; vm.runInNewContext(readFileSync(file, "utf8"), ctx); return ctx.window[globalName] ?? ctx[globalName] ?? null; }
  catch { return null; }
}
const n = (o) => (o ? Object.keys(o).length : 0);

// Returns null when the new file is acceptable, otherwise a reason string.
const CHECKS = {
  espn: {
    script: "automation/tools/fetch-espn-snapshot.mjs",
    files: [["data/real/espn-snapshot.js", "ESPN_SNAPSHOT"]],
    bad(nw, old) {
      const d = nw[0]; if (!d || !d.leagues) return "unreadable";
      for (const L of LEAGUES) {
        const a = d.leagues[L]; if (!a) return L + " missing";
        if (n(a.teams) < 20) return L + " has too few teams";
        const b = old[0]?.leagues?.[L];
        if (b && (b.games || []).length > 0 && (a.games || []).length === 0) return L + " games went from " + b.games.length + " to 0";
      }
      return null;
    },
  },
  "public-bets": {
    script: "automation/tools/fetch-public-bets.mjs",
    files: [["data/real/public-bets.js", "PUBLIC_BETS"]],
    bad(nw) {
      const d = nw[0]; if (!d || !d.leagues) return "unreadable";
      const ok = LEAGUES.filter((L) => d.leagues[L]);
      if (!ok.length) return "no league readable";
      return null;
    },
  },
  "player-props": {
    script: "automation/tools/fetch-player-props.mjs",
    files: [["data/real/player-props.js", "PLAYER_PROPS"]],
    bad(nw, old) {
      const d = nw[0]; if (!d || !d.leagues) return "unreadable";
      const count = (x, k) => LEAGUES.reduce((s, L) => s + n(x?.leagues?.[L]?.[k]), 0);
      const logs = count(d, "players"), lines = count(d, "lines");
      const oLogs = count(old[0], "players"), oLines = count(old[0], "lines");
      if (logs === 0 && oLogs > 0) return "player logs went from " + oLogs + " to 0";
      if (lines === 0 && logs === 0) return "empty";
      console.log("  player props: players with logs", logs, "(was", oLogs + "), games with lines", lines, "(was", oLines + ")");
      return null;
    },
  },
  // v25.1: defense vs position, NFL snap % and target share. Run on its own, or by the player-props step when stale.
  "player-context": {
    script: "automation/tools/fetch-player-context.mjs",
    files: [["data/real/player-context.js", "PLAYER_CONTEXT"]],
    bad(nw) {
      const d = nw[0]; if (!d || !d.dvp) return "unreadable";
      for (const L of ["NFL", "NBA", "NHL"]) if (!d.dvp[L]) return L + " missing";
      if (n(d.dvp.NFL.teams) < 28) return "NFL defenses missing";
      return null;
    },
  },
  "team-betting": {
    script: "automation/tools/fetch-team-betting.mjs",
    files: [["data/real/team-betting.js", "TEAM_BETTING"]],
    bad(nw) {
      const d = nw[0]; if (!d || !d.leagues) return "unreadable";
      for (const L of ["NBA", "NHL", "MLB"]) { const x = d.leagues[L]; if (!x || n(x.teams) < 25) return L + " teams missing"; }
      return null;
    },
  },
  extras: {
    script: "automation/tools/fetch-free-extras.mjs",
    files: [["data/real/nflverse-nfl.js", "NFLVERSE_DATA"], ["data/real/mlb-statsapi.js", "MLB_STATSAPI"]],
    bad(nw) {
      if (!nw[0] || n(nw[0].teams) < 32) return "nflverse teams missing";
      if (!nw[1] || n(nw[1].teams) < 30) return "MLB teams missing";
      return null;
    },
  },
};

const which = process.argv[2];
const cfg = CHECKS[which];
if (!cfg) { console.error("unknown fetch:", which); process.exit(2); }
const bak = path.join(ROOT, ".keep-good", which);
mkdirSync(bak, { recursive: true });
const had = cfg.files.map(([f]) => { const b = path.join(bak, path.basename(f)); if (existsSync(f)) { copyFileSync(f, b); return b; } return null; });
const old = cfg.files.map(([f, g]) => load(f, g));
const before = cfg.files.map(([f]) => (existsSync(f) ? readFileSync(f, "utf8") : null));

let failed = null;
try { execFileSync(process.execPath, [cfg.script], { cwd: ROOT, stdio: "inherit", timeout: 15 * 60 * 1000 }); }
catch (e) { failed = "script exited with " + (e.status ?? e.code ?? e.message); }
if (!failed) {
  const nw = cfg.files.map(([f, g]) => load(f, g));
  failed = cfg.bad(nw, old);
}
if (failed) {
  cfg.files.forEach(([f], i) => { if (had[i]) copyFileSync(had[i], f); else rmSync(f, { force: true }); });
  console.log("::warning::" + which + " fetch failed (" + failed + "); kept the last good file(s)");
} else {
  const changed = cfg.files.some(([f], i) => (existsSync(f) ? readFileSync(f, "utf8") : null) !== before[i]);
  console.log(which + ": OK" + (changed ? ", file updated" : ", no change"));
}
rmSync(path.join(ROOT, ".keep-good"), { recursive: true, force: true });

// v25.1: the workflow already calls the player-props step, so the once-a-day player context refresh hangs off it.
if (which === "player-props") {
  const c = load("data/real/player-context.js", "PLAYER_CONTEXT");
  const age = c && c.fetchedAt ? Date.now() - new Date(c.fetchedAt).getTime() : Infinity;
  if (age > 18 * 3600 * 1000) { try { execFileSync(process.execPath, ["automation/keep-good.mjs", "player-context"], { cwd: ROOT, stdio: "inherit", timeout: 12 * 60 * 1000 }); } catch (e) { console.log("::warning::player-context step failed: " + e.message); } }
}

if (which === "espn") {
  try {
    console.log("  [history-backfill] running incremental H2H / NBA pace / NHL goalie update...");
    execFileSync(process.execPath, ["automation/tools/fetch-history-backfill.mjs"], { stdio: "inherit" });
  } catch (e) {
    console.log("  [history-backfill] skipped: " + e.message);
  }
}
