// Player prop record (v25.1). Saves only RECOMMENDED props (4+ stars, real posted price, Good value) before the game,
// re-checks them until the start, and grades them from the real box score. Shares js/props-core.js with the web app.
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addTeamIds, stampEnvelope } from "./team-ids.mjs";
const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/prop-picks.json");
export const PROP_RULE = "Recommended player props only: 4+ stars, a real posted price and Good value at that price. Saved before the game, re-checked until it starts, graded from the real box score. A player who does not play is a void, not a win or loss.";
const MAX_LINE_AGE = 8 * 3600e3; // never save from a line that has not been confirmed recently
export function loadProps() { if (existsSync(FILE)) return JSON.parse(readFileSync(FILE, "utf8")); return { schemaVersion: 1, createdAt: new Date().toISOString(), picks: {} }; }
function save(s) { stampEnvelope(s); for (const r of Object.values(s.picks || {})) addTeamIds(r); writeFileSync(FILE + ".tmp", JSON.stringify(s, null, 1) + "\n"); renameSync(FILE + ".tmp", FILE); }
const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
const label = (r) => (r.side === "over" ? "Over " : "Under ") + r.line + " " + r.stat;

export function snapshotProps(app, inWindow, localDateKey) {
  const store = loadProps(), now = Date.now(), ctxData = app.getPlayerContext();
  let added = 0; const pulled = [];
  for (const L of ["NFL", "NBA", "NHL", "MLB"]) {
    let lg; try { lg = app.D.getLeague(L); } catch { continue; }
    if (!lg || !lg.games) continue;
    const rows = app.PC.build(L, { D: app.D, M: app.M, analyze: app.analyze, skip: (_, g) => new Date(g.date).getTime() <= now });
    const byId = new Map(rows.map((r) => [L + "|" + r.g.id + "|" + r.x.pid + "|" + r.x.key, r]));
    // 1) re-check saved props before the start
    for (const s of Object.values(store.picks)) {
      if (s.L !== L || s.result || s.pulled || new Date(s.date).getTime() <= now) continue;
      const g = lg.games.find((x) => String(x.id) === String(s.gid)); if (!g || g.state !== "pre") continue;
      const inj = app.PC.statusIn(g, s.player, s.pid), r = byId.get(s.id);
      let why = null, byInjury = false;
      if (inj && app.PC.isOut(inj.status)) { why = s.player + " is listed " + inj.status.toLowerCase() + "."; byInjury = true; }
      else if (r && r.p.side !== s.side) why = "Re-check now leans the other side" + (r.x.line !== s.line ? " (line moved from " + s.line + " to " + r.x.line + ")." : ".");
      else if (r && !app.PC.isRecProp(r)) why = (r.x.line !== s.line ? "Line moved from " + s.line + " to " + r.x.line + ". " : "") + "Re-check no longer rates it a recommended pick.";
      if (!why) continue; // no current line = nothing to judge, so the saved pick stands
      Object.assign(s, { pulled: true, pulledAt: new Date().toISOString(), pulledReason: why, ...(byInjury ? { pulledByInjury: true } : {}) });
      pulled.push(s.id + ": " + why);
    }
    // 2) save new recommended props
    for (const [id, r] of byId) {
      if (store.picks[id] || !app.PC.isRecProp(r) || !inWindow(r.g)) continue;
      if (!r.x.lastConfirmed || now - new Date(r.x.lastConfirmed).getTime() > MAX_LINE_AGE) continue;
      const pos = r.log.pos, cell = app.PC.dvp(ctxData, L, r.opp.abbr, pos, r.x.key);
      const rec = { id, L, gid: r.g.id, date: r.g.date, localDate: localDateKey(r.g.date), away: r.a.ta.abbr, home: r.a.th.abbr, pid: r.x.pid, player: r.log.name, pos, team: r.tm.abbr, opp: r.opp.abbr,
        key: r.x.key, stat: r.x.label, side: r.p.side, line: r.x.line, odds: r.p.odds, stars: r.p.stars, prob: r3(r.p.prob), implied: r3(r.p.implied), proj: r3(r.p.proj), status: r.status || null,
        l10: [r.h.l10.hits, r.h.l10.n], season: [r.h.season.hits, r.h.season.n], dvp: cell ? { avg: cell.avg, rank: cell.rank, of: cell.n } : null, // info for later checks, not used in stars
        recommended: true, savedAt: new Date().toISOString(), result: null, units: null };
      rec.label = label(rec); store.picks[id] = rec; added++;
    }
  }
  store.lastSnapshotAt = new Date().toISOString(); save(store);
  console.log("  [props] saved " + added + " new recommended prop(s), pulled " + pulled.length + (pulled.length ? ": " + pulled.join("; ") : ""));
}

const KEYS = {
  NBA: { pts: ["points"], reb: ["rebounds"], ast: ["assists"], threes: ["threePointFieldGoalsMade-threePointFieldGoalsAttempted"], pra: ["points", "rebounds", "assists"] },
  NHL: { pts: ["goals", "assists"], g: ["goals"], ast: ["assists"], sog: ["shotsTotal"] },
  NFL: { passYds: ["passingYards"], passTD: ["passingTouchdowns"], carries: ["rushingAttempts"], rushYds: ["rushingYards"], recYds: ["receivingYards"], rec: ["receptions"] },
};
// The player's real number from an ESPN box score. { v } when he played, { dnp: true } when he did not, null when unknown.
export function valueFromBox(L, box, pid, key) {
  const want = KEYS[L] && KEYS[L][key]; if (!want || !box || !box.players || box.players.length !== 2) return null;
  let seen = false, played = false; const got = {};
  for (const t of box.players) for (const st of t.statistics || []) for (const a of st.athletes || []) {
    if (String(a.athlete && a.athlete.id) !== String(pid)) continue;
    seen = true; if (a.didNotPlay || !a.stats || !a.stats.length) continue;
    played = true;
    (st.keys || []).forEach((k, i) => { if (want.includes(k)) { const n = parseFloat(String(a.stats[i]).split(k.includes("-") ? "-" : "\u0000")[0]); if (!isNaN(n)) got[k] = n; } });
  }
  if (played && want.every((k) => got[k] != null)) return { v: want.reduce((s, k) => s + got[k], 0) };
  if (L === "NFL") return null; // an NFL player can play without a box score line, so never guess
  return !seen || !played ? { dnp: true } : null;
}
export async function gradeProps(app, fetchJSON, base) {
  const store = loadProps(), games = new Map(); let n = 0;
  for (const s of Object.values(store.picks)) if (!s.result && !s.pulled && new Date(s.date).getTime() < Date.now()) { const k = s.L + "|" + s.gid; if (!games.has(k)) games.set(k, []); games.get(k).push(s); }
  for (const [k, list] of games) {
    const [L, gid] = k.split("|"); let j = null; try { j = await fetchJSON(base + "/" + app.N.PATHS[L] + "/summary?event=" + gid); } catch {}
    const st = j && j.header && j.header.competitions && j.header.competitions[0] && j.header.competitions[0].status && j.header.competitions[0].status.type; if (!st) continue;
    const off = /CANCEL|POSTPONE|ABANDON|FORFEIT|NO[_ ]CONTEST/i.test((st.name || "") + " " + (st.description || ""));
    if (!off && !st.completed) continue;
    for (const s of list) {
      const got = off ? { dnp: true } : valueFromBox(L, j.boxscore, s.pid, s.key); if (!got) continue;
      if (got.dnp) Object.assign(s, { result: "V", units: 0, voidReason: off ? st.description || "game not played" : "did not play" });
      else { const v = got.v, res = v === s.line ? "P" : (v > s.line) === (s.side === "over") ? "W" : "L"; Object.assign(s, { actual: v, result: res, units: res === "W" ? Math.round(app.payout(s.odds) * 100) / 100 : res === "L" ? -1 : 0 }); }
      s.gradedAt = new Date().toISOString(); n++;
    }
  }
  store.lastGradeAt = new Date().toISOString(); save(store);
  console.log("  [props] graded " + n + " prop(s) from " + games.size + " started game(s)");
}
function tally(list) {
  const o = { w: 0, l: 0, p: 0, voided: 0, pending: 0, units: 0 };
  for (const r of list) { if (r.result === "W") o.w++; else if (r.result === "L") o.l++; else if (r.result === "P") o.p++; else if (r.result === "V") o.voided++; else o.pending++; o.units += r.units || 0; }
  o.graded = o.w + o.l + o.p; o.units = Math.round(o.units * 100) / 100; o.winPct = o.w + o.l ? Math.round((o.w / (o.w + o.l)) * 1000) / 10 : null; return o;
}
export function propExport() {
  const all = Object.values(loadProps().picks).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), live = all.filter((r) => !r.pulled);
  const by = (f) => { const m = {}; for (const r of live) (m[f(r)] ||= []).push(r); return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, tally(v)])); };
  return { rule: PROP_RULE, overall: tally(live), byLeague: by((r) => r.L), byStat: by((r) => r.stat), picks: live, pulled: all.filter((r) => r.pulled) };
}
