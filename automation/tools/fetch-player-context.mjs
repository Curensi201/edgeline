// Builds data/real/player-context.js (v25.1): facts about players' roles and matchups. Info only, never feeds stars.
//   dvp   : what each defense allows per game to each position (NFL, NBA, NHL), with a rank (1 = allows the fewest)
//   roles : NFL snap % and target share per game, keyed by ESPN player id
// Sources (free, no key): ESPN box scores (NBA, NHL) and nflverse weekly player stats, snap counts and player ids (NFL).
// Box scores already read are kept in automation/data/dvp-games.json, so each run reads only newly finished games.
// Run through: node automation/keep-good.mjs player-context   (also run by the player-props step when older than 18 hours)
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, kind = "json", tries = 3) { for (let i = 0; i < tries; i++) { try { const r = await fetch(url, { headers: UA }); if (r.ok) return await r[kind](); if (r.status === 404) return null; } catch {} await sleep(700 * (i + 1)); } return null; }
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k]); } })); }
const w = {}; new Function("window", fs.readFileSync(path.join(ROOT, "data/real/espn-snapshot.js"), "utf8")).call(w, w);
const SNAP = w.ESPN_SNAPSHOT || globalThis.ESPN_SNAPSHOT;
const CACHE = path.join(ROOT, "automation/data/dvp-games.json");
let cache = {}; try { cache = JSON.parse(fs.readFileSync(CACHE, "utf8")); } catch {}
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const PT = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

// sums: {def: {pos: {key: total}}}, gp: {def: games}
function rankAll(sums, gp, minGames = 4) {
  const teams = Object.keys(gp).filter((t) => gp[t] >= minGames), out = {};
  const cells = {};
  for (const t of teams) for (const [pos, ks] of Object.entries(sums[t] || {})) for (const [k, v] of Object.entries(ks)) (cells[pos + "|" + k] ||= []).push([t, v / gp[t]]);
  for (const [ck, arr] of Object.entries(cells)) {
    const [pos, k] = ck.split("|"); arr.sort((a, b) => a[1] - b[1]);
    arr.forEach(([t, v], i) => { const rank = arr.filter((x) => x[1] < v - 1e-9).length + 1; ((out[t] ||= {})[pos] ||= {})[k] = [v < 3 ? r2(v) : r1(v), rank]; });
  }
  return { n: teams.length, gp, teams: out };
}
const LG = {
  NBA: { path: "basketball/nba", start: (y) => (y - 1) + "-10-15", stat: { points: "pts", rebounds: "reb", assists: "ast", "threePointFieldGoalsMade-threePointFieldGoalsAttempted": "threes" }, pos: (p) => ({ PG: "G", SG: "G", G: "G", SF: "F", PF: "F", F: "F", C: "C" }[p] || null) },
  NHL: { path: "hockey/nhl", start: (y) => (y - 1) + "-09-25", stat: { goals: "g", assists: "ast", shotsTotal: "sog" }, pos: null },
};
async function boxLeague(L) {
  const cfg = LG[L], year = +SNAP.leagues[L].seasonYear || new Date().getFullYear();
  let c = cache[L]; if (!c || c.season !== year) c = cache[L] = { season: year, through: null, games: {} };
  const from = c.through ? new Date(new Date(c.through + "T20:00:00Z").getTime() - 2 * 864e5) : new Date(cfg.start(year) + "T20:00:00Z");
  const days = []; for (let t = from.getTime(); PT(new Date(t)) <= PT(new Date()); t += 864e5) days.push(PT(new Date(t)));
  const ids = new Map(); let dayFail = null;
  await pool(days, 6, async (d) => {
    const j = await get("https://site.api.espn.com/apis/site/v2/sports/" + cfg.path + "/scoreboard?limit=100&dates=" + d.replace(/-/g, ""));
    if (!j) { if (!dayFail || d < dayFail) dayFail = d; return; }
    for (const e of j.events || []) if (e.season?.type === 2 && e.status?.type?.completed && !c.games[e.id]) ids.set(e.id, d);
  });
  let miss = 0;
  await pool([...ids.keys()], 8, async (id) => {
    const j = await get("https://site.api.espn.com/apis/site/v2/sports/" + cfg.path + "/summary?event=" + id);
    const ps = j?.boxscore?.players; if (!ps || ps.length !== 2) { miss++; if (!dayFail || ids.get(id) < dayFail) dayFail = ids.get(id); return; }
    const row = {};
    for (const t of ps) {
      const o = (row[t.team.abbreviation] = {});
      for (const st of t.statistics || []) {
        const keys = st.keys || []; const grp = L === "NHL" ? (st.name === "forwards" ? "F" : st.name === "defenses" ? "D" : null) : "x"; if (!grp) continue;
        for (const a of st.athletes || []) {
          if (a.didNotPlay || !a.stats?.length) continue;
          const pos = L === "NHL" ? grp : cfg.pos(a.athlete?.position?.abbreviation); if (!pos) continue;
          const q = (o[pos] ||= {});
          keys.forEach((k, i) => { const key = cfg.stat[k]; if (!key) return; const v = parseFloat(String(a.stats[i]).split("-")[0]); if (!isNaN(v)) q[key] = (q[key] || 0) + v; });
        }
      }
      for (const q of Object.values(o)) if (L === "NHL") q.pts = (q.g || 0) + (q.ast || 0);
    }
    if (Object.values(row).every((o) => Object.keys(o).length)) c.games[id] = row; else miss++;
  });
  c.through = dayFail || PT(new Date());
  const real = new Set(Object.values(SNAP.leagues[L].teams).map((t) => t.abbr)), sums = {}, gp = {};
  for (const row of Object.values(c.games)) {
    const [a, b] = Object.keys(row); if (!real.has(a) || !real.has(b)) continue; // skip exhibition teams
    for (const [def, off] of [[a, b], [b, a]]) { gp[def] = (gp[def] || 0) + 1; for (const [pos, ks] of Object.entries(row[off])) for (const [k, v] of Object.entries(ks)) { const s = ((sums[def] ||= {})[pos] ||= {}); s[k] = (s[k] || 0) + v; } }
  }
  console.log(L, "days", days.length, "new games", ids.size, "missed", miss, "saved games", Object.keys(c.games).length, "teams", Object.keys(gp).length);
  return rankAll(sums, gp);
}
function csv(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; } else if (c !== "\r") cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const h = rows.shift(); return rows.filter((r) => r.length === h.length).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
async function nfl() {
  const y = +SNAP.leagues.NFL.seasonYear, base = "https://github.com/nflverse/nflverse-data/releases/download/", ab = (x) => ({ LA: "LAR", WAS: "WSH" }[x] || x);
  const [st, sn, pl] = await Promise.all([get(base + "stats_player/stats_player_week_" + y + ".csv", "text"), get(base + "snap_counts/snap_counts_" + y + ".csv", "text"), get(base + "players/players.csv", "text")]);
  if (!st || !sn || !pl) throw new Error("nflverse files not readable");
  const byG = {}, byP = {}; for (const p of csv(pl)) if (p.espn_id && p.espn_id !== "NA") { const e = String(parseInt(p.espn_id, 10)); if (p.gsis_id) byG[p.gsis_id] = e; if (p.pfr_id) byP[p.pfr_id] = e; }
  const S = { passing_yards: "passYds", passing_tds: "passTD", carries: "carries", rushing_yards: "rushYds", receiving_yards: "recYds", receptions: "rec" };
  const sums = {}, games = {}, roles = {};
  const home = (gid) => ab(String(gid).split("_")[3]);
  for (const r of csv(st)) {
    if (r.season_type !== "REG") continue;
    const def = ab(r.opponent_team), pos = { QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE" }[r.position]; (games[def] ||= new Set()).add(r.week);
    if (!pos) continue;
    const q = ((sums[def] ||= {})[pos] ||= {}); for (const [k, v] of Object.entries(S)) q[v] = (q[v] || 0) + (parseFloat(r[k]) || 0);
    const id = byG[r.player_id]; if (id && r.target_share && r.target_share !== "NA") { const t = +r.target_share; if (t > 0) ((roles[id] ||= {})[+r.week] ||= {}).ts = Math.round(t * 100); }
  }
  for (const r of csv(sn)) {
    if (r.game_type !== "REG" || !/^(QB|RB|FB|HB|WR|TE)$/.test(r.position)) continue;
    const id = byP[r.pfr_player_id], p = Math.round(+r.offense_pct * 100); if (id && p > 0) ((roles[id] ||= {})[+r.week] ||= {}).sn = p;
  }
  const out = {}; // id -> newest first [[week, snap %, target share %]]
  for (const [id, o] of Object.entries(roles)) out[id] = Object.entries(o).sort((a, b) => b[0] - a[0]).map(([wk, v]) => [+wk, v.sn ?? null, v.ts ?? null]);
  const gp = {}; for (const [t, s] of Object.entries(games)) gp[t] = s.size;
  console.log("NFL defenses", Object.keys(gp).length, "players with roles", Object.keys(out).length, "latest week", Math.max(...Object.values(out).map((x) => x[0][0])));
  return { dvp: rankAll(sums, gp), roles: out };
}
let old = {}; try { const o = {}; new Function("window", fs.readFileSync(path.join(ROOT, "data/real/player-context.js"), "utf8"))(o); old = o.PLAYER_CONTEXT || {}; } catch {}
const out = { fetchedAt: new Date().toISOString(), dvp: {}, roles: {} };
try { const n = await nfl(); out.dvp.NFL = n.dvp; out.roles.NFL = n.roles; } catch (e) { console.log("NFL context failed:", e.message); if (old.dvp?.NFL) { out.dvp.NFL = old.dvp.NFL; out.roles.NFL = old.roles?.NFL; } }
for (const L of ["NBA", "NHL"]) { try { out.dvp[L] = await boxLeague(L); } catch (e) { console.log(L, "context failed:", e.message); if (old.dvp?.[L]) out.dvp[L] = old.dvp[L]; } }
fs.mkdirSync(path.dirname(CACHE), { recursive: true }); fs.writeFileSync(CACHE, JSON.stringify(cache));
const file = path.join(ROOT, "data/real/player-context.js");
fs.writeFileSync(file, "// REAL DATA: defense vs position and player roles. Generated " + out.fetchedAt + " by automation/tools/fetch-player-context.mjs\nwindow.PLAYER_CONTEXT = " + JSON.stringify(out) + ";\n");
console.log("wrote", file, fs.statSync(file).size, "bytes; cache", fs.statSync(CACHE).size);
