// v23.2: REAL team betting results (ATS / puck line / run line, over/under, units) for NBA, NHL and MLB,
// computed from closing lines on finished games. Free public JSON, no key.
// Output: data/real/team-betting.js (window.TEAM_BETTING). Incremental: finished games already saved are not re-fetched.
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";

const OUT = "data/real/team-betting.js";
const SPORT = { NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" };
const loadWin = (f) => { const w = {}; new Function("window", readFileSync(f, "utf8"))(w); return w; };
const snap = loadWin("data/real/espn-snapshot.js").ESPN_SNAPSHOT;
const prev = existsSync(OUT) ? loadWin(OUT).TEAM_BETTING : null;

const getJSON = async (url) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(url); if (r.ok) return await r.json(); } catch {} await new Promise((r) => setTimeout(r, 700)); } return null; };
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
const dayDiff = (a, b) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5);
const etDay = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

async function seasonGames(L) {
  const season = snap.leagues[L].seasonYear;
  const base = "https://site.api.espn.com/apis/site/v2/sports/" + SPORT[L] + "/scoreboard?seasontype=2&dates=";
  // find season span: probe months
  const startYear = L === "MLB" ? season : season - 1;
  const from = new Date(Date.UTC(startYear, L === "MLB" ? 2 : 8, L === "MLB" ? 15 : 1));
  const end = L === "MLB" ? new Date(Date.UTC(season, 10, 5)) : new Date();
  const days = []; for (let d = new Date(from); d <= end; d.setUTCDate(d.getUTCDate() + 1)) days.push(ymd(d));
  const games = new Map();
  let idx = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (idx < days.length) {
      const day = days[idx++];
      const j = await getJSON(base + day); if (!j) continue;
      for (const e of j.events || []) {
        const c = e.competitions[0]; if (!c || !c.status || !c.status.type.completed) continue;
        if (j.season && j.season.type && j.season.type !== 2) continue;
        if (e.season && e.season.type && e.season.type !== 2) continue;
        const h = c.competitors.find((x) => x.homeAway === "home"), a = c.competitors.find((x) => x.homeAway === "away");
        if (!h || !a || h.score == null || a.score == null) continue;
        games.set(String(e.id), { id: String(e.id), date: e.date, season: e.season && e.season.year, type: e.season && e.season.type, home: h.team.abbreviation, away: a.team.abbreviation, hs: +h.score, as: +a.score, neutral: !!c.neutralSite });
      }
    }
  }));
  return [...games.values()].filter((g) => g.type == null || g.type === 2).sort((a, b) => a.date.localeCompare(b.date));
}

async function closing(L, g) {
  const j = await getJSON("https://site.api.espn.com/apis/site/v2/sports/" + SPORT[L] + "/summary?event=" + g.id);
  if (!j) return undefined; // fetch failed: try again next run
  const p = (j.pickcenter || []).find((x) => x.spread != null || x.overUnder != null) || (j.pickcenter || [])[0];
  if (!p) return null; // no closing line posted
  const ao = p.awayTeamOdds || {}, ho = p.homeTeamOdds || {};
  return { sh: p.spread ?? null, tl: p.overUnder ?? null, aml: ao.moneyLine ?? null, hml: ho.moneyLine ?? null, aso: ao.spreadOdds ?? null, hso: ho.spreadOdds ?? null, oo: p.overOdds ?? null, uo: p.underOdds ?? null };
}

const win = (o) => o == null ? 100 / 110 : o < 0 ? 100 / -o : o / 100;
function persp(g, t) {
  const home = g.home === t; const margin = home ? g.hs - g.as : g.as - g.hs; const line = g.sh == null ? null : home ? g.sh : -g.sh;
  const cover = line == null ? null : margin + line; const ats = cover == null ? null : cover > 0 ? "W" : cover < 0 ? "L" : "P";
  const total = g.hs + g.as; const ou = g.tl == null ? null : total > g.tl ? "O" : total < g.tl ? "U" : "P";
  const ml = home ? g.hml : g.aml;
  return { home, margin, line, cover, ats, ou, total, fav: line != null && line < 0, dog: line != null && line > 0,
    atsUnits: ats === "W" ? win(home ? g.hso : g.aso) : ats === "L" ? -1 : 0,
    mlUnits: ml == null ? null : margin > 0 ? win(ml) : margin < 0 ? -1 : 0,
    ouUnits: ou === "O" ? win(g.oo) : ou === "U" ? -1 : 0, su: margin > 0 ? "W" : margin < 0 ? "L" : "T" };
}
const rec = (arr, k) => { const r = [0, 0, 0]; for (const x of arr) { const v = x[k]; if (v === "W" || v === "O") r[0]++; else if (v === "L" || v === "U") r[1]++; else if (v === "P") r[2]++; } return r; };
const r1 = (x) => Math.round(x * 10) / 10;

function teamRecords(L, games) {
  const teams = {};
  const div = {}; // unused
  const byTeam = {};
  for (const g of games) for (const t of [g.home, g.away]) (byTeam[t] = byTeam[t] || []).push(g);
  for (const [t, gs] of Object.entries(byTeam)) {
    const P = gs.map((g, i) => {
      const x = persp(g, t); const day = etDay(g.date);
      const prevDay = i > 0 ? etDay(gs[i - 1].date) : null;
      const rest = prevDay ? dayDiff(day, prevDay) - 1 : null;
      const opp = g.home === t ? g.away : g.home;
      const oppGames = byTeam[opp] || []; const oi = oppGames.indexOf(g);
      const oppPrev = oi > 0 ? etDay(oppGames[oi - 1].date) : null;
      const oppRest = oppPrev ? dayDiff(day, oppPrev) - 1 : null;
      const in4 = gs.filter((q) => { const d = dayDiff(day, etDay(q.date)); return d >= 0 && d <= 3; }).length;
      return { g, ...x, rest, oppRest, b2b: rest === 0, threeInFour: in4 >= 3, prevSu: i > 0 ? persp(gs[i - 1], t).su : null };
    });
    const A = P.filter((x) => x.ats != null);
    if (!A.length) continue;
    const O = P.filter((x) => x.ou != null);
    const mlU = P.filter((x) => x.mlUnits != null);
    teams[t] = { games: A.length,
      ats: { overall: rec(A, "ats"), home: rec(A.filter((x) => x.home), "ats"), road: rec(A.filter((x) => !x.home), "ats"), fav: rec(A.filter((x) => x.fav), "ats"), dog: rec(A.filter((x) => x.dog), "ats"), last5: A.slice(-5).map((x) => x.ats), last10: rec(A.slice(-10), "ats") },
      atsDiff: r1(A.reduce((s, x) => s + x.cover, 0) / A.length), atsUnits: r1(A.reduce((s, x) => s + x.atsUnits, 0)),
      mlUnits: mlU.length ? r1(mlU.reduce((s, x) => s + x.mlUnits, 0)) : null, ouUnits: r1(O.reduce((s, x) => s + x.ouUnits, 0)),
      ou: { overall: rec(O, "ou"), home: rec(O.filter((x) => x.home), "ou"), road: rec(O.filter((x) => !x.home), "ou"), fav: rec(O.filter((x) => x.fav), "ou"), dog: rec(O.filter((x) => x.dog), "ou") },
      avgTotalVsClose: O.length ? r1(O.reduce((s, x) => s + (x.total - x.g.tl), 0) / O.length) : null,
      situational: { afterLoss: rec(A.filter((x) => x.prevSu === "L"), "ats"), backToBack: rec(A.filter((x) => x.b2b), "ats"), threeInFour: rec(A.filter((x) => x.threeInFour), "ats"), restAdv: rec(A.filter((x) => x.rest != null && x.oppRest != null && x.rest > x.oppRest), "ats") } };
  }
  return teams;
}

const out = { source: "Closing lines on finished games (regular season)", fetchedAt: new Date().toISOString(), leagues: {} };
for (const L of ["NBA", "NHL", "MLB"]) {
  const season = snap.leagues[L].seasonYear;
  const games = await seasonGames(L);
  const old = prev && prev.leagues[L] && prev.leagues[L].season === season ? prev.leagues[L].closing || {} : {};
  const closingMap = {};
  let fetched = 0, missing = 0, failed = 0, idx = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (idx < games.length) {
      const g = games[idx++];
      if (g.id in old) { closingMap[g.id] = old[g.id]; continue; }
      const c = await closing(L, g); fetched++;
      if (c === undefined) { failed++; continue; }
      if (c === null) missing++;
      closingMap[g.id] = c;
    }
  }));
  const withLine = games.filter((g) => closingMap[g.id]).map((g) => Object.assign({}, g, closingMap[g.id]));
  const teams = teamRecords(L, games.map((g) => Object.assign({}, g, closingMap[g.id] || {})));
  out.leagues[L] = { season, finishedGames: games.length, gamesWithClosingLine: withLine.length, lastGameDate: games.length ? etDay(games[games.length - 1].date) : null, teams, closing: closingMap };
  console.log(L, "season", season, "finished", games.length, "with closing line", withLine.length, "teams", Object.keys(teams).length, "fetched", fetched, "no line", missing, "failed", failed);
  if (!games.length && prev && prev.leagues[L]) { out.leagues[L] = prev.leagues[L]; console.log(L, "kept previous"); }
}
const total = Object.values(out.leagues).reduce((s, l) => s + (l.gamesWithClosingLine || 0), 0);
if (!total) { console.error("no closing lines at all; not writing"); process.exit(1); }
writeFileSync(OUT + ".tmp", "// REAL DATA: team ATS / over-under records for NBA, NHL and MLB computed from closing lines on finished games. Built " + out.fetchedAt + "\nwindow.TEAM_BETTING = " + JSON.stringify(out) + ";\n");
renameSync(OUT + ".tmp", OUT);
