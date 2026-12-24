// OPTIONAL tool (Node 18+): builds data/real/nflverse-nfl.js and data/real/mlb-statsapi.js
// from free, openly published sources:
//   - nflverse nfldata games.csv (https://github.com/nflverse/nfldata) — NFL games 1999+ with closing lines
//   - MLB Stats API (statsapi.mlb.com) — official MLB team season stats
// Run from the app folder: node tools/fetch-free-extras.mjs
import { writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")); // repo root
const NFLVERSE = "https://github.com/nflverse/nfldata/raw/master/data/games.csv";
const MAP = { LA: "LAR", WAS: "WSH" }; // nflverse -> ESPN abbreviations
const ab = (x) => MAP[x] || x;
function parseCSV(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; } else if (c !== "\r") cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const h = rows.shift(); return rows.filter((r) => r.length === h.length).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] === "NA" ? "" : r[i]])));
}
const n = (v) => v === "" || v == null ? null : Number(v);
const fetchedAt = new Date().toISOString();
const csv = await (await fetch(NFLVERSE)).text();
const all = parseCSV(csv).map((g) => ({ id: g.game_id, season: +g.season, type: g.game_type, week: +g.week, day: g.gameday, time: g.gametime, away: ab(g.away_team), home: ab(g.home_team),
  as: n(g.away_score), hs: n(g.home_score), result: n(g.result), total: n(g.total), spread: n(g.spread_line), aml: n(g.away_moneyline), hml: n(g.home_moneyline),
  aso: n(g.away_spread_odds), hso: n(g.home_spread_odds), tl: n(g.total_line), uo: n(g.under_odds), oo: n(g.over_odds), div: g.div_game === "1", roof: g.roof, temp: n(g.temp), wind: n(g.wind),
  arest: n(g.away_rest), hrest: n(g.home_rest), espn: g.espn, neutral: g.location === "Neutral" }));
const done = all.filter((g) => g.result != null);
const season = Math.max(...all.map((g) => g.season));
const win = (o) => o == null ? 100 / 110 : o < 0 ? 100 / -o : o / 100;
// team perspective helpers
function persp(g, t) {
  const home = g.home === t; const margin = home ? g.result : -g.result; const line = home ? -g.spread : g.spread; // team's spread (negative = favored)
  const cover = margin + line; const ats = cover > 0 ? "W" : cover < 0 ? "L" : "P";
  const ou = g.tl == null ? null : g.total > g.tl ? "O" : g.total < g.tl ? "U" : "P";
  return { home, margin, line, cover, ats, ou, fav: line < 0, dog: line > 0, su: margin > 0 ? "W" : margin < 0 ? "L" : "T",
    atsUnits: ats === "W" ? win(home ? g.hso : g.aso) : ats === "L" ? -1 : 0, mlUnits: margin > 0 ? win(home ? g.hml : g.aml) : margin < 0 ? -1 : 0,
    ouUnits: ou === "O" ? win(g.oo) : ou === "U" ? -1 : 0, rest: home ? g.hrest : g.arest, prime: (g.time || "") >= "19:00" || g.week && ["Thursday", "Monday"].includes(g.weekday) };
}
const rec = (arr, k) => { const r = [0, 0, 0]; for (const x of arr) { const v = x[k]; if (v === "W" || v === "O") r[0]++; else if (v === "L" || v === "U") r[1]++; else if (v === "P") r[2]++; } return r; };
const r1 = (x) => Math.round(x * 10) / 10;
const teams = {};
const cur = done.filter((g) => g.season === season && g.type === "REG" && g.spread != null).sort((a, b) => a.day.localeCompare(b.day));
for (const t of [...new Set(cur.flatMap((g) => [g.home, g.away]))]) {
  const gs = cur.filter((g) => g.home === t || g.away === t); const P = gs.map((g) => ({ g, ...persp(g, t) }));
  const after = (res) => P.filter((x, i) => i > 0 && P[i - 1].su === res);
  teams[t] = { games: P.length,
    ats: { overall: rec(P, "ats"), home: rec(P.filter((x) => x.home), "ats"), road: rec(P.filter((x) => !x.home), "ats"), fav: rec(P.filter((x) => x.fav), "ats"), dog: rec(P.filter((x) => x.dog), "ats"), last5: P.slice(-5).map((x) => x.ats), last10: rec(P.slice(-10), "ats") },
    atsDiff: r1(P.reduce((s, x) => s + x.cover, 0) / P.length), atsUnits: r1(P.reduce((s, x) => s + x.atsUnits, 0)), mlUnits: r1(P.reduce((s, x) => s + x.mlUnits, 0)), ouUnits: r1(P.reduce((s, x) => s + x.ouUnits, 0)),
    ou: { overall: rec(P, "ou"), home: rec(P.filter((x) => x.home), "ou"), road: rec(P.filter((x) => !x.home), "ou"), fav: rec(P.filter((x) => x.fav), "ou"), dog: rec(P.filter((x) => x.dog), "ou") },
    avgTotalVsClose: r1(P.reduce((s, x) => s + (x.g.total - x.g.tl), 0) / P.length),
    situational: { afterWin: rec(after("W"), "ats"), afterLoss: rec(after("L"), "ats"), division: rec(P.filter((x) => x.g.div), "ats"), primetime: rec(P.filter((x) => (x.g.time || "") >= "19:00"), "ats"), afterBye: rec(P.filter((x) => (x.rest || 0) >= 13), "ats"), shortRest: rec(P.filter((x) => (x.rest || 9) <= 5), "ats"), outdoorsCold: rec(P.filter((x) => x.g.roof === "outdoors" && x.g.temp != null && x.g.temp <= 35), "ats") },
    log: P.map((x) => ({ wk: x.g.week, day: x.g.day, time: x.g.time, opp: x.home ? x.g.away : "@" + x.g.home, score: (x.home ? x.g.hs + "-" + x.g.as : x.g.as + "-" + x.g.hs), su: x.su, line: x.line, ats: x.ats, tl: x.g.tl, ou: x.ou })) };
}
// head-to-head: last 10 meetings for every unplayed game this season
const upcoming = all.filter((g) => g.season === season && g.result == null);
const h2h = {};
for (const u of upcoming) {
  const key = [u.home, u.away].sort().join("-"); if (h2h[key]) continue;
  h2h[key] = done.filter((g) => (g.home === u.home && g.away === u.away) || (g.home === u.away && g.away === u.home)).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 10)
    .map((g) => ({ date: g.day, season: g.season, type: g.type, home: g.home, away: g.away, hs: g.hs, as: g.as, spread: g.spread, tl: g.tl, homeAts: g.spread == null ? null : (g.result > g.spread ? "W" : g.result < g.spread ? "L" : "P"), ou: g.tl == null ? null : g.total > g.tl ? "O" : g.total < g.tl ? "U" : "P" }));
}
// key numbers: share of games decided by exactly N points, and push rate when the closing spread is exactly N (1999 - last season)
const hist = done.filter((g) => g.season < season && g.spread != null);
const keyNumbers = {};
for (const k of [1, 2, 3, 4, 6, 7, 10, 14]) { const onLine = hist.filter((g) => Math.abs(g.spread) === k); keyNumbers[k] = { marginPct: r1(hist.filter((g) => Math.abs(g.result) === k).length / hist.length * 1000) / 10, linesAtK: onLine.length, pushPct: onLine.length ? r1(onLine.filter((g) => g.result === g.spread).length / onLine.length * 1000) / 10 : null }; }
const histMeta = { games: hist.length, from: Math.min(...hist.map((g) => g.season)), to: Math.max(...hist.map((g) => g.season)), homeCoverPct: r1(hist.filter((g) => g.result > g.spread).length / hist.filter((g) => g.result !== g.spread).length * 1000) / 10, overPct: r1(hist.filter((g) => g.tl != null && g.total > g.tl).length / hist.filter((g) => g.tl != null && g.total !== g.tl).length * 1000) / 10 };
const rest = {}; for (const u of upcoming) rest[u.espn] = { away: u.arest, home: u.hrest, div: u.div, roof: u.roof };
const nfl = { source: "nflverse nfldata games.csv (" + NFLVERSE + "), open data", fetchedAt, season, seasonGames: cur.length, lastGameDate: cur.length ? cur[cur.length - 1].day : null, teams, h2h, keyNumbers, histMeta, rest };
writeFileSync("data/real/nflverse-nfl.js.tmp", "// REAL DATA: NFL betting results computed from nflverse games.csv (closing lines). Built " + fetchedAt + "\nwindow.NFLVERSE_DATA = " + JSON.stringify(nfl) + ";\n");
renameSync("data/real/nflverse-nfl.js.tmp", "data/real/nflverse-nfl.js");
console.log("nflverse season", season, "games", cur.length, "teams", Object.keys(teams).length, "h2h pairs", Object.keys(h2h).length, "key", JSON.stringify(keyNumbers[3]), JSON.stringify(histMeta));
// ---- MLB Stats API team season stats ----
const mlbSeason = new Date().getMonth() < 2 ? new Date().getFullYear() - 1 : new Date().getFullYear();
const grab = async (group) => (await (await fetch("https://statsapi.mlb.com/api/v1/teams/stats?season=" + mlbSeason + "&group=" + group + "&stats=season&sportIds=1")).json());
const [hit, pit] = await Promise.all([grab("hitting"), grab("pitching")]);
const mlbTeams = {};
for (const s of hit.stats[0].splits) mlbTeams[s.team.id] = { name: s.team.name, hitting: { avg: s.stat.avg, obp: s.stat.obp, slg: s.stat.slg, ops: s.stat.ops, runs: s.stat.runs, homeRuns: s.stat.homeRuns, stolenBases: s.stat.stolenBases, strikeOuts: s.stat.strikeOuts, gamesPlayed: s.stat.gamesPlayed } };
for (const s of pit.stats[0].splits) { const t = mlbTeams[s.team.id] || (mlbTeams[s.team.id] = { name: s.team.name }); t.pitching = { era: s.stat.era, whip: s.stat.whip, strikeoutsPer9: s.stat.strikeoutsPer9Inn, walksPer9: s.stat.walksPer9Inn, homeRunsPer9: s.stat.homeRunsPer9, numberOfPitches: s.stat.numberOfPitches, gamesPlayed: s.stat.gamesPlayed, saves: s.stat.saves }; }
const mlb = { source: "MLB Stats API (statsapi.mlb.com), free public endpoint", fetchedAt, season: mlbSeason, teams: mlbTeams };
writeFileSync("data/real/mlb-statsapi.js.tmp", "// REAL DATA: MLB team season stats from the MLB Stats API. Built " + fetchedAt + "\nwindow.MLB_STATSAPI = " + JSON.stringify(mlb) + ";\n");
renameSync("data/real/mlb-statsapi.js.tmp", "data/real/mlb-statsapi.js");
console.log("mlb", mlbSeason, Object.keys(mlbTeams).length, JSON.stringify(Object.values(mlbTeams)[0]).slice(0, 300));
