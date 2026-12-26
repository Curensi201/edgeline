// v25.2.3: builds data/real/finals.js : REAL final-game recap data + player box lines + game logs
// for players who appear in Top performers or have a saved prop pick.
// Sources (free, no key): ESPN game summary (site.api.espn.com) and ESPN athlete gamelog (site.web.api.espn.com).
// Run from the repo root: node automation/tools/fetch-finals.mjs
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", Accept: "application/json" };
globalThis.window = globalThis;
eval(fs.readFileSync(path.join(ROOT, "data/real/espn-snapshot.js"), "utf8"));
const SNAP = globalThis.ESPN_SNAPSHOT;
let PROPS = [];
try { globalThis.window = globalThis; eval(fs.readFileSync(path.join(ROOT, "data/real/live-record.js"), "utf8")); PROPS = (globalThis.EDGELINE_LIVE_RECORD?.props?.picks) || []; } catch (e) { PROPS = []; }
const SPORT = { NFL: ["football", "nfl"], NBA: ["basketball", "nba"], NHL: ["hockey", "nhl"], MLB: ["baseball", "mlb"] };
const DAYS = 10;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url, tries = 3) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch (e) {} await sleep(600 * (i + 1)); }
  return null;
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }
const num = (v) => { if (v == null || v === "" || v === "-") return null; const n = Number(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : null; };
const PTD = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
const ptDate = (iso) => { const d = new Date(iso); return isNaN(d) ? String(iso || "").slice(0, 10) : PTD.format(d); };

const TEAM_STATS = {
  NBA: ["fieldGoalPct", "threePointFieldGoalPct", "freeThrowPct", "totalRebounds", "assists", "totalTurnovers", "turnovers", "pointsInPaint", "fastBreakPoints"],
  NFL: ["totalYards", "netPassingYards", "rushingYards", "turnovers", "possessionTime", "firstDowns", "thirdDownEff", "totalPenaltiesYards", "sacksYardsLost"],
  NHL: ["shotsTotal", "blockedShots", "hits", "faceoffPercent", "powerPlayGoals-powerPlayOpportunities", "penaltyMinutes", "takeaways", "giveaways"],
  MLB: ["runs", "hits", "errors", "homeRuns"],
};
function boxPlayers(L, j, g) {
  const out = {};
  for (const tb of j.boxscore?.players || []) {
    for (const st of tb.statistics || []) {
      const cat = st.name || st.type || "";
      const keys = st.keys || [], labels = st.labels || [];
      for (const a of st.athletes || []) {
        if (!a.athlete || a.didNotPlay) continue;
        const id = String(a.athlete.id);
        const m = {}; keys.forEach((k, i) => { m[k] = a.stats?.[i]; }); labels.forEach((k, i) => { if (!(k in m)) m["L:" + k] = a.stats?.[i]; });
        const p = out[id] || (out[id] = { name: a.athlete.displayName || "", pos: a.athlete.position?.abbreviation || "", team: tb.team?.abbreviation || "", s: {}, roles: {} });
        const S = p.s;
        if (L === "NBA") {
          if (m.minutes === "-" || m.minutes == null) { if (!Object.keys(S).length) delete out[id]; continue; }
          Object.assign(S, { min: m.minutes, pts: num(m.points), reb: num(m.rebounds), ast: num(m.assists), fg: m["fieldGoalsMade-fieldGoalsAttempted"] ?? m["L:FG"], tp: m["threePointFieldGoalsMade-threePointFieldGoalsAttempted"] ?? m["L:3PT"], ft: m["freeThrowsMade-freeThrowsAttempted"] ?? m["L:FT"], stl: num(m.steals), blk: num(m.blocks), to: num(m.turnovers), pm: m.plusMinus ?? m["L:+/-"] });
        } else if (L === "NFL") {
          if (cat === "passing") { p.roles.pass = 1; Object.assign(S, { ca: m["completions/passingAttempts"], passYds: num(m.passingYards), passTD: num(m.passingTouchdowns), int: num(m.interceptions) }); }
          else if (cat === "rushing") { p.roles.rush = 1; Object.assign(S, { carries: num(m.rushingAttempts), rushYds: num(m.rushingYards), rushTD: num(m.rushingTouchdowns) }); }
          else if (cat === "receiving") { p.roles.rec = 1; Object.assign(S, { rec: num(m.receptions), tgt: num(m.receivingTargets), recYds: num(m.receivingYards), recTD: num(m.receivingTouchdowns) }); }
        } else if (L === "NHL") {
          if (cat === "forwards" || cat === "defenses" || cat === "skaters") { p.roles.skater = 1; Object.assign(S, { g: num(m.goals), ast: num(m.assists), sog: num(m.shotsTotal ?? m["L:S"]), toi: m.timeOnIce ?? m["L:TOI"], pm: m.plusMinus ?? m["L:+/-"], blk: num(m.blockedShots), hits: num(m.hits) }); if (!p.pos && cat === "defenses") p.pos = "D"; }
          else if (cat === "goalies") { if (m.timeOnIce === "0:00" || m.timeOnIce == null) continue; p.roles.goalie = 1; p.pos = p.pos || "G"; Object.assign(S, { sv: num(m.saves), sa: num(m.shotsAgainst), svPct: m.savePct, toi: m.timeOnIce, ga: num(m.goalsAgainst) }); }
        } else if (L === "MLB") {
          if (cat === "batting") { p.roles.bat = 1; Object.assign(S, { hab: m["hits-atBats"], hr: num(m.homeRuns), rbi: num(m.RBIs), r: num(m.runs) }); }
          else if (cat === "pitching") { p.roles.pitch = 1; Object.assign(S, { ip: m["fullInnings.partInnings"], k: num(m.strikeouts), er: num(m.earnedRuns), h: num(m.hits) }); }
        }
        for (const k of Object.keys(S)) if (S[k] == null || S[k] === "" || S[k] === "-") delete S[k];
      }
    }
  }
  for (const id of Object.keys(out)) if (!Object.keys(out[id].s).length) delete out[id];
  return out;
}
// Same ranking as the Top performers card, to pick which players get a game log.
const z = (v) => (v == null ? 0 : v);
function topIds(L, players, g) {
  const ids = [];
  for (const sd of ["away", "home"]) {
    const abbr = g[sd].abbr; const list = Object.entries(players).filter(([, p]) => p.team === abbr).map(([id, p]) => ({ id, ...p }));
    let rows = [];
    if (L === "NBA") rows = list.filter((p) => p.s.pts != null).map((p) => ({ id: p.id, score: z(p.s.pts) + 1.2 * z(p.s.reb) + 1.5 * z(p.s.ast) + 2 * z(p.s.stl) + 2 * z(p.s.blk) - z(p.s.to) })).sort((a, b) => b.score - a.score).slice(0, 3);
    else if (L === "NFL") {
      const imp = (p) => z(p.s.passYds) + 25 * z(p.s.passTD) - 15 * z(p.s.int) + z(p.s.rushYds) + 6 * z(p.s.rushTD) + z(p.s.recYds) + 6 * z(p.s.recTD);
      const cats = [["pass", (p) => p.roles.pass && p.s.passYds != null, (p) => z(p.s.passYds)], ["rush", (p) => p.roles.rush && p.s.rushYds != null, (p) => z(p.s.rushYds)], ["rec", (p) => p.roles.rec && p.s.recYds != null, (p) => z(p.s.recYds)]];
      const used = new Set();
      for (const [, ok, val] of cats) { const c = list.filter((p) => ok(p) && !used.has(p.id)).sort((a, b) => val(b) - val(a) || imp(b) - imp(a))[0]; if (c) { used.add(c.id); rows.push(c); } }
      if (rows.length < 3) for (const p of list.filter((p) => !used.has(p.id) && (p.roles.pass || p.roles.rush || p.roles.rec)).sort((a, b) => imp(b) - imp(a))) { if (rows.length >= 3) break; used.add(p.id); rows.push(p); }
    } else if (L === "NHL") rows = list.filter((p) => p.roles.skater || p.roles.goalie).map((p) => ({ id: p.id, score: p.roles.goalie ? z(p.s.sv) * 0.3 : z(p.s.g) * 4 + z(p.s.ast) * 2.5 + z(p.s.sog) * 0.35 })).sort((a, b) => b.score - a.score).slice(0, 3);
    else rows = list.slice(0, 3);
    ids.push(...rows.map((r) => r.id));
  }
  return ids;
}
const STATMAP = {
  NFL: { passingYards: "passYds", passingTouchdowns: "passTD", rushingAttempts: "carries", rushingYards: "rushYds", receivingYards: "recYds", receptions: "rec" },
  NBA: { points: "pts", assists: "ast", totalRebounds: "reb", "threePointFieldGoalsMade-threePointFieldGoalsAttempted": "threes", minutes: "min" },
  NHL: { points: "pts", assists: "ast", shotsTotal: "sog", goals: "g", timeOnIcePerGame: "toi" },
  MLB: {},
};
async function gamelog(L, pid) {
  const [sp, lg] = SPORT[L];
  const j = await getJSON("https://site.web.api.espn.com/apis/common/v3/sports/" + sp + "/" + lg + "/athletes/" + pid + "/gamelog");
  if (!j) return null;
  if (!j.names) return [];
  const idx = {}; j.names.forEach((n, i) => { if (STATMAP[L][n] && idx[STATMAP[L][n]] == null) idx[STATMAP[L][n]] = i; });
  const rows = [];
  for (const st of j.seasonTypes || []) {
    if (!/regular/i.test(st.displayName || "")) continue;
    for (const c of st.categories || []) for (const e of c.events || []) {
      const ev = j.events?.[e.eventId]; if (!ev) continue;
      const s = {}; for (const [k, i] of Object.entries(idx)) { const v = num(e.stats[i]); s[k] = v == null ? null : Math.round(v * 10) / 10; }
      if (L === "NBA") s.pra = s.pts != null && s.reb != null && s.ast != null ? s.pts + s.reb + s.ast : null;
      rows.push({ _id: e.eventId, d: ptDate(ev.gameDate), opp: ev.opponent?.abbreviation || null, ha: ev.atVs === "@" ? "A" : "H", res: ev.gameResult || null, s });
    }
  }
  const seen = new Set(); const uniq = rows.filter((r) => !seen.has(r._id) && seen.add(r._id)).filter((r) => Object.values(r.s).some((v) => v != null));
  uniq.forEach((r) => { delete r._id; for (const k of Object.keys(r.s)) if (r.s[k] == null) delete r.s[k]; });
  uniq.sort((a, b) => b.d.localeCompare(a.d));
  return uniq.slice(0, 40);
}
const TYPE_KEY = { NFL: { 8: "passYds", 10: "passTD", 11: "carries", 12: "rushYds", 13: "recYds", 14: "rec" }, NBA: { 1: "pts", 2: "ast", 3: "reb", 4: "threes", 90: "pra" }, NHL: { 1: "pts", 2: "ast", 42: "sog" }, MLB: {} };
async function propLines(L, gid, wanted) {
  const [sp, lg] = SPORT[L]; const items = [];
  for (let p = 1; p <= 6; p++) {
    const j = await getJSON("https://sports.core.api.espn.com/v2/sports/" + sp + "/leagues/" + lg + "/events/" + gid + "/competitions/" + gid + "/odds/100/propBets?limit=1000&page=" + p);
    if (!j || !j.items) break;
    items.push(...j.items); if (p >= (j.pageCount || 1)) break;
  }
  const out = {};
  for (const it of items) {
    const pid = String(it.athlete?.$ref || "").match(/athletes\/(\d+)/)?.[1]; if (!pid || !wanted.has(pid)) continue;
    const key = TYPE_KEY[L]?.[Number(it.type?.id)]; if (!key) continue;
    const line = num(it.current?.target?.value ?? it.odds?.american?.total?.value); if (line == null) continue;
    (out[pid] || (out[pid] = {}))[key] = line; // last posted line for that stat
  }
  return out;
}

const OUT = path.join(ROOT, "data/real/finals.js");
let PREV = null;
try { const t = fs.readFileSync(OUT, "utf8"); PREV = JSON.parse(t.slice(t.indexOf("=") + 1).replace(/;\s*$/, "")); } catch (e) { PREV = null; }
const now = Date.now();
const games = {}; const wantLogs = {};
const jobs = [];
for (const L of Object.keys(SPORT)) for (const g of SNAP.leagues[L]?.games || []) {
  if (g.state !== "post") continue;
  if (now - new Date(g.date).getTime() > DAYS * 864e5) continue;
  jobs.push({ L, g });
}
let failed = 0;
await pool(jobs, 4, async ({ L, g }) => {
  const key = L + "|" + g.id;
  const [sp, lg] = SPORT[L];
  const j = await getJSON("https://site.api.espn.com/apis/site/v2/sports/" + sp + "/" + lg + "/summary?event=" + g.id);
  if (!j || !j.boxscore) { failed++; if (PREV?.games?.[key]) games[key] = PREV.games[key]; return; }
  const comp = j.header?.competitions?.[0];
  const sideOf = (sd) => comp?.competitors?.find((c) => c.homeAway === sd);
  const ls = {};
  for (const sd of ["away", "home"]) { const c = sideOf(sd); if (c?.linescores?.length) ls[sd] = c.linescores.map((x) => num(x.displayValue ?? x.value)); }
  const stats = {};
  for (const t of j.boxscore.teams || []) {
    const sd = String(t.team?.id) === String(g.home.id) || t.team?.abbreviation === g.home.abbr ? "home" : "away";
    const m = {}; for (const s of t.statistics || []) if ((TEAM_STATS[L] || []).includes(s.name)) m[s.name] = s.displayValue;
    stats[sd] = m;
  }
  const pc = (j.pickcenter || [])[0];
  const close = pc ? { spreadHome: pc.spread != null ? num(pc.spread) : null, total: pc.overUnder != null ? num(pc.overUnder) : null } : null;
  const players = boxPlayers(L, j, g);
  const propsHere = PROPS.filter((x) => x.L === L && String(x.gid) === String(g.id));
  const wanted = new Set([...topIds(L, players, g), ...propsHere.map((x) => String(x.pid))]);
  const props = wanted.size ? await propLines(L, g.id, wanted) : {};
  games[key] = { L, id: String(g.id), date: g.date, away: g.away.abbr, home: g.home.abbr, line: ls, stats, close, players, props, top: [...wanted] };
  for (const pid of wanted) (wantLogs[L] || (wantLogs[L] = new Set())).add(pid);
});
const logs = {};
for (const [L, set] of Object.entries(wantLogs)) {
  logs[L] = {};
  await pool([...set], 6, async (pid) => {
    const rows = await gamelog(L, pid);
    if (rows && rows.length) logs[L][pid] = rows;
    else if (PREV?.logs?.[L]?.[pid]) logs[L][pid] = PREV.logs[L][pid];
  });
}
const out = { fetchedAt: new Date().toISOString(), games, logs };
fs.writeFileSync(OUT, "// REAL DATA: final-game line scores, team stats, player box lines, posted prop lines and player game logs (ESPN). Generated " + out.fetchedAt + " by automation/tools/fetch-finals.mjs\nwindow.EDGELINE_FINALS = " + JSON.stringify(out) + ";\n");
console.log("finals:", Object.keys(games).length, "games,", Object.values(logs).reduce((s, x) => s + Object.keys(x).length, 0), "player logs, failed summaries:", failed, "bytes", fs.statSync(OUT).size);
