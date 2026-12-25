// ============================================================================
// APP BRIDGE — loads EdgeLine Sports' actual model, normalizer, data layer,
// nflverse data, and sample fallback inside a Node vm sandbox so headless
// picks match the web app (/workspace/sport-app-v9) with zero model drift.
// ============================================================================
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

// Repo layout: this file is <repo>/automation/tracker/lib/, so the app (site root) is three levels up.
// EDGELINE_APP_DIR overrides it. Falls back to the box folder only if the repo layout is not present.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const REPO_APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const DEFAULT_APP_DIR = process.env.EDGELINE_APP_DIR || (existsSync(path.join(REPO_APP_DIR, "js/model.js")) ? REPO_APP_DIR : "/workspace/sport-app-v12");
export const LEAGUES = ["NFL", "NBA", "NHL", "MLB"];

export function loadAppSandbox(appDir = DEFAULT_APP_DIR) {
  const storage = new Map();
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); },
    clear: () => { storage.clear(); },
  };

  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    RegExp,
    Error,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout,
    localStorage,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);

  const scripts = [
    "data/real/nflverse-nfl.js",
    "data/sample/sample-data.js",
    "js/espn-normalize.js",
    "js/model.js",
    "js/player-depth.js",
    "js/props-core.js",
    "js/public-bets.js",
    "js/data-layer.js",
    "js/tracker.js",
  ];

  for (const rel of scripts) {
    const full = path.join(appDir, rel);
    const code = readFileSync(full, "utf8");
    vm.runInContext(code, ctx, { filename: full });
  }

  const D = ctx.DataLayer;
  const M = ctx.Model;
  const PD = ctx.PlayerDepth;
  const PB = ctx.PublicBets || null;
  let publicBetsData = null; // set by the tracker after fetching fresh splits
  try { const f = path.join(appDir, "data/real/public-bets.js"); if (readFileSync) { vm.runInContext(readFileSync(f, "utf8"), ctx, { filename: f }); publicBetsData = ctx.PUBLIC_BETS || null; } } catch {}
  // v25.1: player prop lines, logs and context for saving recommended props (same shared build as the web app)
  for (const rel of ["data/real/player-props.js", "data/real/player-context.js"]) { try { const f = path.join(appDir, rel); vm.runInContext(readFileSync(f, "utf8"), ctx, { filename: f }); } catch {} }
  const PC = ctx.PropsCore;
  const setPublicBets = (d) => { publicBetsData = d || null; ctx.PUBLIC_BETS = publicBetsData; };
  const N = ctx.EspnNormalize;
  const T = ctx.Tracker;

  // --- Exact helpers from js/app.js (unchanged) ---
  const ln = (n) => (n == null ? "—" : n > 0 ? "+" + n : n === 0 ? "PK" : String(n));
  const recWL = (x) => String(x || "").replace(/,\s*-?\d+\s*PTS\b/i, "");
  const rec = (a) => (a ? a[0] + "-" + a[1] + (a[2] ? "-" + a[2] : "") : "—");
  const rpct = (a) => (a && a[0] + a[1] ? a[0] / (a[0] + a[1]) : null);

  function teamInput(L, t, g, side) {
    const r = t.rec;
    let l10 = r.l10Pct, l10src = "L10", l10W = null, l10N = null;
    if (l10 != null) {
      const q = D.recParse(r.l10);
      if (q) { l10W = q.w; l10N = q.w + q.l + q.t; }
    }
    if (l10 == null && g && g.last5 && g.last5[side] && g.last5[side].length) {
      const a = g.last5[side];
      l10W = a.filter((x) => x.result === "W").length;
      l10N = a.length;
      l10 = l10W / a.length;
      l10src = "L5";
    }
    return {
      l10W, l10N,
      homeRec: r.home ? recWL(r.home) : null,
      roadRec: r.road ? recWL(r.road) : null,
      abbr: t.abbr,
      winPct: r.pct,
      homePct: r.homePct,
      roadPct: r.roadPct,
      l10Pct: l10,
      l10src,
      pfpg: r.pfpg,
      papg: r.papg,
      diffpg: r.diffpg,
    };
  }

  function analyze(L, g) {
    const th = D.getTeam(L, g.home.id);
    const ta = D.getTeam(L, g.away.id);
    if (!th || !ta) return null;
    const tbH = D.getTeamBetting(L, th);
    const tbA = D.getTeamBetting(L, ta);
    const NB = { ats: {}, ou: {} };
    const mk = D.getGameMarket(L, g);
    const pub = mk.public || { spread: {}, ml: {}, total: {} };
    const gap = (a, b) => a - b;
    const sideBy = (money, tix, hi, lo) => (gap(money, tix) >= 10 ? hi : gap(money, tix) <= -10 ? lo : "");
    const wx = D.getWeather(L, g);
    const inp = {
      league: L,
      home: teamInput(L, th, g, "home"),
      away: teamInput(L, ta, g, "away"),
      market: g.odds || null,
      weather: wx.src === "real" ? wx : null,
      injuries: g.injuries ? { home: g.injuries.home.length, away: g.injuries.away.length } : null,
      rest: { home: D.getRest(L, g, "home")?.days ?? null, away: D.getRest(L, g, "away")?.days ?? null },
      sample: {
        atsHomePct: rpct((tbH.ats ? tbH : NB).ats.overall),
        atsAwayPct: rpct((tbA.ats ? tbA : NB).ats.overall),
        ouHomeOverPct: rpct((tbH.ats ? tbH : NB).ou.overall),
        ouAwayOverPct: rpct((tbA.ats ? tbA : NB).ou.overall),
        situationalHomePct: rpct((tbH.ats ? tbH : NB).ats.home),
        situationalAwayPct: rpct((tbA.ats ? tbA : NB).ats.road),
        situationalHomeRec: (tbH.ats ? tbH : NB).ats.home ? rec((tbH.ats ? tbH : NB).ats.home) : null,
        atsHomeRec: (tbH.ats ? tbH : NB).ats.overall ? rec((tbH.ats ? tbH : NB).ats.overall) : null,
        atsAwayRec: (tbA.ats ? tbA : NB).ats.overall ? rec((tbA.ats ? tbA : NB).ats.overall) : null,
        situationalAwayRec: (tbA.ats ? tbA : NB).ats.road ? rec((tbA.ats ? tbA : NB).ats.road) : null,
        sharpSpreadSide: sideBy(pub.spread.homeMoney, pub.spread.homeTickets, "home", "away"),
        sharpMlSide: sideBy(pub.ml.homeMoney, pub.ml.homeTickets, "home", "away"),
        sharpTotalSide: sideBy(pub.total.overMoney, pub.total.overTickets, "over", "under"),
      },
    };
    inp.src = { atsTrend: D.betModelSrc(L), situational: D.betModelSrc(L), ouTrend: D.betModelSrc(L) }; // v23.2: same as app; NBA/NHL/MLB betting inputs stay unscored
    if (L === "NFL") {
      const kn = D.getKeyNumbers();
      if (kn && kn.src === "real" && kn.NFLmargin) inp.keyPct = kn.NFLmargin;
    }
    const pr = M.predict(inp);
    const depth = PD ? PD.analyzeGame(L, g) : null;
    const picks = g.state === "pre" ? M.scorePicks(inp, pr) : [];
    if (PD && depth && picks.length) PD.applyToPicks(picks, depth, g);
    // v12: public betting stacking layer (same module and order as the web app)
    const pb = PB && g.state === "pre" ? PB.forGame(L, g) : null;
    if (pb && picks.length) PB.applyToPicks(picks, pb, g);
    if (picks.length && M.capStarsByValue) M.capStarsByValue(picks); // v23.7: 4-5 stars need Good value (same as the web app)
    return { th, ta, tbH, tbA, mk, inp, pr, picks, depth, wx, pb };
  }

  const bestPick = (a) =>
    a.picks.slice().sort((x, y) => (x.noEdge - y.noEdge) || (y.stars - x.stars) || (y.score - x.score))[0];

  function pickLabel(L, g, p, a) {
    if (p.market === "total") return (p.side === "over" ? "Over " : "Under ") + p.line;
    const t = p.side === "home" ? a.th : a.ta;
    return t.abbr + (p.market === "spread" ? " " + ln(p.line) : " ML");
  }

  const WORD = (s) => (s >= 4 ? "Strong" : s === 3 ? "Solid" : "Lean");
  const RATING = (p) => (p.noEdge ? "No value" : WORD(p.stars));
  const gapNum = (p) => (p.prob - p.implied) * 100;
  const VERDICT = (p) =>
    p.prob == null || p.implied == null
      ? null
      : p.noEdge || gapNum(p) <= 0
      ? "No value"
      : gapNum(p) < 1
      ? "Fair price"
      : gapNum(p) < 3
      ? "Some value"
      : "Good value";

  // --- Exact grading & CLV helpers from js/tracker.js ---
  const payout = (o) => (o == null ? 100 / 110 : o < 0 ? 100 / -o : o / 100);
  const implied = (o) => (o == null ? null : o < 0 ? -o / (-o + 100) : 100 / (o + 100));
  const num = (v) => {
    if (v == null || v === "") return null;
    const n = parseFloat(String(v).replace(/^[ou]/, "").replace("+", ""));
    return isNaN(n) ? null : n;
  };
  const isVoid = (r) => T.isVoid(r);

  function gradeOne(r, hs, as) {
    const hm = hs - as;
    let res;
    if (r.market === "spread") {
      const m = (r.side === "home" ? hm : -hm) + r.line;
      res = m > 0 ? "W" : m < 0 ? "L" : "P";
    } else if (r.market === "moneyline") {
      const m = r.side === "home" ? hm : -hm;
      res = m > 0 ? "W" : m < 0 ? "L" : "P";
    } else {
      const t = hs + as;
      res = t === r.line ? "P" : (t > r.line) === (r.side === "over") ? "W" : "L";
    }
    const units = res === "W" ? Math.round(payout(r.odds) * 100) / 100 : res === "L" ? -1 : 0;
    return {
      result: res,
      units,
      final: r.away + " " + as + " – " + r.home + " " + hs,
      homeScore: hs,
      awayScore: as,
      gradedAt: new Date().toISOString(),
    };
  }

  function closeFor(r, pc) {
    const p = pc && pc[0];
    if (!p) return null;
    const ps = p.pointSpread, tot = p.total, ml = p.moneyline;
    let line = null, odds = null;
    if (r.market === "spread") {
      const s = r.side;
      line = num(ps?.[s]?.close?.line);
      odds = num(ps?.[s]?.close?.odds);
      if (line == null && p.spread != null) {
        line = s === "home" ? num(p.spread) : -num(p.spread);
        odds = num((s === "home" ? p.homeTeamOdds : p.awayTeamOdds)?.spreadOdds);
      }
    } else if (r.market === "moneyline") {
      odds = num(ml?.[r.side]?.close?.odds) ?? num((r.side === "home" ? p.homeTeamOdds : p.awayTeamOdds)?.moneyLine);
    } else {
      line = num(tot?.[r.side]?.close?.line) ?? num(p.overUnder);
      odds = num(tot?.[r.side]?.close?.odds) ?? num(r.side === "over" ? p.overOdds : p.underOdds);
    }
    if (r.market !== "moneyline" && line == null) return null;
    if (r.market === "moneyline" && odds == null) return null;
    return {
      line,
      odds,
      book: (p.provider && p.provider.name) || "ESPN",
      src: "ESPN game summary (closing line)",
    };
  }

  function clv(r) {
    return T.clv(r);
  }

  return {
    ctx,
    D,
    M,
    PD,
    PB,
    setPublicBets,
    getPublicBets: () => publicBetsData,
    N,
    T,
    PC,
    getPlayerContext: () => ctx.PLAYER_CONTEXT || null,
    analyze,
    bestPick,
    pickLabel,
    WORD,
    RATING,
    VERDICT,
    payout,
    implied,
    isVoid,
    gradeOne,
    closeFor,
    clv,
  };
}
