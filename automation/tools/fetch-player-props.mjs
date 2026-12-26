// Builds data/real/player-props.js : REAL player game logs + REAL DraftKings player prop lines.
// Sources (free, no key, CORS "*"):
//   Game logs : ESPN athlete gamelog  https://site.web.api.espn.com/apis/common/v3/sports/{sport}/{league}/athletes/{id}/gamelog
//   Prop lines: ESPN core odds API     https://sports.core.api.espn.com/v2/sports/{sport}/leagues/{league}/events/{id}/competitions/{id}/odds/100/propBets
// Usage: node tools/fetch-player-props.mjs   (needs data/real/espn-snapshot.js already built)
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."); // repo root
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", Accept: "application/json" };
globalThis.window = globalThis; eval(fs.readFileSync(path.join(ROOT, "data/real/espn-snapshot.js"), "utf8"));
const SNAP = globalThis.ESPN_SNAPSHOT;
const SPORT = { NFL: ["football", "nfl"], NBA: ["basketball", "nba"], NHL: ["hockey", "nhl"], MLB: ["baseball", "mlb"] };
// prop type id -> [key, label, stat formula over a game-log row]
const TYPES = {
  NFL: { 8: ["passYds", "Passing Yards"], 10: ["passTD", "Passing TDs"], 11: ["carries", "Rush Attempts"], 12: ["rushYds", "Rushing Yards"], 13: ["recYds", "Receiving Yards"], 14: ["rec", "Receptions"] },
  NBA: { 1: ["pts", "Points"], 2: ["ast", "Assists"], 3: ["reb", "Rebounds"], 4: ["threes", "3-Pointers Made"], 90: ["pra", "Pts + Reb + Ast"] },
  NHL: { 1: ["pts", "Points"], 2: ["ast", "Assists"], 42: ["sog", "Shots on Goal"] },
  MLB: {},
};
const STATMAP = {
  NFL: { passingYards: "passYds", passingTouchdowns: "passTD", rushingAttempts: "carries", rushingYards: "rushYds", receivingYards: "recYds", receptions: "rec", receivingTargets: "tgt" },
  NBA: { points: "pts", assists: "ast", totalRebounds: "reb", "threePointFieldGoalsMade-threePointFieldGoalsAttempted": "threes", minutes: "min" },
  NHL: { points: "pts", assists: "ast", shotsTotal: "sog", goals: "g", timeOnIcePerGame: "toi" },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url, tries = 3) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch (e) {} await sleep(600 * (i + 1)); }
  return null;
}
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }
const num = (v) => { if (v == null || v === "" || v === "-") return null; if (typeof v === "string" && v.includes("-") && /^\d+-\d+$/.test(v)) return +v.split("-")[0]; if (typeof v === "string" && v.includes(":")) { const [m, s] = v.split(":"); return +m + (+s) / 60; } const x = parseFloat(String(v).replace(/,/g, "")); return isNaN(x) ? null : x; };

const PTD = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
const ptDate = (iso) => { const d = new Date(iso); return isNaN(d) ? String(iso || "").slice(0, 10) : PTD.format(d); }; // v25.1: night games keep their real calendar day
async function gamelog(L, pid, season) {
  const [sp, lg] = SPORT[L];
  const j = await getJSON("https://site.web.api.espn.com/apis/common/v3/sports/" + sp + "/" + lg + "/athletes/" + pid + "/gamelog" + (season ? "?season=" + season : ""));
  if (!j) return null;
  if (!j.names) return [];
  const fgi = L === "NBA" ? j.names.indexOf("fieldGoalsMade-fieldGoalsAttempted") : -1; // v25.1: shot attempts (usage)
  const idx = {}; j.names.forEach((n, i) => { if (STATMAP[L][n] && idx[STATMAP[L][n]] == null) idx[STATMAP[L][n]] = i; });
  const rows = [];
  for (const st of j.seasonTypes || []) {
    if (!/regular/i.test(st.displayName || "")) continue;
    for (const c of st.categories || []) for (const e of c.events || []) {
      const ev = j.events?.[e.eventId]; if (!ev) continue;
      const s = {}; for (const [k, i] of Object.entries(idx)) { const v = num(e.stats[i]); s[k] = v == null ? null : Math.round(v * 10) / 10; }
      if (fgi >= 0) { const m = String(e.stats[fgi] || "").match(/^\d+-(\d+)$/); if (m) s.fga = +m[1]; }
      if (L === "NBA") s.pra = s.pts != null && s.reb != null && s.ast != null ? s.pts + s.reb + s.ast : null;
      rows.push({ _id: e.eventId, d: ptDate(ev.gameDate), opp: ev.opponent?.abbreviation || null, ha: ev.atVs === "@" ? "A" : "H", res: ev.gameResult || null, s });
    }
  }
  const seen = new Set(); const uniq = rows.filter((r) => !seen.has(r._id) && seen.add(r._id)).filter((r) => Object.values(r.s).some((v) => v != null)); uniq.forEach((r) => { delete r._id; for (const k of Object.keys(r.s)) if (r.s[k] == null) delete r.s[k]; });
  uniq.sort((a, b) => b.d.localeCompare(a.d)); // newest first
  return uniq.slice(0, 100); // v25.1: the whole season (was 30 games)
}
// v24.7: returns null when the feed could not be read (so saved lines can be kept), else the list of lines.
async function propBets(L, gid) {
  const [sp, lg] = SPORT[L]; const items = []; let read = false;
  for (let p = 1; p <= 6; p++) {
    const j = await getJSON("https://sports.core.api.espn.com/v2/sports/" + sp + "/leagues/" + lg + "/events/" + gid + "/competitions/" + gid + "/odds/100/propBets?limit=1000&page=" + p);
    if (!j || !j.items) { if (p === 1) return null; break; }
    read = true; items.push(...j.items); if (p >= (j.pageCount || 1)) break;
  }
  if (!read) return null;
  const by = {};
  for (const it of items) {
    const t = TYPES[L][it.type?.id]; if (!t || !it.athlete?.$ref) continue;
    const pid = (it.athlete.$ref.match(/athletes\/(\d+)/) || [])[1]; if (!pid) continue;
    const line = it.current?.target?.value ?? num(it.odds?.total?.value); if (line == null) continue;
    const k = pid + "|" + t[0];
    const o = by[k] || (by[k] = { pid, key: t[0], label: t[1], line, open: it.open?.target?.value ?? null, prices: [], openPrices: [], updated: it.lastUpdated || null, conflict: false });
    if (o.line !== line) o.conflict = true; // same pull lists two different lines for this prop
    const am = it.odds?.american; if (am?.value != null) { o.prices.push(num(am.value)); o.openPrices.push(num(am.open)); }
  }
  return Object.values(by).map((o) => ({ ...o, prices: o.prices.length === 2 ? o.prices : null, openPrices: o.openPrices.length === 2 ? o.openPrices : null }));
}
// v24.7: last saved lines, used to hold a line when the two pulls disagree or the feed goes backwards.
let PREV = null;
try { const w = {}; new Function("window", fs.readFileSync(path.join(ROOT, "data/real/player-props.js"), "utf8"))(w); PREV = w.PLAYER_PROPS || null; } catch (e) { PREV = null; }
const prevLines = (L, gid) => { const m = new Map(); for (const x of PREV?.leagues?.[L]?.lines?.[gid] || []) m.set(x.pid + "|" + x.key, x); return m; };
// v25.1: team rosters, so every player with a posted line gets a name, position and team (not only team leaders).
async function roster(L, team) {
  const [sp, lg] = SPORT[L];
  const j = await getJSON("https://site.api.espn.com/apis/site/v2/sports/" + sp + "/" + lg + "/teams/" + team.id + "/roster");
  const all = (j?.athletes || []).flatMap((x) => (Array.isArray(x.items) ? x.items : [x]));
  return all.filter((x) => x && x.id).map((x) => [String(x.id), { name: x.displayName || x.fullName, pos: x.position?.abbreviation || null, team: team.abbr }]);
}
// v25.1: last season's games vs the upcoming opponent (for "vs this opponent"). Last season never changes, so a saved answer is reused.
async function lastSeasonVs(L, pid, opp, year, prev) {
  if (!opp || !year) return null;
  if (prev && prev.opp === opp && prev.season === year - 1) return prev;
  const rows = await gamelog(L, pid, year - 1);
  return rows ? { opp, season: year - 1, games: rows.filter((r) => r.opp === opp) } : null;
}
const stats = { confirmed: 0, heldDisagree: 0, heldOlder: 0, added: 0, dropped: 0 };
// Decide one prop line from pull A, pull B and the last saved line.
function settle(a, b, prev, now) {
  const aOk = a && !a.conflict, bOk = b && !b.conflict;
  const agree = aOk && bOk && a.line === b.line;
  if (agree) {
    const nx = { ...a }; delete nx.conflict;
    if (!prev) { stats.added++; return { ...nx, lastConfirmed: now }; }
    if (nx.line !== prev.line && prev.updated && nx.updated && nx.updated < prev.updated) { stats.heldOlder++; return prev; } // never go back to an older source update
    stats.confirmed++;
    return { ...nx, lastConfirmed: now };
  }
  if (prev) { stats.heldDisagree++; return prev; }
  return null; // new prop whose pulls disagree: not shown until confirmed
}
function settleGame(L, gid, pullA, pullB, now, players) {
  const prev = prevLines(L, gid);
  if (pullA == null && pullB == null) return [...prev.values()]; // feed unreadable: keep saved lines as they were
  const ia = new Map((pullA || []).map((x) => [x.pid + "|" + x.key, x]));
  const ib = new Map((pullB || []).map((x) => [x.pid + "|" + x.key, x]));
  const keys = new Set([...ia.keys(), ...ib.keys()]);
  const out = [];
  for (const k of keys) { const r = settle(ia.get(k), ib.get(k), prev.get(k), now); if (r && players.has(r.pid)) out.push(r); }
  // a saved line missing from a pull that failed to read is kept; missing from both good pulls means the book removed it
  if (pullA == null || pullB == null) for (const [k, x] of prev) if (!keys.has(k)) out.push(x);
  else for (const k of prev.keys()) if (!keys.has(k)) stats.dropped++;
  return out;
}

const out = { source: "ESPN athlete game logs (site.web.api.espn.com) + DraftKings player prop lines via ESPN core odds API (sports.core.api.espn.com) — free, no key", fetchedAt: new Date().toISOString(), leagues: {} };
for (const L of ["NFL", "NBA", "NHL", "MLB"]) {
  const lg = SNAP.leagues[L]; const games = (lg?.games || []).filter((g) => g.state === "pre");
  const players = new Map();
  for (const g of games) for (const side of ["home", "away"]) for (const ld of g.leaders[side] || []) if (ld.playerId) players.set(ld.playerId, { name: ld.player, pos: ld.pos || null, team: side === "home" ? g.home.abbr : g.away.abbr });
  const leaderIds = [...players.keys()];
  const teamsUp = new Map(); for (const g of games) for (const t of [g.home, g.away]) teamsUp.set(t.abbr, t);
  await pool([...teamsUp.values()], 6, async (t) => { for (const [id, p] of await roster(L, t)) if (!players.has(id)) players.set(id, p); });
  for (const [id, p] of Object.entries(PREV?.leagues?.[L]?.players || {})) if (!players.has(id) && teamsUp.has(p.team)) players.set(id, { name: p.name, pos: p.pos, team: p.team });
  const lines = {}, seenPids = new Set();
  const pullA = {}, pullB = {};
  await pool(games, 4, async (g) => { pullA[g.id] = await propBets(L, g.id); });
  await sleep(5000); // v24.7: second pull a short pause later
  await pool(games, 4, async (g) => { pullB[g.id] = await propBets(L, g.id); });
  const now = new Date().toISOString();
  for (const o of [pullA, pullB]) for (const xs of Object.values(o)) for (const x of xs || []) seenPids.add(x.pid);
  for (const g of games) { const settled = settleGame(L, g.id, pullA[g.id], pullB[g.id], now, players); if (settled.length) lines[g.id] = settled; }
  // Logs: every player with a posted line, the team leaders, and listed injured players (for with/without splits).
  const want = new Set(leaderIds);
  for (const ls of Object.values(lines)) for (const x of ls) want.add(x.pid);
  for (const g of games) for (const side of ["home", "away"]) for (const i of g.injuries?.[side] || []) if (i.id && players.has(String(i.id)) && (L !== "NFL" || /^(QB|RB|WR|TE|FB)$/.test(players.get(String(i.id)).pos || ""))) want.add(String(i.id));
  const nextOpp = {};
  for (const g of games.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))) { nextOpp[g.home.abbr] = g.away.abbr; nextOpp[g.away.abbr] = g.home.abbr; }
  const hasLine = new Set(Object.values(lines).flat().map((x) => x.pid));
  const year = +lg.seasonYear || 0; let kept = 0;
  const logs = {};
  await pool([...want], 8, async (pid) => {
    const info = players.get(pid), old = PREV?.leagues?.[L]?.players?.[pid];
    let rows = await gamelog(L, pid);
    if (rows == null && old?.games?.length) { rows = old.games; kept++; } // feed hiccup: keep the saved log
    if (!rows || !rows.length) return;
    logs[pid] = { ...info, games: rows };
    if (hasLine.has(pid)) { const v = await lastSeasonVs(L, pid, nextOpp[info.team], year, old?.vs); if (v) logs[pid].vs = v; }
  });
  if (kept) console.log(L, "kept saved logs for", kept, "players");
  const noInfo = new Set(seenPids); for (const p of players.keys()) noInfo.delete(p);
  if (noInfo.size) console.log(L, "players with a line but not on either roster:", noInfo.size);
  out.leagues[L] = { players: logs, lines };
  console.log(L, "games", games.length, "players", players.size, "with logs", Object.keys(logs).length, "games with real lines", Object.keys(lines).length, "lines", Object.values(lines).flat().length, "priced", Object.values(lines).flat().filter((x) => x.prices).length);
}
const file = path.join(ROOT, "data/real/player-props.js");
fs.writeFileSync(file, "// REAL DATA: player game logs (ESPN) + DraftKings player prop lines (via ESPN core API). Generated " + out.fetchedAt + " by tools/fetch-player-props.mjs\nwindow.PLAYER_PROPS = " + JSON.stringify(out) + ";\n");
console.log("line check:", JSON.stringify(stats));
console.log("wrote", file, fs.statSync(file).size, "bytes");

// v25.2.3: final-game recap snapshot (line scores, team stats, box lines, prop lines, game logs)
try { const { execFileSync } = await import("node:child_process"); execFileSync(process.execPath, [path.join(ROOT, "automation/tools/fetch-finals.mjs")], { stdio: "inherit" }); } catch (e) { console.log("finals snapshot failed, keeping the last one:", e.message); }
