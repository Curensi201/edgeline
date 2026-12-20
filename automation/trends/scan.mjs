// EdgeLine Trend Finder (Anomaly Scanner)
// Scans real historical game results across NFL, NBA, NHL, and MLB for unusual splits.
// Uses empirical league base rates per split so obvious effects (like favorites winning SU
// or +1.5 underdogs covering) don't masquerade as anomalies.
// Outputs data/real/trends.js (window.EDGELINE_TRENDS = ...).
// 100% real data only. No invented numbers.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = join(HERE, "../..");
import vm from "node:vm";

const OUT_PATH = process.argv[2] || join(SITE, "data/real/trends.js");
const SNAP_PATH = join(SITE, "data/real/espn-snapshot.js");
const CACHE = join(HERE, "cache");
const WX_FILL = JSON.parse(readFileSync(CACHE + "/weather-fill.json", "utf8"));
// Current season per league (the season in progress on Dec 19, 2026; MLB 2026 is complete).
const CURRENT = { NFL: 2026, NBA: 2027, NHL: 2027, MLB: 2026 };
// include games played through today (US Eastern game dates); unfinished games are skipped anyway
const CUTOFF = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);

const ctx = { window: {} };
vm.runInNewContext(readFileSync(SNAP_PATH, "utf8"), ctx);
const SNAP = ctx.window.ESPN_SNAPSHOT;

const NBA_DIV = {
  BOS:"Atl",BKN:"Atl",NY:"Atl",PHI:"Atl",TOR:"Atl",
  CHI:"Cen",CLE:"Cen",DET:"Cen",IND:"Cen",MIL:"Cen",
  ATL:"SE",CHA:"SE",MIA:"SE",ORL:"SE",WSH:"SE",
  DEN:"NW",MIN:"NW",OKC:"NW",POR:"NW",UTAH:"NW",
  GS:"Pac",LAC:"Pac",LAL:"Pac",PHX:"Pac",SAC:"Pac",
  DAL:"SW",HOU:"SW",MEM:"SW",NO:"SW",SA:"SW",
};
const NBA_CONF = { Atl:"E",Cen:"E",SE:"E",NW:"W",Pac:"W",SW:"W" };
const NHL_DIV = {
  BOS:"Atl",BUF:"Atl",DET:"Atl",FLA:"Atl",MTL:"Atl",OTT:"Atl",TB:"Atl",TOR:"Atl",
  CAR:"Met",CBJ:"Met",NJ:"Met",NYI:"Met",NYR:"Met",PHI:"Met",PIT:"Met",WSH:"Met",
  CHI:"Cen",COL:"Cen",DAL:"Cen",MIN:"Cen",NSH:"Cen",STL:"Cen",UTA:"Cen",WPG:"Cen",
  ANA:"Pac",CGY:"Pac",EDM:"Pac",LA:"Pac",SEA:"Pac",SJ:"Pac",VAN:"Pac",VGK:"Pac",
};
const NHL_CONF = { Atl:"E",Met:"E",Cen:"W",Pac:"W" };
const MLB_DIV = {
  BAL:"ALE",BOS:"ALE",NYY:"ALE",TB:"ALE",TOR:"ALE",
  CHW:"ALC",CLE:"ALC",DET:"ALC",KC:"ALC",MIN:"ALC",
  ATH:"ALW",HOU:"ALW",LAA:"ALW",SEA:"ALW",TEX:"ALW",
  ATL:"NLE",MIA:"NLE",NYM:"NLE",PHI:"NLE",WSH:"NLE",
  CHC:"NLC",CIN:"NLC",MIL:"NLC",PIT:"NLC",STL:"NLC",
  ARI:"NLW",COL:"NLW",LAD:"NLW",SD:"NLW",SF:"NLW",
};
const MLB_INDOOR_HOME = new Set(["ARI","HOU","MIA","MIL","SEA","TB","TEX","TOR"]);

const NFL_MAP = { OAK:"LV", SD:"LAC", STL:"LAR", LA:"LAR", WAS:"WSH", JAC:"JAX" };
const NBA_MAP = { GSW:"GS", NOP:"NO", NYK:"NY", SAS:"SA", UTA:"UTAH", WAS:"WSH", PHO:"PHX", BRK:"BKN", CHO:"CHA" };
const NHL_MAP = { LAK:"LA", NJD:"NJ", SJS:"SJ", TBL:"TB", WAS:"WSH", ARI:"UTA", PHX:"UTA", UTH:"UTA" };

function normAbbr(L, a) {
  const s = String(a || "").toUpperCase();
  if (L === "NFL") return NFL_MAP[s] || s;
  if (L === "NBA") return NBA_MAP[s] || s;
  if (L === "NHL") return NHL_MAP[s] || s;
  return s;
}

function teamName(L, abbr) {
  const ts = Object.values(SNAP.leagues[L]?.teams || {});
  const t = ts.find((x) => x.abbr === abbr);
  return t ? (t.shortName || t.name) : abbr;
}

const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const DAY_FULL = { Sun:"Sunday", Mon:"Monday", Tue:"Tuesday", Wed:"Wednesday", Thu:"Thursday", Fri:"Friday", Sat:"Saturday" };
const MONTHS = ["","January","February","March","April","May","June","July","August","September","October","November","December"];

function etDateParts(ts, fallbackDate) {
  if (ts) {
    const d = new Date(ts);
    if (!isNaN(d.getTime())) {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hour12: false
      }).formatToParts(d);
      const get = (t) => parts.find((p) => p.type === t)?.value;
      const wd = get("weekday");
      const m = Number(get("month"));
      const h = Number(get("hour")) % 24;
      const ymd = `${get("year")}-${String(m).padStart(2,"0")}-${String(get("day")).padStart(2,"0")}`;
      return { wd, month: m, hourET: h, ymd };
    }
  }
  const d = new Date(fallbackDate + "T17:00:00Z");
  return { wd: DAYS[d.getUTCDay()], month: d.getUTCMonth() + 1, hourET: null, ymd: fallbackDate };
}

function daysBetween(d1, d2) {
  const a = Date.parse(d1 + "T12:00:00Z");
  const b = Date.parse(d2 + "T12:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

function parseCsvLine(line) {
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { inQ = !inQ; continue; }
    if (ch === "," && !inQ) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function loadNFL() {
  const raw = readFileSync(CACHE + "/nflverse-games.csv", "utf8").trim().split("\n");
  const hdr = parseCsvLine(raw[0]);
  const idx = Object.fromEntries(hdr.map((h, i) => [h, i]));
  const games = [];
  for (let i = 1; i < raw.length; i++) {
    const c = parseCsvLine(raw[i]);
    const season = Number(c[idx.season]);
    if (season < 2016 || season > 2026) continue;
    if (c[idx.game_type] !== "REG") continue;
    if (c[idx.home_score] === "" || c[idx.away_score] === "") continue;
    if (c[idx.gameday] > CUTOFF) continue;
    const hs = Number(c[idx.home_score]), as = Number(c[idx.away_score]);
    if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
    const home = normAbbr("NFL", c[idx.home_team]);
    const away = normAbbr("NFL", c[idx.away_team]);
    const spreadHomeRaw = c[idx.spread_line] !== "" ? Number(c[idx.spread_line]) : null;
    const spreadHome = Number.isFinite(spreadHomeRaw) ? -spreadHomeRaw : null;
    const totalLine = c[idx.total_line] !== "" && Number.isFinite(Number(c[idx.total_line])) ? Number(c[idx.total_line]) : null;
    const gametime = c[idx.gametime] || "";
    const hourET = gametime ? Number(gametime.split(":")[0]) : null;
    const gameday = c[idx.gameday];
    const wdMap = { Sunday:"Sun", Monday:"Mon", Tuesday:"Tue", Wednesday:"Wed", Thursday:"Thu", Friday:"Fri", Saturday:"Sat" };
    const wd = wdMap[c[idx.weekday]] || etDateParts(null, gameday).wd;
    const month = Number(gameday.slice(5, 7));
    const roof = (c[idx.roof] || "").toLowerCase();
    const indoor = roof === "dome" || roof === "closed";
    let temp = c[idx.temp] !== "" && Number.isFinite(Number(c[idx.temp])) ? Number(c[idx.temp]) : null;
    let wind = c[idx.wind] !== "" && Number.isFinite(Number(c[idx.wind])) ? Number(c[idx.wind]) : null;
    // v17: where the NFL file has no recorded temperature/wind, use historical weather-station data for the stadium.
    const wf = WX_FILL[c[idx.game_id]];
    if (wf) { if (temp == null && wf.temp != null) temp = wf.temp; if (wind == null && wf.wind != null) wind = wf.wind; }
    games.push({
      id: c[idx.game_id], season, week: Number(c[idx.week]), date: gameday, wd, month, hourET,
      home, away, hs, as, ot: c[idx.overtime] === "1", neutral: c[idx.location] === "Neutral",
      divGame: c[idx.div_game] === "1",
      homeRest: c[idx.home_rest] !== "" ? Number(c[idx.home_rest]) : null,
      awayRest: c[idx.away_rest] !== "" ? Number(c[idx.away_rest]) : null,
      spreadHome, totalLine,
      mlHome: c[idx.home_moneyline] !== "" ? Number(c[idx.home_moneyline]) : null,
      mlAway: c[idx.away_moneyline] !== "" ? Number(c[idx.away_moneyline]) : null,
      indoor, outdoor: roof === "outdoors" || roof === "open", temp, wind,
      altitude: home === "DEN" && c[idx.location] !== "Neutral",
    });
  }
  games.sort((a, b) => a.date.localeCompare(b.date) || a.week - b.week);
  return games;
}

function loadNBA() {
  const hist = JSON.parse(readFileSync(CACHE + "/nba-espn.json", "utf8")).games;
  const oddsGames = [];
  for (const yr of [2025, 2026, 2027]) {
    const p = `${CACHE}/nba-${yr}.json`;
    if (existsSync(p)) oddsGames.push(...JSON.parse(readFileSync(p, "utf8")).games);
  }
  const byId = new Map();
  for (const g of hist) {
    const ep = etDateParts(g.ts, g.date);
    byId.set(g.id, {
      id: g.id, season: g.season, date: ep.ymd, wd: ep.wd, month: ep.month, hourET: ep.hourET,
      home: normAbbr("NBA", g.home), away: normAbbr("NBA", g.away),
      hs: g.hs, as: g.as, ot: !!g.ot, neutral: !!g.neutral,
      spreadHome: null, totalLine: null, mlHome: null, mlAway: null,
      altitude: normAbbr("NBA", g.home) === "DEN" && !g.neutral,
    });
  }
  for (const g of oddsGames) {
    const ep = etDateParts(g.ts, g.date);
    const home = normAbbr("NBA", g.home), away = normAbbr("NBA", g.away);
    byId.set(String(g.id), {
      id: String(g.id), season: g.season, date: ep.ymd, wd: ep.wd, month: ep.month, hourET: ep.hourET,
      home, away, hs: g.hs, as: g.as, ot: false, neutral: !!g.neutral,
      spreadHome: g.odds?.spreadHome ?? null, totalLine: g.odds?.total ?? null,
      mlHome: g.odds?.mlHome ?? null, mlAway: g.odds?.mlAway ?? null,
      altitude: home === "DEN" && !g.neutral,
    });
  }
  const games = Array.from(byId.values()).sort((a, b) => a.date.localeCompare(b.date));
  for (const g of games) {
    g.divGame = NBA_DIV[g.home] && NBA_DIV[g.home] === NBA_DIV[g.away];
    g.confGame = NBA_DIV[g.home] && NBA_DIV[g.away] && NBA_CONF[NBA_DIV[g.home]] === NBA_CONF[NBA_DIV[g.away]];
  }
  return games;
}

function loadNHL() {
  const hist = JSON.parse(readFileSync(CACHE + "/nhl-espn.json", "utf8")).games;
  const oddsById = new Map(), oddsByKey = new Map();
  for (const yr of [2025, 2026, 2027]) {
    const p = `${CACHE}/nhl-${yr}.json`;
    if (!existsSync(p)) continue;
    for (const g of JSON.parse(readFileSync(p, "utf8")).games) {
      oddsById.set(String(g.id), g.odds);
      const h = normAbbr("NHL", g.home), a = normAbbr("NHL", g.away);
      oddsByKey.set(`${g.date}_${h}_${a}`, g.odds);
    }
  }
  const games = hist.map((g) => {
    const ep = etDateParts(g.ts, g.date);
    const home = normAbbr("NHL", g.home), away = normAbbr("NHL", g.away);
    const o = oddsById.get(String(g.id)) || oddsByKey.get(`${g.date}_${home}_${away}`) || oddsByKey.get(`${ep.ymd}_${home}_${away}`) || null;
    return {
      id: g.id, season: g.season, date: ep.ymd, wd: ep.wd, month: ep.month, hourET: ep.hourET,
      home, away, hs: g.hs, as: g.as, ot: !!g.ot, neutral: !!g.neutral,
      spreadHome: o?.spreadHome ?? null, totalLine: o?.total ?? null,
      mlHome: o?.mlHome ?? null, mlAway: o?.mlAway ?? null,
      divGame: NHL_DIV[home] && NHL_DIV[home] === NHL_DIV[away],
      confGame: NHL_DIV[home] && NHL_DIV[away] && NHL_CONF[NHL_DIV[home]] === NHL_CONF[NHL_DIV[away]],
      altitude: home === "COL" && !g.neutral,
    };
  });
  games.sort((a, b) => a.date.localeCompare(b.date));
  return games;
}

function loadMLB() {
  const hist = JSON.parse(readFileSync(CACHE + "/mlb-statsapi.json", "utf8")).games;
  const oddsByKey = new Map();
  for (const yr of [2025, 2026]) {
    const p = `${CACHE}/mlb-${yr}.json`;
    if (!existsSync(p)) continue;
    for (const g of JSON.parse(readFileSync(p, "utf8")).games) {
      const h = normAbbr("MLB", g.home), a = normAbbr("MLB", g.away);
      oddsByKey.set(`${g.date}_${h}_${a}`, g.odds);
    }
  }
  const games = hist.map((g) => {
    const ep = etDateParts(g.ts, g.date);
    const home = normAbbr("MLB", g.home), away = normAbbr("MLB", g.away);
    const o = oddsByKey.get(`${g.date}_${home}_${away}`) || oddsByKey.get(`${ep.ymd}_${home}_${away}`) || null;
    return {
      id: g.id, season: g.season, date: ep.ymd, wd: ep.wd, month: ep.month, hourET: ep.hourET,
      dayNight: g.dayNight, dh: g.dh || 0, home, away, hs: g.hs, as: g.as, ot: false, neutral: false,
      spreadHome: o?.spreadHome ?? null, totalLine: o?.total ?? null,
      mlHome: o?.mlHome ?? null, mlAway: o?.mlAway ?? null,
      divGame: MLB_DIV[home] && MLB_DIV[home] === MLB_DIV[away],
      interleague: MLB_DIV[home] && MLB_DIV[away] && MLB_DIV[home].slice(0,2) !== MLB_DIV[away].slice(0,2),
      indoor: MLB_INDOOR_HOME.has(home), outdoor: !MLB_INDOOR_HOME.has(home),
      altitude: home === "COL",
    };
  });
  games.sort((a, b) => a.date.localeCompare(b.date));
  return games;
}

function enrichSequential(league, games) {
  const last = new Map();
  const blowoutThresh = league === "NFL" ? 14 : league === "NBA" ? 15 : league === "MLB" ? 5 : 3;
  for (const g of games) {
    for (const side of ["home", "away"]) {
      const tm = g[side];
      const prev = last.get(tm);
      if (prev && prev.season === g.season) {
        const rest = daysBetween(prev.date, g.date);
        if (side === "home") {
          if (g.homeRest == null) g.homeRest = rest;
          g.homePrevWon = prev.won;
          g.homePrevMargin = prev.margin;
        } else {
          if (g.awayRest == null) g.awayRest = rest;
          g.awayPrevWon = prev.won;
          g.awayPrevMargin = prev.margin;
        }
      }
    }
    const hm = g.hs - g.as;
    last.set(g.home, { season: g.season, date: g.date, won: hm > 0, margin: hm });
    last.set(g.away, { season: g.season, date: g.date, won: hm < 0, margin: -hm });
    g.blowoutThresh = blowoutThresh;
  }
  return Object.fromEntries(Array.from(last.entries()));
}

function scanLeague(league, games) {
  const teamLast = enrichSequential(league, games);
  let curDate = null;
  const overall = new Map();
  const buckets = new Map();
  const leagueBase = new Map(); // market|dim|val -> { w, l }

  function addBase(m, dim, val, res) {
    if (res === "P") return;
    const k = `${m}|${dim}|${val}`;
    let b = leagueBase.get(k);
    if (!b) { b = { w: 0, l: 0 }; leagueBase.set(k, b); }
    if (res === "W") b.w++; else b.l++;
  }

  function add(key, meta, res, season) {
    let b = buckets.get(key);
    if (!b) {
      b = { ...meta, w: 0, l: 0, p: 0, otl: 0, minS: season, maxS: season, bySeason: new Map(), occ: [] };
      buckets.set(key, b);
    }
    if (season < b.minS) b.minS = season;
    if (season > b.maxS) b.maxS = season;
    if (res === "W") b.w++;
    else if (res === "L") b.l++;
    else if (res === "OTL") { b.l++; b.otl++; }
    else if (res === "P") b.p++;

    b.occ.push({ season, date: curDate, res });
    let sb = b.bySeason.get(season);
    if (!sb) { sb = { w: 0, l: 0, p: 0, otl: 0 }; b.bySeason.set(season, sb); }
    if (res === "W") sb.w++;
    else if (res === "L") sb.l++;
    else if (res === "OTL") { sb.l++; sb.otl++; }
    else if (res === "P") sb.p++;
  }

  for (const g of games) {
    curDate = g.date;
    for (const side of ["home", "away"]) {
      const isHome = side === "home";
      const team = isHome ? g.home : g.away;
      const opp = isHome ? g.away : g.home;
      const pf = isHome ? g.hs : g.as;
      const pa = isHome ? g.as : g.hs;
      const diff = pf - pa;

      let suRes = null;
      if (diff > 0) suRes = "W";
      else if (diff < 0) suRes = (league === "NHL" && g.ot) ? "OTL" : "L";
      else suRes = "P";

      if (suRes === "W" || suRes === "L" || suRes === "OTL") {
        let ov = overall.get(team);
        if (!ov) { ov = { w: 0, l: 0 }; overall.set(team, ov); }
        if (suRes === "W") ov.w++; else ov.l++;
      }

      let atsRes = null;
      const mySpread = g.spreadHome != null ? (isHome ? g.spreadHome : -g.spreadHome) : null;
      if (mySpread != null) {
        const marginAts = diff + mySpread;
        if (marginAts > 0) atsRes = "W";
        else if (marginAts < 0) atsRes = "L";
        else atsRes = "P";
      }

      let ouRes = null;
      if (g.totalLine != null) {
        const tot = g.hs + g.as;
        if (tot > g.totalLine) ouRes = "W";
        else if (tot < g.totalLine) ouRes = "L";
        else ouRes = "P";
      }

      let isFav = null;
      const myMl = isHome ? g.mlHome : g.mlAway;
      const oppMl = isHome ? g.mlAway : g.mlHome;
      if (league === "NFL" || league === "NBA") {
        if (mySpread != null && mySpread !== 0) isFav = mySpread < 0;
      } else if (myMl != null && oppMl != null && myMl !== oppMl) {
        isFav = myMl < oppMl;
      }

      const splits = [];
      const push = (dim, val, label, match) => splits.push({ dim, val: String(val), label, match });

      if (league === "NFL" && g.week) {
        push("week", g.week, `in Week ${g.week} games`, { dim: "week", val: g.week });
      }
      if (g.month) {
        if (league === "NFL") {
          const mLabel = (g.month === 12 || g.month === 1) ? "December/January" : MONTHS[g.month];
          const mKey = (g.month === 12 || g.month === 1) ? "dec-jan" : String(g.month);
          push("month", mKey, `in ${mLabel} games`, { dim: "month", val: mKey });
        } else {
          push("month", g.month, `in ${MONTHS[g.month]} games`, { dim: "month", val: g.month });
        }
      }

      if (g.divGame) push("division", "div", "in division games", { dim: "division", val: "div" });
      if (league === "MLB" && g.interleague) push("division", "interleague", "in interleague games", { dim: "division", val: "interleague" });
      if ((league === "NBA" || league === "NHL") && g.confGame === false) push("division", "nonconf", "against the other conference", { dim: "division", val: "nonconf" });

      if (g.wd) push("weekday", g.wd, `on ${DAY_FULL[g.wd]}s`, { dim: "weekday", val: g.wd });

      if (league === "NFL" && g.hourET != null) {
        if (g.hourET >= 19) push("time", "night", "in night / primetime games", { dim: "time", val: "night" });
        else if (g.hourET <= 14) push("time", "early", "in early afternoon games", { dim: "time", val: "early" });
        else push("time", "late", "in late afternoon games", { dim: "time", val: "late" });
      } else if (league === "MLB" && g.dayNight) {
        if (g.dayNight === "day") push("time", "day", "in day games", { dim: "time", val: "day" });
        else if (g.dayNight === "night") push("time", "night", "in night games", { dim: "time", val: "night" });
      } else if ((league === "NBA" || league === "NHL") && g.hourET != null) {
        if (g.hourET < 17) push("time", "day", "in afternoon / matinee games", { dim: "time", val: "day" });
      }

      if (!g.neutral) {
        push("home_road", isHome ? "home" : "road", isHome ? "at home" : "on the road", { dim: "home_road", val: isHome ? "home" : "road" });
      }

      if (isFav === true) {
        push("fav_dog", "fav", "as a favorite", { dim: "fav_dog", val: "fav" });
        if (!g.neutral) push("fav_dog", isHome ? "hfav" : "rfav", isHome ? "as a home favorite" : "as a road favorite", { dim: "fav_dog", val: isHome ? "hfav" : "rfav" });
        if (league === "NFL" && mySpread <= -7) push("fav_dog", "bigfav", "as a 7+ point favorite", { dim: "fav_dog", val: "bigfav" });
      } else if (isFav === false) {
        push("fav_dog", "dog", "as an underdog", { dim: "fav_dog", val: "dog" });
        if (!g.neutral) push("fav_dog", isHome ? "hdog" : "rdog", isHome ? "as a home underdog" : "as a road underdog", { dim: "fav_dog", val: isHome ? "hdog" : "rdog" });
        if (league === "NFL" && mySpread >= 7) push("fav_dog", "bigdog", "as a 7+ point underdog", { dim: "fav_dog", val: "bigdog" });
      }

      const myRest = isHome ? g.homeRest : g.awayRest;
      const oppRest = isHome ? g.awayRest : g.homeRest;
      if (myRest != null) {
        if (league === "NFL") {
          if (myRest >= 13) push("rest", "bye", "coming off a bye week", { dim: "rest", val: "bye" });
          else if (myRest <= 6) push("rest", "short", "on short rest", { dim: "rest", val: "short" });
          if (oppRest != null && myRest - oppRest >= 2) push("rest", "rest_adv", "with a rest advantage", { dim: "rest", val: "rest_adv" });
        } else if (league === "NBA" || league === "NHL") {
          if (myRest === 1) push("rest", "b2b", "on the second night of a back-to-back", { dim: "rest", val: "b2b" });
          else if (myRest >= 3 && myRest <= 6) push("rest", "rested", "with 3+ days of rest", { dim: "rest", val: "rested" });
          if (oppRest != null && myRest - oppRest >= 2) push("rest", "rest_adv", "with a rest advantage", { dim: "rest", val: "rest_adv" });
        } else if (league === "MLB") {
          if (myRest >= 2 && myRest <= 4) push("rest", "offday", "coming off a day off", { dim: "rest", val: "offday" });
          if (g.dh === 1 || g.dh === 2) push("rest", "dh", "in doubleheader games", { dim: "rest", val: "dh" });
        }
      }

      const prevWon = isHome ? g.homePrevWon : g.awayPrevWon;
      const prevMargin = isHome ? g.homePrevMargin : g.awayPrevMargin;
      if (prevWon != null) {
        push("prev", prevWon ? "after_win" : "after_loss", prevWon ? "after a win" : "after a loss", { dim: "prev", val: prevWon ? "after_win" : "after_loss" });
        if (prevMargin != null && prevMargin >= g.blowoutThresh) {
          push("prev", "after_blowout_win", `after winning by ${g.blowoutThresh}+`, { dim: "prev", val: "after_blowout_win" });
        } else if (prevMargin != null && prevMargin <= -g.blowoutThresh) {
          push("prev", "after_blowout_loss", `after losing by ${g.blowoutThresh}+`, { dim: "prev", val: "after_blowout_loss" });
        }
      }

      if (league === "NFL") {
        if (g.indoor) push("venue", "indoor", "in indoor / dome games", { dim: "venue", val: "indoor" });
        else if (g.outdoor) push("venue", "outdoor", "in outdoor games", { dim: "venue", val: "outdoor" });
        if (g.outdoor && g.temp != null && g.temp <= 40) push("weather", "cold", "in cold games (40°F or colder)", { dim: "weather", val: "cold" });
        if (g.outdoor && g.temp != null && g.temp >= 80) push("weather", "hot", "in hot games (80°F or warmer)", { dim: "weather", val: "hot" });
        if (g.outdoor && g.wind != null && g.wind >= 15) push("weather", "windy", "in windy games (15+ mph)", { dim: "weather", val: "windy" });
        if (g.altitude && !isHome) push("venue", "altitude", "playing at Denver's high altitude", { dim: "venue", val: "altitude" });
      } else if (league === "MLB") {
        if (g.indoor) push("venue", "indoor", "in indoor / roof ballparks", { dim: "venue", val: "indoor" });
        if (g.altitude && !isHome) push("venue", "altitude", "playing at Coors Field (high altitude)", { dim: "venue", val: "altitude" });
      } else if ((league === "NBA" || league === "NHL") && g.altitude && !isHome) {
        push("venue", "altitude", "playing at Denver's high altitude", { dim: "venue", val: "altitude" });
      }

      push("opponent", opp, `vs ${teamName(league, opp)}`, { dim: "opponent", val: opp });

      for (const sp of splits) {
        // Skip SU on fav_dog: favorites winning straight up is expected, not an anomaly
        if (suRes && sp.dim !== "fav_dog") {
          addBase("SU", sp.dim, sp.val, suRes);
          add(`SU|${team}|${sp.dim}|${sp.val}`, { team, market: "SU", ...sp }, suRes, g.season);
        }
        if (atsRes) {
          addBase("ATS", sp.dim, sp.val, atsRes);
          add(`ATS|${team}|${sp.dim}|${sp.val}`, { team, market: "ATS", ...sp }, atsRes, g.season);
        }
        if (ouRes) {
          addBase("OU", sp.dim, sp.val, ouRes);
          add(`OU|${team}|${sp.dim}|${sp.val}`, { team, market: "OU", ...sp }, ouRes, g.season);
        }
      }
    }
  }

  const minPctN = league === "NFL" ? 12 : (league === "MLB" ? 20 : 18);
  const minOddsPctN = league === "NFL" ? 12 : (league === "MLB" ? 18 : 15);
  const minStreakN = 8;

  const found = [];
  for (const b of buckets.values()) {
    const decided = b.w + b.l;
    if (decided < minStreakN) continue;
    const rate = b.w / decided;

    // Empirical league base rate for this exact (market, dim, val) split
    const lb = leagueBase.get(`${b.market}|${b.dim}|${b.val}`);
    const p0 = (lb && lb.w + lb.l >= 50) ? (lb.w / (lb.w + lb.l)) : 0.5;
    // Compare against empirical p0 so home-field advantage or +/-1.5 puck/run line bias doesn't fake an anomaly
    const zSigned = (b.w - decided * p0) / Math.sqrt(decided * p0 * (1 - p0));
    const z = Math.abs(zSigned);
    const side = zSigned >= 0 ? "high" : "low";
    const winRate = side === "high" ? rate : 1 - rate;
    const hits = side === "high" ? b.w : b.l;
    const misses = side === "high" ? b.l : b.w;

    const isStreak = winRate >= 0.85 && decided >= minStreakN && Math.abs(rate - p0) >= 0.25;
    const needN = b.market === "SU" ? minPctN : minOddsPctN;
    const minRate = league === "NFL" ? 0.68 : (league === "MLB" ? 0.65 : 0.67);
    if (!isStreak && (decided < needN || winRate < minRate)) continue;

    const minZ = isStreak ? 2.15 : (league === "NFL" ? 2.05 : 2.3);
    if (z < minZ) continue;

    // Also require meaningful lift over team's own overall SU rate for generic SU splits
    const ov = overall.get(b.team);
    const ovRate = ov && (ov.w + ov.l) ? ov.w / (ov.w + ov.l) : 0.5;
    if (b.market === "SU" && b.dim !== "week" && b.dim !== "opponent" && !isStreak) {
      const lift = Math.abs(rate - ovRate);
      if (lift < 0.12 && winRate < 0.78) continue;
    }

    const seasons = Array.from(b.bySeason.keys()).sort((a, c) => a - c);
    const lastS = seasons[seasons.length - 1];
    const ls = b.bySeason.get(lastS);
    const lsDec = ls.w + ls.l;
    const lsHits = side === "high" ? ls.w : ls.l;
    const recentHeld = lsDec > 0 ? (lsHits / lsDec >= 0.5) : null;

    const recStr = (b.market === "SU" && league === "NHL")
      ? `${b.w}-${b.l - b.otl}-${b.otl}`
      : `${b.w}-${b.l}${b.p ? "-" + b.p : ""}`;

    const recentRec = (b.market === "SU" && league === "NHL")
      ? `${ls.w}-${ls.l - ls.otl}-${ls.otl}`
      : `${ls.w}-${ls.l}${ls.p ? "-" + ls.p : ""}`;

    const tName = teamName(league, b.team);
    let outcomeWord = "", dir = "";
    if (b.market === "SU") {
      outcomeWord = "straight up";
      dir = side === "high" ? "win" : "loss";
    } else if (b.market === "ATS") {
      outcomeWord = league === "NHL" ? "on the puck line" : league === "MLB" ? "on the run line" : "ATS";
      dir = side === "high" ? "cover" : "fail";
    } else {
      outcomeWord = side === "high" ? "Over" : "Under";
      dir = side === "high" ? "over" : "under";
    }

    const pctInt = Math.round(winRate * 100);
    const seasonSpan = b.minS === b.maxS ? `in ${b.minS}` : `since ${b.minS}`;
    let text = "";
    if (b.market === "OU") {
      text = `${tName} games are ${hits}-${misses}${b.p ? "-" + b.p : ""} to the ${outcomeWord} (${pctInt}%) ${b.label} ${seasonSpan}.`;
    } else {
      text = `${tName} are ${recStr} ${outcomeWord} (${Math.round(rate * 100)}%) ${b.label} ${seasonSpan}.`;
    }

    // Bonus for quirky/specific dimensions (week, weather, rest, weekday, time, venue, ATS/OU)
    const dimBoost = (b.dim === "week" || b.dim === "weather" || b.dim === "rest" || b.dim === "venue") ? 1.15 : (b.market !== "SU" ? 1.1 : 1.0);
    const score = Number((z * Math.log2(decided + 1) * (isStreak ? 1.2 : 1.0) * dimBoost * (recentHeld ? 1.06 : 0.94)).toFixed(2));

    found.push({
      id: `${league}-${b.market}-${b.team}-${b.dim}-${b.val}`,
      league, team: b.team, teamName: tName, market: b.market, dim: b.dim, val: b.val, dir,
      label: b.label, text, rec: recStr, w: b.w, l: b.l, p: b.p, otl: b.otl, n: decided,
      pct: pctInt, rate: Number((rate * 100).toFixed(1)), z: Number(z.toFixed(2)), score,
      streak: isStreak, since: b.minS, through: b.maxS,
      recent: { season: lastS, rec: recentRec, held: recentHeld },
      match: b.match,
      _occ: b.occ, _side: side,
    });
  }

  // ===== v17: keep only trends that are still alive now =====
  // A "hit" = the game went the way the trend says (team won / covered / went Over, or lost / failed / went Under for negative trends).
  const cur = CURRENT[league];
  const isHit = (o, side) => o.res !== "P" && ((side === "high") === (o.res === "W"));
  const decidedOcc = (occ) => occ.filter((o) => o.res !== "P");
  const fmtRec = (list, market) => {
    let w = 0, l = 0, otl = 0, p = 0;
    for (const o of list) { if (o.res === "W") w++; else if (o.res === "OTL") { l++; otl++; } else if (o.res === "L") l++; else p++; }
    if (market === "SU" && league === "NHL") return `${w}-${l - otl}-${otl}`;
    return `${w}-${l}${p ? "-" + p : ""}`;
  };
  const aliveStats = { candidates: found.length, notThisSeason: 0, seasonAgainst: 0, lastBroken: 0, recentAgainst: 0, kept: 0 };
  const alive = [];
  for (const t of found) {
    const occ = t._occ; // chronological (games sorted by date)
    const dec = decidedOcc(occ);
    const curOcc = occ.filter((o) => o.season === cur);
    const curDec = decidedOcc(curOcc);
    // Rule 1: the situation must have come up this season (trend not dormant).
    if (!curDec.length) { aliveStats.notThisSeason++; continue; }
    // Rule 2: this season's decided games in that situation must lean the trend's way (more hits than misses).
    const cHits = curDec.filter((o) => isHit(o, t._side)).length;
    if (cHits * 2 <= curDec.length) { aliveStats.seasonAgainst++; continue; }
    // Rule 3: the most recent time it came up must have gone the trend's way.
    if (!isHit(dec[dec.length - 1], t._side)) { aliveStats.lastBroken++; continue; }
    // Rule 4: of the last 5 times it came up, at least 3 went the trend's way.
    const last5 = dec.slice(-5);
    const l5Hits = last5.filter((o) => isHit(o, t._side)).length;
    if (last5.length >= 3 ? l5Hits * 2 <= last5.length : l5Hits < last5.length) { aliveStats.recentAgainst++; continue; }
    const l5 = last5.length;
    t.through = cur;
    t.current = { season: cur, rec: fmtRec(curOcc, t.market), hits: cHits, decided: curDec.length, lastDate: curOcc[curOcc.length - 1].date };
    t.last5 = { n: l5, rec: fmtRec(last5, t.market), hits: l5Hits };
    t.recent = { season: cur, rec: t.current.rec, held: true };
    delete t._occ; delete t._side;
    alive.push(t);
  }
  aliveStats.kept = alive.length;

  found.length = 0;
  found.push(...alive);
  found.sort((a, b) => b.score - a.score || b.n - a.n);

  const kept = [];
  const perTeamDim = new Map();
  for (const t of found) {
    const cap = (t.dim === "week" || t.dim === "opponent" || t.dim === "month") ? 4 : 2;
    const k = `${t.team}|${t.market}|${t.dim}`;
    const c = perTeamDim.get(k) || 0;
    if (c >= cap) continue;
    perTeamDim.set(k, c + 1);
    kept.push(t);
    if (kept.length >= 260) break;
  }

  return {
    totalFound: found.length,
    aliveStats,
    kept,
    teamLast,
    seasons: {
      su: [Math.min(...games.map((g) => g.season)), Math.max(...games.map((g) => g.season))],
      odds: (() => {
        const og = games.filter((g) => g.spreadHome != null || g.totalLine != null);
        return og.length ? [Math.min(...og.map((g) => g.season)), Math.max(...og.map((g) => g.season))] : null;
      })(),
    },
    gamesScanned: games.length,
    gamesWithOdds: games.filter((g) => g.spreadHome != null || g.totalLine != null).length,
  };
}

const results = {
  NFL: scanLeague("NFL", loadNFL()),
  NBA: scanLeague("NBA", loadNBA()),
  NHL: scanLeague("NHL", loadNHL()),
  MLB: scanLeague("MLB", loadMLB()),
};

const payload = {
  generatedAt: new Date().toISOString(),
  leagues: Object.fromEntries(Object.entries(results).map(([L, r]) => [L, {
    seasons: r.seasons,
    gamesScanned: r.gamesScanned,
    gamesWithOdds: r.gamesWithOdds,
    totalFound: r.totalFound,
    teamLast: r.teamLast,
    trends: r.kept,
    alive: r.aliveStats,
  }])),
  currentOnly: true,
  dataThrough: CUTOFF,
};

mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, "window.EDGELINE_TRENDS = " + JSON.stringify(payload) + ";\n");

for (const [L, r] of Object.entries(results)) {
  console.log(`=== ${L}: ${r.gamesScanned} games (${r.gamesWithOdds} w/ odds), SU ${r.seasons.su.join("-")}, Odds ${r.seasons.odds?.join("-") || "none"} -> ${r.totalFound} found, ${r.kept.length} saved ===`);
  for (const t of r.kept.slice(0, 8)) {
    console.log(`  [${t.market} | ${t.dim} | score ${t.score} | z ${t.z}] ${t.text} (last ${t.recent.season}: ${t.recent.rec}, held=${t.recent.held})`);
  }
}
