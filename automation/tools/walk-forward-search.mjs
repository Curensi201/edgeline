#!/usr/bin/env node
// ============================================================================
// EDGELINE WALK-FORWARD HARNESS & SMALL-COMBO SEARCH (Spreads & Moneylines)
// Strictly point-in-time, zero look-ahead, rolling chronological blocks.
// ============================================================================
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const APP_DIR = "/workspace/edgeline-home";
const CACHE = path.join(APP_DIR, "automation/trends/cache");

function loadModel(file) {
  const ctx = vm.createContext({ Math, Object, Array, Number, String, Boolean, Set, Map, RegExp, parseInt, parseFloat, isNaN, isFinite, console });
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInContext(readFileSync(file, "utf8"), ctx);
  return ctx.Model;
}
const M = loadModel(path.join(APP_DIR, "js/model.js"));

const implied = (o) => { if (o == null || isNaN(o)) return null; const x = Number(o); return x < 0 ? (-x) / (-x + 100) : 100 / (x + 100); };
const payout = (o) => { const x = o == null ? -110 : o; return x < 0 ? 100 / -x : x / 100; };
const daysBetween = (d1, d2) => Math.max(0, Math.round((Date.parse(d2 + "T12:00:00Z") - Date.parse(d1 + "T12:00:00Z")) / 864e5));

function gradePick(market, side, line, odds, hs, as) {
  if (hs == null || as == null) return null;
  let res;
  if (market === "spread") {
    const sh = side === "home" ? line : -line;
    const val = side === "home" ? ((hs - as) + sh) : -((hs - as) + sh);
    res = val > 0 ? "W" : val < 0 ? "L" : "P";
  } else if (market === "moneyline") {
    res = hs === as ? "P" : ((side === "home" && hs > as) || (side === "away" && as > hs)) ? "W" : "L";
  } else return null;
  return { result: res, units: res === "W" ? payout(odds) : res === "L" ? -1 : 0 };
}

function agg(list) {
  let w = 0, l = 0, p = 0, u = 0;
  for (const x of list) {
    if (x.result === "W") w++; else if (x.result === "L") l++; else if (x.result === "P") p++;
    u += (x.units || 0);
  }
  const d = w + l;
  return { n: list.length, d, w, l, p, pct: d ? +(w / d * 100).toFixed(1) : 0, u: +u.toFixed(2) };
}
const fmt = (a) => a.w + "-" + a.l + (a.p ? "-" + a.p : "") + " (" + a.pct.toFixed(1) + "%, " + (a.u >= 0 ? "+" : "") + a.u.toFixed(2) + "u, n=" + a.n + ")";

function calcClv(r) {
  if (!r.close) return null;
  const openLine = r.first?.line ?? r.line;
  const openOdds = r.first?.odds ?? r.odds;
  const closeLine = r.close.line;
  const closeOdds = r.close.odds;
  let pts = null;
  if (r.market === "spread" && openLine != null && closeLine != null) pts = +(openLine - closeLine).toFixed(2);
  else if (r.market === "total" && openLine != null && closeLine != null) pts = r.side === "over" ? +(closeLine - openLine).toFixed(2) : +(openLine - closeLine).toFixed(2);
  let probDelta = null;
  const impOpen = implied(openOdds), impClose = implied(closeOdds);
  if (r.market === "moneyline" && impOpen != null && impClose != null) probDelta = +((impClose - impOpen) * 100).toFixed(2);
  else if (pts != null) {
    const ptWeight = r.L === "NHL" ? 8.0 : r.L === "NFL" ? 2.8 : 2.3;
    const pricePart = (impOpen != null && impClose != null) ? (impClose - impOpen) * 100 : 0;
    probDelta = +(pts * ptWeight + pricePart).toFixed(2);
  } else if (impOpen != null && impClose != null) probDelta = +((impClose - impOpen) * 100).toFixed(2);
  const beat = pts != null ? (pts > 0 || (pts === 0 && (probDelta ?? 0) > 0.05)) : ((probDelta ?? 0) > 0.05);
  const same = pts != null ? (pts === 0 && Math.abs(probDelta ?? 0) <= 0.05) : (Math.abs(probDelta ?? 0) <= 0.05);
  return { pts, probDelta, beat, same };
}

const nba27 = JSON.parse(readFileSync(path.join(CACHE, "nba-2027.json"), "utf8")).games || [];
const nhl27 = JSON.parse(readFileSync(path.join(CACHE, "nhl-2027.json"), "utf8")).games || [];
const nbaBox = JSON.parse(readFileSync(path.join(CACHE, "nba-box-2027.json"), "utf8")).games || {};
const nhlGoalies = JSON.parse(readFileSync(path.join(CACHE, "nhl-goalies-2027.json"), "utf8")).games || {};
const picksStore = JSON.parse(readFileSync(path.join(APP_DIR, "automation/tracker/data/picks.json"), "utf8"));
const savedGraded = Object.values(picksStore.picks || {}).filter((p) => p.result && !p.pulled);

const nflGames = [];
{
  const lines = readFileSync(path.join(CACHE, "nflverse-games.csv"), "utf8").trim().split(/\r?\n/);
  const hdr = lines[0].split(","), idx = (k) => hdr.indexOf(k);
  const norm = (ab) => ab === "LA" ? "LAR" : ab === "WAS" ? "WSH" : ab;
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(",");
    const season = +c[idx("season")];
    if (season < 2023) continue;
    const hs = c[idx("home_score")] === "" || c[idx("home_score")] === "NA" ? null : +c[idx("home_score")];
    const as = c[idx("away_score")] === "" || c[idx("away_score")] === "NA" ? null : +c[idx("away_score")];
    if (hs == null || as == null || isNaN(hs) || isNaN(as)) continue;
    const sl = c[idx("spread_line")] === "" || c[idx("spread_line")] === "NA" ? null : +c[idx("spread_line")];
    const tl = c[idx("total_line")] === "" || c[idx("total_line")] === "NA" ? null : +c[idx("total_line")];
    const hml = c[idx("home_moneyline")] === "" || c[idx("home_moneyline")] === "NA" ? null : +c[idx("home_moneyline")];
    const aml = c[idx("away_moneyline")] === "" || c[idx("away_moneyline")] === "NA" ? null : +c[idx("away_moneyline")];
    nflGames.push({
      id: c[idx("game_id")], season, date: c[idx("gameday")],
      home: norm(c[idx("home_team")]), away: norm(c[idx("away_team")]), hs, as,
      odds: { spreadHome: sl == null ? null : -sl, spreadOddsHome: -110, spreadOddsAway: -110, mlHome: hml, mlAway: aml, total: tl, overOdds: -110, underOdds: -110 },
    });
  }
}

const nbaBoxList = Object.values(nbaBox).sort((a, b) => a.d.localeCompare(b.d));
function getNbaPaceAt(home, away, cutoff) {
  const acc = {}; let lgP = 0, lgO = 0, lgN = 0;
  for (const g of nbaBoxList) {
    if (g.d >= cutoff) break;
    if (g.pace == null || g.hOrtg == null || g.aOrtg == null) continue;
    const h = (acc[g.h] ||= { n: 0, p: 0, o: 0, d: 0 }); h.n++; h.p += g.pace; h.o += g.hOrtg; h.d += g.aOrtg;
    const a = (acc[g.a] ||= { n: 0, p: 0, o: 0, d: 0 }); a.n++; a.p += g.pace; a.o += g.aOrtg; a.d += g.hOrtg;
    lgP += g.pace * 2; lgO += g.hOrtg + g.aOrtg; lgN += 2;
  }
  const th = acc[home], ta = acc[away];
  if (!th || !ta || th.n < 3 || ta.n < 3 || !lgN) return null;
  return { lgPace: lgP / lgN, lgOrtg: lgO / lgN, home: { pace: th.p / th.n, ortg: th.o / th.n, drtg: th.d / th.n, net: (th.o - th.d) / th.n }, away: { pace: ta.p / ta.n, ortg: ta.o / ta.n, drtg: ta.d / ta.n, net: (ta.o - ta.d) / ta.n } };
}

const nhlGoalieList = Object.values(nhlGoalies).sort((a, b) => a.d.localeCompare(b.d));
function getNhlGoaliesAt(gid, cutoff) {
  const gm = nhlGoalies[String(gid)];
  if (!gm || !gm.hg || !gm.ag) return null;
  const hk = gm.hg.id || gm.hg.name.toLowerCase(), ak = gm.ag.id || gm.ag.name.toLowerCase();
  const st = { [hk]: { sv: 0, sa: 0, starts: 0 }, [ak]: { sv: 0, sa: 0, starts: 0 } };
  for (const x of nhlGoalieList) {
    if (x.d >= cutoff) break;
    for (const gl of [x.hg, x.ag]) {
      if (!gl) continue; const k = gl.id || gl.name.toLowerCase();
      if (st[k]) { st[k].sv += gl.sv; st[k].sa += gl.sa; st[k].starts++; }
    }
  }
  const hS = st[hk], aS = st[ak];
  return { homeSv: hS.starts >= 2 && hS.sa >= 40 ? hS.sv / hS.sa : null, awaySv: aS.starts >= 2 && aS.sa >= 40 ? aS.sv / aS.sa : null };
}

function buildTeamStatsAt(games, cutoff, seasonFilter = null) {
  const byTeam = {};
  for (const g of games) {
    if (g.date >= cutoff || g.hs == null || g.as == null) continue;
    if (seasonFilter != null && g.season !== seasonFilter) continue;
    (byTeam[g.home] ||= []).push({ date: g.date, isHome: true, opp: g.away, pf: g.hs, pa: g.as, spread: g.odds?.spreadHome ?? null });
    (byTeam[g.away] ||= []).push({ date: g.date, isHome: false, opp: g.home, pf: g.as, pa: g.hs, spread: g.odds?.spreadHome != null ? -g.odds.spreadHome : null });
  }
  const seasonDiff = {};
  for (const [ab, gs] of Object.entries(byTeam)) {
    gs.sort((a, b) => a.date.localeCompare(b.date));
    seasonDiff[ab] = gs.reduce((s, x) => s + (x.pf - x.pa), 0) / gs.length;
  }
  const out = {};
  for (const [ab, gs] of Object.entries(byTeam)) {
    const n = gs.length; let w = 0, l = 0, hw = 0, hl = 0, rw = 0, rl = 0, atsW = 0, atsL = 0;
    const pf = gs.reduce((s, x) => s + x.pf, 0), pa = gs.reduce((s, x) => s + x.pa, 0);
    for (const g of gs) {
      if (g.pf > g.pa) { w++; if (g.isHome) hw++; else rw++; } else if (g.pf < g.pa) { l++; if (g.isHome) hl++; else rl++; }
      if (g.spread != null) { const c = (g.pf - g.pa) + g.spread; if (c > 0) atsW++; else if (c < 0) atsL++; }
    }
    const l10 = gs.slice(-10);
    const l10W = l10.filter((x) => x.pf > x.pa).length, l10L = l10.filter((x) => x.pf < x.pa).length;
    const l10Margin = l10.reduce((s, x) => s + (x.pf - x.pa), 0) / l10.length;
    const oppDiffs = l10.map((x) => seasonDiff[x.opp]).filter((v) => v != null);
    const l10Sos = oppDiffs.length >= 3 ? l10Margin + (oppDiffs.reduce((a, b) => a + b, 0) / oppDiffs.length) : l10Margin;
    out[ab] = { abbr: ab, gp: n, lastDate: gs[n - 1].date, pfpg: pf / n, papg: pa / n, diffpg: (pf - pa) / n, winPct: (w + l) ? w / (w + l) : null, homePct: (hw + hl) ? hw / (hw + hl) : null, roadPct: (rw + rl) ? rw / (rw + rl) : null, l10Pct: (l10W + l10L) ? l10W / (l10W + l10L) : null, l10Sos, atsPct: (atsW + atsL) >= 4 ? atsW / (atsW + atsL) : null };
  }
  return out;
}

function buildDataset(L, gamesArr, minGp) {
  const sorted = gamesArr.slice().sort((a, b) => a.date.localeCompare(b.date));
  const rows = [];
  for (const g of sorted) {
    if (!g.odds || g.hs == null || g.as == null) continue;
    const st = buildTeamStatsAt(sorted, g.date, g.season ?? null);
    const th = st[g.home], ta = st[g.away];
    if (!th || !ta || th.gp < minGp || ta.gp < minGp) continue;
    const rest = { home: daysBetween(th.lastDate, g.date), away: daysBetween(ta.lastDate, g.date) };
    const inp = { league: L, home: th, away: ta, market: g.odds, rest, h2h: null, weather: null, src: { atsTrend: "real", situational: "real" }, sample: { atsHomePct: th.atsPct, atsAwayPct: ta.atsPct } };
    const pr = M.predict(inp);
    if (!pr) continue;
    const picks = M.capStarsByValue(M.scorePicks(inp, pr));
    const nbaP = L === "NBA" ? getNbaPaceAt(g.home, g.away, g.date) : null;
    const nhlG = L === "NHL" ? getNhlGoaliesAt(g.id, g.date) : null;
    for (const p of picks) {
      if (p.market !== "spread" && p.market !== "moneyline") continue;
      const gr = gradePick(p.market, p.side, p.line, p.odds, g.hs, g.as);
      if (!gr) continue;
      const isHome = p.side === "home", sgn = isHome ? 1 : -1;
      const ourRest = isHome ? rest.home : rest.away, oppRest = isHome ? rest.away : rest.home;
      const projEdge = p.market === "spread" ? (isHome ? (pr.margin + p.line) : (-pr.margin + p.line)) : (pr.margin * sgn);
      const netDiff = nbaP ? ((nbaP.home.net - nbaP.away.net) * sgn) : null;
      const svDiff = (nhlG && nhlG.homeSv != null && nhlG.awaySv != null) ? ((nhlG.homeSv - nhlG.awaySv) * sgn) : null;
      const sosDiff = (th.l10Sos - ta.l10Sos) * sgn;
      const venueDiff = (th.homePct != null && ta.roadPct != null) ? ((th.homePct - ta.roadPct) * sgn) : null;
      rows.push({
        L, id: g.id, date: g.date, market: p.market, side: p.side, line: p.line, odds: p.odds ?? -110,
        stars: p.stars, rec: p.stars >= 4 && !p.noEdge, noEdge: !!p.noEdge, ev: p.ev ?? 0,
        valEdge: (p.prob != null && p.implied != null) ? (p.prob - p.implied) : 0,
        projEdge, isHome, isDog: (p.odds ?? -110) > 0, isPlusSpread: p.market === "spread" && p.line > 0, isFavSpread: p.market === "spread" && p.line < 0,
        ourRest, oppRest, restAdv: ourRest - oppRest, oppB2B: oppRest <= 1, netDiff, svDiff, sosDiff, venueDiff, ...gr,
      });
    }
  }
  return rows;
}

function evalWalkForward(rows, fn) {
  const n = rows.length, q1 = Math.floor(n * 0.25), q2 = Math.floor(n * 0.50), q3 = Math.floor(n * 0.75);
  const blocks = [rows.slice(0, q1), rows.slice(q1, q2), rows.slice(q2, q3), rows.slice(q3)];
  const bAgg = blocks.map((b) => agg(b.filter(fn)));
  const oos = agg(rows.slice(q1).filter(fn));
  const full = agg(rows.filter(fn));
  return { full, oos, blocks: bAgg };
}

function searchLeague(L, rows) {
  const candidates = [];
  const add = (id, desc, market, fn) => candidates.push({ id, L, market, desc, fn });
  if (L === "NBA") {
    const mlBase = [["rec", "Live 4*+ Rec", (r) => r.market === "moneyline" && r.rec], ["s3ev3", "3*+ & ValEdge>=3%", (r) => r.market === "moneyline" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.03], ["s3ev5", "3*+ & ValEdge>=5%", (r) => r.market === "moneyline" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.05]];
    const spBase = [["rec", "Live 4*+ Rec", (r) => r.market === "spread" && r.rec], ["s3ev3", "3*+ & ValEdge>=3%", (r) => r.market === "spread" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.03], ["s3ev5", "3*+ & ValEdge>=5%", (r) => r.market === "spread" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.05]];
    const nbaMods = [
      ["none", "", () => true],
      ["net2", "NetRtg>=+2", (r) => r.netDiff != null && r.netDiff >= 2],
      ["net4", "NetRtg>=+4", (r) => r.netDiff != null && r.netDiff >= 4],
      ["sos2", "L10 SOS>=+2", (r) => r.sosDiff >= 2],
      ["ven10", "VenueSplit>=+10%", (r) => r.venueDiff != null && r.venueDiff >= 0.10],
      ["rest", "RestAdv>=1 or OppB2B", (r) => r.restAdv >= 1 || r.oppB2B],
      ["home", "Home side", (r) => r.isHome],
      ["dog", "Underdog / Plus-pts", (r) => r.isDog || r.isPlusSpread],
      ["modPrice", "Price -180..+200", (r) => r.odds >= -180 && r.odds <= 200],
      ["proj25", "ProjEdge>=2.5", (r) => r.projEdge >= 2.5],
      ["net2_sos2", "NetRtg>=+2 & L10 SOS>=+2", (r) => r.netDiff != null && r.netDiff >= 2 && r.sosDiff >= 2],
      ["net2_ven10", "NetRtg>=+2 & VenueSplit>=+10%", (r) => r.netDiff != null && r.netDiff >= 2 && r.venueDiff != null && r.venueDiff >= 0.10],
      ["net2_modP", "NetRtg>=+2 & Price -180..+200", (r) => r.netDiff != null && r.netDiff >= 2 && r.odds >= -180 && r.odds <= 200],
      ["net2_home", "NetRtg>=+2 & Home", (r) => r.netDiff != null && r.netDiff >= 2 && r.isHome],
      ["sos2_ven10", "L10 SOS>=+2 & VenueSplit>=+10%", (r) => r.sosDiff >= 2 && r.venueDiff != null && r.venueDiff >= 0.10],
    ];
    for (const [bk, bd, bf] of mlBase) for (const [mk, md, mf] of nbaMods) add("nba_ml_" + bk + "_" + mk, "NBA ML: " + bd + (md ? " + " + md : ""), "moneyline", (r) => bf(r) && mf(r));
    for (const [bk, bd, bf] of spBase) for (const [mk, md, mf] of nbaMods) add("nba_sp_" + bk + "_" + mk, "NBA Spread: " + bd + (md ? " + " + md : ""), "spread", (r) => bf(r) && mf(r));
  }
  if (L === "NHL") {
    const spBase = [["rec", "Live 4*+ Rec", (r) => r.market === "spread" && r.rec], ["s3ev3", "3*+ & ValEdge>=3%", (r) => r.market === "spread" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.03], ["s3ev5", "3*+ & ValEdge>=5%", (r) => r.market === "spread" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.05]];
    const mlBase = [["rec", "Live 4*+ Rec", (r) => r.market === "moneyline" && r.rec], ["s3ev3", "3*+ & ValEdge>=3%", (r) => r.market === "moneyline" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.03], ["s3ev5", "3*+ & ValEdge>=5%", (r) => r.market === "moneyline" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.05]];
    const nhlMods = [
      ["none", "", () => true],
      ["plus15", "Puckline +1.5", (r) => r.isPlusSpread],
      ["minus15", "Puckline -1.5", (r) => r.isFavSpread],
      ["rest", "RestAdv>=1 or OppB2B", (r) => r.restAdv >= 1 || r.oppB2B],
      ["oppB2B", "Opponent B2B", (r) => r.oppB2B],
      ["sv010", "Starter SV%>=+0.010", (r) => r.svDiff != null && r.svDiff >= 0.010],
      ["sv005", "Starter SV%>=+0.005", (r) => r.svDiff != null && r.svDiff >= 0.005],
      ["sos03", "L10 SOS>=+0.3", (r) => r.sosDiff >= 0.3],
      ["home", "Home side", (r) => r.isHome],
      ["away", "Road side", (r) => !r.isHome],
      ["plus15_rest", "+1.5 & Rest/OppB2B", (r) => r.isPlusSpread && (r.restAdv >= 1 || r.oppB2B)],
      ["plus15_sv", "+1.5 & SV%>=+0.005", (r) => r.isPlusSpread && r.svDiff != null && r.svDiff >= 0.005],
      ["rest_sv", "Rest/OppB2B & SV%>=+0.005", (r) => (r.restAdv >= 1 || r.oppB2B) && r.svDiff != null && r.svDiff >= 0.005],
      ["rest_sos", "Rest/OppB2B & L10 SOS>=+0.3", (r) => (r.restAdv >= 1 || r.oppB2B) && r.sosDiff >= 0.3],
    ];
    for (const [bk, bd, bf] of spBase) for (const [mk, md, mf] of nhlMods) add("nhl_sp_" + bk + "_" + mk, "NHL Puckline: " + bd + (md ? " + " + md : ""), "spread", (r) => bf(r) && mf(r));
    for (const [bk, bd, bf] of mlBase) for (const [mk, md, mf] of nhlMods.filter((x) => !x[0].startsWith("plus15") && !x[0].startsWith("minus15"))) add("nhl_ml_" + bk + "_" + mk, "NHL ML: " + bd + (md ? " + " + md : ""), "moneyline", (r) => bf(r) && mf(r));
  }
  if (L === "NFL") {
    const spBase = [["rec", "Live 4*+ Rec", (r) => r.market === "spread" && r.rec], ["s3ev3", "3*+ & ValEdge>=3%", (r) => r.market === "spread" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.03]];
    const mlBase = [["rec", "Live 4*+ Rec", (r) => r.market === "moneyline" && r.rec], ["s3ev3", "3*+ & ValEdge>=3%", (r) => r.market === "moneyline" && r.stars >= 3 && !r.noEdge && r.valEdge >= 0.03]];
    const nflMods = [
      ["none", "", () => true],
      ["sos2", "L10 SOS>=+2", (r) => r.sosDiff >= 2],
      ["ven10", "VenueSplit>=+10%", (r) => r.venueDiff != null && r.venueDiff >= 0.10],
      ["rest", "RestAdv>=2", (r) => r.restAdv >= 2],
      ["dog", "Underdog / Plus-pts", (r) => r.isDog || r.isPlusSpread],
      ["home", "Home side", (r) => r.isHome],
      ["proj2", "ProjEdge>=2.0", (r) => r.projEdge >= 2.0],
      ["sos2_proj2", "L10 SOS>=+2 & ProjEdge>=2.0", (r) => r.sosDiff >= 2 && r.projEdge >= 2.0],
    ];
    for (const [bk, bd, bf] of spBase) for (const [mk, md, mf] of nflMods) add("nfl_sp_" + bk + "_" + mk, "NFL Spread: " + bd + (md ? " + " + md : ""), "spread", (r) => bf(r) && mf(r));
    for (const [bk, bd, bf] of mlBase) for (const [mk, md, mf] of nflMods) add("nfl_ml_" + bk + "_" + mk, "NFL ML: " + bd + (md ? " + " + md : ""), "moneyline", (r) => bf(r) && mf(r));
  }

  const results = candidates.map((c) => ({ ...c, wf: evalWalkForward(rows, c.fn) }));
  const n = rows.length, cuts = [0, Math.floor(n * 0.25), Math.floor(n * 0.50), Math.floor(n * 0.75), n];
  const metaPicks = [], metaChoices = [];
  for (let k = 1; k <= 3; k++) {
    const train = rows.slice(0, cuts[k]), test = rows.slice(cuts[k], cuts[k + 1]);
    let best = null;
    for (const c of candidates) {
      const tr = agg(train.filter(c.fn));
      if (tr.d < 6) continue;
      if (!best || tr.u > best.tr.u || (tr.u === best.tr.u && tr.pct > best.tr.pct)) best = { c, tr };
    }
    if (best) {
      const te = test.filter(best.c.fn);
      metaPicks.push(...te);
      metaChoices.push("B" + k + ": " + best.c.id + " (train " + fmt(best.tr) + " -> test " + fmt(agg(te)) + ")");
    }
  }
  return { tried: candidates.length, results, metaOos: agg(metaPicks), metaChoices };
}

const nbaRows = buildDataset("NBA", nba27, 5);
const nhlRows = buildDataset("NHL", nhl27, 5);
const nflRows = buildDataset("NFL", nflGames, 3);
console.log("Dataset rows (spread+ML): NBA=" + nbaRows.length + ", NHL=" + nhlRows.length + ", NFL=" + nflRows.length);

let totalTried = 0;
for (const [L, rows] of [["NBA", nbaRows], ["NHL", nhlRows], ["NFL", nflRows]]) {
  const res = searchLeague(L, rows);
  totalTried += res.tried;
  console.log("\n========================================================================");
  console.log(L + " WALK-FORWARD SEARCH (" + res.tried + " combos tried)");
  console.log("========================================================================");
  console.log("Strict rolling meta-selection OOS:", fmt(res.metaOos));
  for (const mc of res.metaChoices) console.log("  " + mc);
  const qualifying = res.results.filter((x) => x.wf.oos.d >= 10).sort((a, b) => (b.wf.oos.pct - a.wf.oos.pct) || (b.wf.oos.u - a.wf.oos.u));
  console.log("Top combos with >=10 OOS picks (out of " + qualifying.length + " qualifying):");
  for (const x of qualifying.slice(0, 8)) {
    const bStr = x.wf.blocks.slice(1).map((b, i) => "B" + (i + 1) + ":" + b.w + "-" + b.l).join(" ");
    const pass = x.wf.oos.pct >= 60 && x.wf.oos.u > 0 ? " [PASS>=60%]" : "";
    console.log("  " + x.id.padEnd(26) + " | OOS " + fmt(x.wf.oos).padEnd(32) + " | Full " + fmt(x.wf.full).padEnd(32) + " | " + bStr + pass);
  }
}
console.log("\nTOTAL COMBOS TRIED ACROSS ALL LEAGUES: " + totalTried);

console.log("\n========================================================================");
console.log("LIVE MODEL CLV SUMMARY (picks.json, n=" + savedGraded.length + " graded picks)");
console.log("========================================================================");
function summarizeClv(label, list) {
  const withC = list.map((r) => ({ r, c: calcClv(r) })).filter((x) => x.c);
  if (!withC.length) return;
  const beat = withC.filter((x) => x.c.beat).length, same = withC.filter((x) => x.c.same).length, decided = withC.length - same;
  const avgProb = withC.reduce((s, x) => s + (x.c.probDelta ?? 0), 0) / withC.length;
  const ptsList = withC.filter((x) => x.c.pts != null);
  const avgPts = ptsList.length ? ptsList.reduce((s, x) => s + x.c.pts, 0) / ptsList.length : null;
  const rec = agg(list);
  console.log("  " + label.padEnd(22) + " | W-L " + fmt(rec).padEnd(32) + " | CLV beat " + beat + "/" + decided + " (" + (decided ? (beat / decided * 100).toFixed(1) : "—") + "%, same=" + same + ") | avgProb " + (avgProb >= 0 ? "+" : "") + avgProb.toFixed(2) + "%" + (avgPts != null ? " | avgPts " + (avgPts >= 0 ? "+" : "") + avgPts.toFixed(2) : ""));
}
summarizeClv("ALL GRADED", savedGraded);
summarizeClv("RECOMMENDED (4★+)", savedGraded.filter((r) => r.recommended));
summarizeClv("LOCKS", savedGraded.filter((r) => r.isLock));
console.log("By League (Recommended):");
for (const L of ["NFL", "NBA", "NHL"]) summarizeClv("  " + L + " Rec", savedGraded.filter((r) => r.recommended && r.L === L));
console.log("By Market (Recommended):");
for (const m of ["spread", "moneyline", "total"]) summarizeClv("  " + m + " Rec", savedGraded.filter((r) => r.recommended && r.market === m));
console.log("By League x Market (Recommended):");
for (const L of ["NFL", "NBA", "NHL"]) for (const m of ["spread", "moneyline", "total"]) summarizeClv("  " + L + " " + m, savedGraded.filter((r) => r.recommended && r.L === L && r.market === m));
console.log("By Star Level (All Graded):");
for (const s of [5, 4, 3, 2, 1]) summarizeClv("  " + s + "★", savedGraded.filter((r) => r.stars === s));
console.log("By Factor (All Graded passing reason):");
const factorKeys = [...new Set(savedGraded.flatMap((r) => (r.reasons || []).map((x) => x.k)))];
for (const fk of factorKeys) summarizeClv("  " + fk, savedGraded.filter((r) => (r.reasons || []).some((x) => x.k === fk)));