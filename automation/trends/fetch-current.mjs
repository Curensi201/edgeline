// v17: extend trend game history through the latest completed games (Dec 19, 2026).
// Sources (free): nflverse games.csv (NFL), ESPN public team schedules + core odds (NBA/NHL),
// MLB Stats API (MLB). Writes cache/*.json in the same formats the original scripts used.
import { readFileSync, writeFileSync, copyFileSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" };
const C = path.join(path.dirname(fileURLToPath(import.meta.url)), "cache");
async function fetchJson(url, retries = 3) {
  for (let i = 0; i <= retries; i++) {
    try { const r = await fetch(url, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch {}
    await new Promise((res) => setTimeout(res, 400 * (i + 1)));
  }
  return null;
}
async function pool(items, limit, fn) { let idx = 0; async function w() { while (idx < items.length) { const i = idx++; await fn(items[i], i); } } await Promise.all(Array.from({ length: Math.min(limit, items.length) }, w)); }
function parseNum(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).trim().toUpperCase();
  if (s === "EVEN" || s === "EV") return 100;
  if (s === "PK" || s === "PICK") return 0;
  const n = Number(s.replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) ? n : null;
}
function extractOdds(core) {
  if (!core?.items?.length) return null;
  const it = core.items.find((x) => /draftkings/i.test(x.provider?.name || "") && (x.spread != null || x.overUnder != null))
    || core.items.find((x) => /espn/i.test(x.provider?.name || "") && (x.spread != null || x.overUnder != null))
    || core.items.find((x) => x.spread != null || x.overUnder != null || x.homeTeamOdds?.moneyLine != null);
  if (!it) return null;
  const h = it.homeTeamOdds || {}, a = it.awayTeamOdds || {};
  const spreadHome = parseNum(h.close?.pointSpread?.american ?? h.close?.pointSpread?.alternateDisplayValue ?? it.spread);
  const mlHome = parseNum(h.close?.moneyLine?.american ?? h.close?.moneyLine?.alternateDisplayValue ?? h.moneyLine);
  const mlAway = parseNum(a.close?.moneyLine?.american ?? a.close?.moneyLine?.alternateDisplayValue ?? a.moneyLine);
  const total = parseNum(it.close?.total?.american ?? it.overUnder);
  if (spreadHome == null && total == null && mlHome == null) return null;
  return { provider: it.provider?.name || "ESPN", spreadHome, mlHome, mlAway, total };
}
const NBA_MAP = { GSW: "GS", NOP: "NO", NYK: "NY", SAS: "SA", UTA: "UTAH", WAS: "WSH", PHO: "PHX", BRK: "BKN", CHO: "CHA" };
const NHL_MAP = { LAK: "LA", NJD: "NJ", SJS: "SJ", TBL: "TB", WAS: "WSH", ARI: "UTA", PHX: "UTA", UTH: "UTA" };

// NFL
try {
  const r = await fetch("https://github.com/nflverse/nfldata/raw/master/data/games.csv", { headers: UA });
  const t = r.ok ? await r.text() : "";
  if (t.startsWith("game_id,season") && t.length > 1000000) { writeFileSync(`${C}/nflverse-games.csv.tmp`, t); renameSync(`${C}/nflverse-games.csv.tmp`, `${C}/nflverse-games.csv`); console.log("NFL nflverse games.csv refreshed", t.length, "bytes"); }
  else console.log("NFL nflverse download failed or incomplete; keeping cached games.csv");
} catch (e) { console.log("NFL nflverse download failed; keeping cached games.csv", e.message); }

// NBA / NHL via ESPN team schedules (season 2027 = 2026-27)
for (const [L, sp, map] of [["NBA", "basketball/nba", NBA_MAP], ["NHL", "hockey/nhl", NHL_MAP]]) {
  const base = JSON.parse(readFileSync(`${C}/${L.toLowerCase()}-espn.json`, "utf8"));
  const byId = new Map(base.games.map((g) => [String(g.id), g]));
  const tj = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/${sp}/teams?limit=50`);
  const teams = (tj?.sports?.[0]?.leagues?.[0]?.teams || []).map((x) => x.team.id);
  await pool(teams, 10, async (tid) => {
    const sj = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/${sp}/teams/${tid}/schedule?season=2027&seasontype=2`);
    for (const ev of sj?.events || []) {
      const comp = ev.competitions?.[0];
      if (!comp?.status?.type?.completed) continue;
      const home = comp.competitors?.find((c) => c.homeAway === "home"), away = comp.competitors?.find((c) => c.homeAway === "away");
      if (!home || !away) continue;
      const hs = Number(home.score?.value ?? home.score), as = Number(away.score?.value ?? away.score);
      if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
      const n = (x) => { const s = String(x || "").toUpperCase(); return map[s] || s; };
      const detail = comp.status?.type?.shortDetail || comp.status?.type?.detail || "";
      byId.set(String(ev.id), { id: String(ev.id), season: 2027, date: String(ev.date || "").slice(0, 10), ts: ev.date || null,
        home: n(home.team?.abbreviation), away: n(away.team?.abbreviation), hs, as, ot: /\b(OT|SO|2OT|3OT|4OT)\b/i.test(detail),
        neutral: !!comp.neutralSite, venue: comp.venue?.fullName || null });
    }
  });
  const games = Array.from(byId.values()).sort((a, b) => (a.ts || a.date).localeCompare(b.ts || b.date));
  writeFileSync(`${C}/${L.toLowerCase()}-espn.json`, JSON.stringify({ league: L, fetchedAt: new Date().toISOString(), seasons: base.seasons, games }));

  // odds files: keep past seasons, refresh 2026-27
  const old = JSON.parse(readFileSync(`${C}/${L.toLowerCase()}-2027.json`, "utf8"));
  const oddsById = new Map(old.games.map((g) => [String(g.id), g.odds]));
  const cur = games.filter((g) => g.season === 2027);
  const out = [];
  const coreBase = `https://sports.core.api.espn.com/v2/sports/${sp.replace("/", "/leagues/")}/events`;
  await pool(cur, 12, async (g) => {
    let o = oddsById.get(String(g.id)) || null;
    if (!o) o = extractOdds(await fetchJson(`${coreBase}/${g.id}/competitions/${g.id}/odds`));
    const dt = new Date(new Date(g.ts).getTime() - 5 * 3600 * 1000);
    out.push({ id: g.id, season: 2027, date: dt.toISOString().slice(0, 10), ts: g.ts, home: g.home, away: g.away, hs: g.hs, as: g.as, neutral: g.neutral, odds: o });
  });
  out.sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  writeFileSync(`${C}/${L.toLowerCase()}-2027.json`, JSON.stringify({ league: L, season: 2027, fetchedAt: new Date().toISOString(), totalGames: out.length, withOdds: out.filter((g) => g.odds).length, games: out }));
  console.log(L, "current-season games", cur.length, "with odds", out.filter((g) => g.odds).length, "last", cur[cur.length - 1]?.ts);
}

// MLB: refresh 2026 from MLB Stats API (season complete)
{
  const base = JSON.parse(readFileSync(`${C}/mlb-statsapi.json`, "utf8"));
  const NAME = { "Arizona Diamondbacks": "ARI", "Athletics": "ATH", "Oakland Athletics": "ATH", "Atlanta Braves": "ATL", "Baltimore Orioles": "BAL", "Boston Red Sox": "BOS", "Chicago Cubs": "CHC", "Chicago White Sox": "CHW", "Cincinnati Reds": "CIN", "Cleveland Guardians": "CLE", "Cleveland Indians": "CLE", "Colorado Rockies": "COL", "Detroit Tigers": "DET", "Houston Astros": "HOU", "Kansas City Royals": "KC", "Los Angeles Angels": "LAA", "Los Angeles Dodgers": "LAD", "Miami Marlins": "MIA", "Milwaukee Brewers": "MIL", "Minnesota Twins": "MIN", "New York Mets": "NYM", "New York Yankees": "NYY", "Philadelphia Phillies": "PHI", "Pittsburgh Pirates": "PIT", "San Diego Padres": "SD", "Seattle Mariners": "SEA", "San Francisco Giants": "SF", "St. Louis Cardinals": "STL", "Tampa Bay Rays": "TB", "Texas Rangers": "TEX", "Toronto Blue Jays": "TOR", "Washington Nationals": "WSH" };
  const games = base.games.filter((g) => g.season !== 2026);
  const data = await fetchJson(`https://statsapi.mlb.com/api/v1/schedule?sportId=1&season=2026&gameType=R`);
  let n26 = 0;
  for (const d of data?.dates || []) for (const g of d.games || []) {
    if (g.status?.abstractGameState !== "Final" && g.status?.codedGameState !== "F") continue;
    const hs = g.teams?.home?.score, as = g.teams?.away?.score;
    if (hs == null || as == null) continue;
    const ha = NAME[g.teams?.home?.team?.name], aa = NAME[g.teams?.away?.team?.name];
    if (!ha || !aa) continue;
    games.push({ id: String(g.gamePk), season: 2026, date: d.date, ts: g.gameDate || null, home: ha, away: aa, hs: Number(hs), as: Number(as), dayNight: g.dayNight || null, venue: g.venue?.name || null, dh: g.doubleHeader && g.doubleHeader !== "N" ? g.gameNumber : 0 });
    n26++;
  }
  games.sort((a, b) => (a.ts || a.date).localeCompare(b.ts || b.date));
  writeFileSync(`${C}/mlb-statsapi.json`, JSON.stringify({ league: "MLB", fetchedAt: new Date().toISOString(), seasons: base.seasons, games }));
  console.log("MLB 2026 games", n26);
}
