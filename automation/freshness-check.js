#!/usr/bin/env node
// Checks EdgeLine's in-file timestamps. No dependencies or secrets.
// Usage: node automation/freshness-check.js [repo-root]
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, "..");
const LEAGUES = ["NFL", "NBA", "NHL", "MLB"];
const SNAPSHOT = "data/real/espn-snapshot.js";
const GAMES = "data/contracts/edgeline-games.v1.json";
const PICKS = "data/contracts/edgeline-picks.v1.json";
const PROPS = "data/real/player-props.js";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const oneLine = (s) => String(s).replace(/\s+/g, " ").trim();

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});
function pacific(ms) {
  const p = Object.fromEntries(formatter.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return p.year + "-" + p.month + "-" + p.day + " " + p.hour + ":" + p.minute + " PT";
}

function check(root = ROOT, now = Date.now()) {
  const cache = new Map();

  function read(file, globalName) {
    if (!cache.has(file)) {
      try {
        let text;
        try { text = fs.readFileSync(path.join(root, file), "utf8").replace(/^\uFEFF/, ""); }
        catch (e) { throw new Error(file + (e.code === "ENOENT" ? " is missing" : " cannot be read (" + (e.code || e.message) + ")")); }
        if (!text.trim()) throw new Error(file + " is empty");
        let data;
        try {
          if (globalName) {
            const body = text.replace(/^(?:\s*\/\/[^\r\n]*(?:\r?\n|$))*\s*/, "");
            const prefix = new RegExp("^window\\." + globalName + "\\s*=\\s*");
            if (!prefix.test(body)) throw new Error("expected window." + globalName);
            data = JSON.parse(body.replace(prefix, "").trim().replace(/;\s*$/, ""));
          } else {
            data = JSON.parse(text);
          }
        } catch (e) { throw new Error(file + " is unparseable (" + oneLine(e.message) + ")"); }
        if (!isObj(data)) throw new Error(file + " is unparseable (expected an object)");
        if (!Object.keys(data).length) throw new Error(file + " is empty");
        cache.set(file, { data });
      } catch (e) { cache.set(file, { error: e.message }); }
    }
    const entry = cache.get(file);
    if (entry.error) throw new Error(entry.error);
    return entry.data;
  }

  const failures = [];

  function category(name, limit, collect) {
    const stamps = [];
    const problems = [];
    const attempt = (fn) => { try { return fn(); } catch (e) { problems.push(oneLine(e.message)); return undefined; } };
    const requireData = (ok, message) => { if (!ok) throw new Error(message); };
    const stamp = (value, file, field) => {
      const valid = typeof value === "string" &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value);
      const ms = valid ? Date.parse(value) : NaN;
      requireData(Number.isFinite(ms), file + " has a missing or invalid " + field);
      requireData(ms - now <= 5 * 60000, file + " has a future " + field + " (" + pacific(ms) + ")");
      stamps.push({ ms, file, field });
    };
    attempt(() => collect({ attempt, requireData, stamp }));

    const oldest = stamps.reduce((a, b) => (!a || b.ms < a.ms ? b : a), null);
    const ageOf = (s) => Math.max(0, (now - s.ms) / 60000);
    const describe = (s) => {
      const age = ageOf(s);
      const shown = age > limit ? Math.floor(age) : Math.floor(age);
      return name + " last updated " + pacific(s.ms) + " (" + shown + " min ago, limit " + limit + ")";
    };
    const messages = [];
    if (oldest && ageOf(oldest) > limit) {
      messages.push("STALE: " + describe(oldest) + (name === "main data" ? " [" + oldest.file + "]" : ""));
    }
    if (problems.length) messages.push("INVALID: " + name + ": " + [...new Set(problems)].join(", "));
    if (messages.length) failures.push(messages.join(" | "));
    else console.log("OK: " + describe(oldest));
  }

  category("injuries", 60, ({ requireData, stamp }) => {
    const snap = read(SNAPSHOT, "ESPN_SNAPSHOT");
    requireData(isObj(snap.leagues), SNAPSHOT + " has no leagues");
    let active = 0;
    const missing = [];
    for (const L of LEAGUES) {
      const league = snap.leagues[L];
      requireData(isObj(league) && Array.isArray(league.games), SNAPSHOT + " has no " + L + " games list");
      league.games.forEach((g, i) => {
        requireData(isObj(g), SNAPSHOT + " " + L + " game " + i + " is invalid");
        if (g.state === "post") return; // Finished games are not refreshed.
        active++;
        const field = "leagues." + L + ".games[" + i + "].summaryAt";
        if (!isObj(g.injuries) || !Array.isArray(g.injuries.home) || !Array.isArray(g.injuries.away) || !g.summaryAt) {
          missing.push(L + " " + (g.id || i));
          return;
        }
        stamp(g.summaryAt, SNAPSHOT, field);
      });
    }
    if (missing.length) {
      throw new Error(SNAPSHOT + " is missing injury data for " + missing.length + " unfinished game(s): " +
        missing.slice(0, 5).join(", ") + (missing.length > 5 ? ", ..." : ""));
    }
    // With no unfinished games (for example, the offseason), use the snapshot fetch itself.
    if (!active) {
      stamp(snap.fetchedAt, SNAPSHOT, "fetchedAt");
      for (const L of LEAGUES) stamp(snap.leagues[L].fetchedAt, SNAPSHOT, "leagues." + L + ".fetchedAt");
    }
  });

  category("main data", 300, ({ attempt, requireData, stamp }) => {
    let snapshotGames = 0;
    const snap = attempt(() => read(SNAPSHOT, "ESPN_SNAPSHOT"));
    if (snap) attempt(() => {
      requireData(isObj(snap.leagues), SNAPSHOT + " has no leagues");
      stamp(snap.fetchedAt, SNAPSHOT, "fetchedAt");
      for (const L of LEAGUES) attempt(() => {
        const league = snap.leagues[L];
        requireData(isObj(league) && isObj(league.teams) && Object.keys(league.teams).length > 0 &&
          Array.isArray(league.games), SNAPSHOT + " has empty or missing " + L + " data");
        snapshotGames += league.games.length;
        stamp(league.fetchedAt, SNAPSHOT, "leagues." + L + ".fetchedAt");
      });
    });

    attempt(() => {
      const d = read(GAMES);
      requireData(Array.isArray(d.games), GAMES + " has no games list");
      requireData(d.games.length > 0 || (snap && snapshotGames === 0), GAMES + " games list is empty");
      stamp(d.generatedAt, GAMES, "generatedAt");
    });
    attempt(() => {
      const d = read(PICKS);
      requireData(Array.isArray(d.picks) && d.picks.length > 0, PICKS + " picks list is empty or missing");
      stamp(d.generatedAt, PICKS, "generatedAt");
    });
    // Player props are refreshed only by the two-hour main update. The other main files
    // are also rewritten by the injury refresh, which would hide a stopped main workflow.
    attempt(() => {
      const d = read(PROPS, "PLAYER_PROPS");
      requireData(isObj(d.leagues), PROPS + " has no leagues");
      const count = LEAGUES.reduce((sum, L) => {
        const l = d.leagues[L];
        return sum + (isObj(l) ? ["players", "lines"].reduce((n, k) =>
          n + (l[k] && typeof l[k] === "object" ? Object.keys(l[k]).length : 0), 0) : 0);
      }, 0);
      requireData(count > 0, PROPS + " has no player or line data");
      stamp(d.fetchedAt, PROPS, "fetchedAt");
    });
  });

  for (const f of failures) console.error(f);
  return failures.length ? 1 : 0;
}

if (require.main === module) process.exitCode = check();
module.exports = { check };
