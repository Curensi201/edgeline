// OPTIONAL data tool (needs Node 18+). Not required to open the app.
// Builds data/real/public-bets.js with public betting splits (share of bets and share of money
// on each side of the spread / puck line / run line, the moneyline and the total).
//
// Primary source : DraftKings Sportsbook betting splits, published free by DK Network
//                  https://dknetwork.draftkings.com/draftkings-sportsbook-betting-splits/
// Fallback source: Action Network public betting page data (consensus splits; used for a league
//                  only when the DraftKings page cannot be read for that league)
//                  https://api.actionnetwork.com/web/v2/scoreboard/publicbetting/{league}?period=game&date=YYYYMMDD
//
// Run from the app folder:  node tools/fetch-public-bets.mjs
// Also used by /workspace/edgeline-tracker (copy in lib/) through fetchPublicBets().
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { writeFileSync, mkdirSync, renameSync, existsSync, readFileSync } from "node:fs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const DK_IDS = { NFL: "88808", NBA: "42648", NHL: "42133", MLB: "84240" };
const DK_URL = (L) => "https://dknetwork.draftkings.com/draftkings-sportsbook-betting-splits/?tb_eg=" + DK_IDS[L] + "&tb_edate=n7days";

async function getText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/json" }, signal: AbortSignal.timeout(25000) });
      if (r.ok) return await r.text();
      if (r.status === 429) await new Promise((s) => setTimeout(s, 5000));
    } catch (e) {}
    await new Promise((s) => setTimeout(s, 900));
  }
  return null;
}
const decode = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&minus;|−/g, "-").replace(/\s+/g, " ").trim();
const pctNum = (s) => { const m = String(s).match(/(-?\d+(?:\.\d+)?)\s*%/); return m ? +m[1] : null; };
const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

// "Sat 12/19 · 5:00 PM ET" -> ISO (Eastern; EST UTC-5 in winter, EDT UTC-4 otherwise)
function etToIso(txt, now) {
  const m = String(txt).match(/(\d{1,2})\/(\d{1,2}).*?(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return null;
  let [, mo, da, hh, mi, ap] = m;
  hh = (+hh % 12) + (/pm/i.test(ap) ? 12 : 0);
  let year = now.getUTCFullYear();
  if (+mo < now.getUTCMonth() - 5) year++;
  const off = (+mo >= 3 && +mo <= 10) ? 4 : 5; // close enough for game times; DST edges handled below
  let d = new Date(Date.UTC(year, +mo - 1, +da, hh + off, +mi));
  // refine DST with Intl
  const tzName = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "short" }).formatToParts(d).find((x) => x.type === "timeZoneName").value;
  const real = tzName === "EDT" ? 4 : 5;
  if (real !== off) d = new Date(d.getTime() + (real - off) * 3600e3);
  return d.toISOString();
}

// Map a DraftKings team label ("NY Jets", "LA Lakers", "WAS Commanders") to the ESPN abbreviation.
const NICK = {
  NFL: { Falcons: "ATL", Bills: "BUF", Bears: "CHI", Bengals: "CIN", Browns: "CLE", Cowboys: "DAL", Broncos: "DEN", Lions: "DET", Packers: "GB", Titans: "TEN", Colts: "IND", Chiefs: "KC", Raiders: "LV", Rams: "LAR", Dolphins: "MIA", Vikings: "MIN", Patriots: "NE", Saints: "NO", Giants: "NYG", Jets: "NYJ", Eagles: "PHI", Cardinals: "ARI", Steelers: "PIT", Chargers: "LAC", "49ers": "SF", Seahawks: "SEA", Buccaneers: "TB", Commanders: "WSH", Panthers: "CAR", Jaguars: "JAX", Ravens: "BAL", Texans: "HOU" },
  NBA: { Hawks: "ATL", Celtics: "BOS", Pelicans: "NO", Bulls: "CHI", Cavaliers: "CLE", Mavericks: "DAL", Nuggets: "DEN", Pistons: "DET", Warriors: "GS", Rockets: "HOU", Pacers: "IND", Clippers: "LAC", Lakers: "LAL", Heat: "MIA", Bucks: "MIL", Timberwolves: "MIN", Nets: "BKN", Knicks: "NY", Magic: "ORL", "76ers": "PHI", Suns: "PHX", "Trail Blazers": "POR", Kings: "SAC", Spurs: "SA", Thunder: "OKC", Jazz: "UTAH", Wizards: "WSH", Raptors: "TOR", Grizzlies: "MEM", Hornets: "CHA" },
  NHL: { Bruins: "BOS", Sabres: "BUF", Flames: "CGY", Blackhawks: "CHI", "Red Wings": "DET", Oilers: "EDM", Hurricanes: "CAR", Kings: "LA", Stars: "DAL", Canadiens: "MTL", Devils: "NJ", Islanders: "NYI", Rangers: "NYR", Senators: "OTT", Flyers: "PHI", Penguins: "PIT", Avalanche: "COL", Sharks: "SJ", Blues: "STL", Lightning: "TB", "Maple Leafs": "TOR", Canucks: "VAN", Capitals: "WSH", Ducks: "ANA", Panthers: "FLA", Predators: "NSH", Jets: "WPG", "Blue Jackets": "CBJ", Wild: "MIN", "Golden Knights": "VGK", Kraken: "SEA", Mammoth: "UTA" },
  MLB: { Orioles: "BAL", "Red Sox": "BOS", Angels: "LAA", "White Sox": "CHW", Guardians: "CLE", Tigers: "DET", Royals: "KC", Brewers: "MIL", Twins: "MIN", Yankees: "NYY", Athletics: "ATH", Mariners: "SEA", Rangers: "TEX", "Blue Jays": "TOR", Braves: "ATL", Cubs: "CHC", Reds: "CIN", Astros: "HOU", Dodgers: "LAD", Nationals: "WSH", Mets: "NYM", Phillies: "PHI", Pirates: "PIT", Cardinals: "STL", Padres: "SD", Giants: "SF", Rockies: "COL", Marlins: "MIA", Diamondbacks: "ARI", Rays: "TB" },
};
function teamAbbr(L, label) {
  const m = NICK[L] || {};
  for (const k of Object.keys(m).sort((a, b) => b.length - a.length)) if (label.endsWith(k)) return m[k];
  return (label.split(" ")[0] || "").toUpperCase();
}

function parseDk(html, L, now) {
  const gen = (html.match(/data-generated-at="([^"]+)"/) || [])[1] || null;
  const games = [];
  const blocks = html.split('class="tb-se ').slice(1);
  for (const b of blocks) {
    const tm = b.match(/<h5[^>]*>([\s\S]*?)<\/h5>/);
    const title = tm ? decode(tm[1]) : "";
    const dm = b.match(/whitespace-nowrap text-xs font-medium[^>]*>([^<]*)</);
    const when = dm ? decode(dm[1]) : "";
    const parts = title.split(/\s+@\s+/);
    if (parts.length !== 2) continue;
    const abbrOf = (s) => teamAbbr(L, s.trim());
    const g = { away: abbrOf(parts[0]), home: abbrOf(parts[1]), awayName: parts[0].trim(), homeName: parts[1].trim(), start: etToIso(when, now), startText: when, markets: {} };
    // markets
    const mk = b.split(/text-brand-orange">/).slice(1);
    for (const m of mk) {
      const label = decode(m.slice(0, m.indexOf("</div>"))).toLowerCase();
      const key = /moneyline/.test(label) ? "moneyline" : /spread|puck line|run line/.test(label) ? "spread" : /total/.test(label) ? "total" : null;
      if (!key) continue;
      const rows = [];
      for (const r of m.split('class="tb-sodd').slice(1)) {
        const sel = decode((r.match(/tb-slipline[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
        const oddsTxt = decode((r.match(/tb-odd-s[^>]*>([\s\S]*?)<\/a>/) || [])[1]);
        const cells = [...r.matchAll(/<div>\s*(\d+(?:\.\d+)?)%\s*<div class="tb-progress/g)].map((x) => +x[1]);
        rows.push({ sel, odds: oddsTxt, money: cells[0] ?? null, bets: cells[1] ?? null });
      }
      if (rows.length !== 2) continue;
      const sideOf = (row) => {
        if (key === "total") return /^over/i.test(row.sel) ? "over" : /^under/i.test(row.sel) ? "under" : null;
        const lab = row.sel.replace(/\s*[+-]?\d+(?:\.\d+)?\s*$/, "").trim();
        const ab = teamAbbr(L, lab);
        if (ab === g.away) return "away";
        if (ab === g.home) return "home";
        return null;
      };
      const lineOf = (row) => { const mm = row.sel.match(/([+-]?\d+(?:\.\d+)?)\s*$/); return mm ? +mm[1] : null; };
      const out = {};
      for (const row of rows) {
        const s = sideOf(row);
        if (!s) continue;
        out[s] = { bets: row.bets, money: row.money, odds: row.odds || null };
        if (key !== "moneyline") out[s].line = lineOf(row);
      }
      if (Object.keys(out).length === 2) g.markets[key] = cleanMarket(out);
    }
    for (const k of Object.keys(g.markets)) if (!g.markets[k]) delete g.markets[k];
    if (Object.keys(g.markets).length) games.push(g);
  }
  return { generatedAt: gen, games };
}
// A market with 0% bets and 0% money on both sides has no bets recorded yet: treat as missing.
function cleanMarket(m) {
  const sides = Object.values(m);
  if (sides.length !== 2) return null;
  // Missing values, or any side at 0% bets and 0% money (unposted / too thin), = no data.
  if (sides.some((s) => s.bets == null || s.money == null)) return null;
  if (sides.some((s) => s.bets === 0 && s.money === 0)) return null;
  const sb = sides[0].bets + sides[1].bets, sm = sides[0].money + sides[1].money;
  if (Math.abs(sb - 100) > 2 || Math.abs(sm - 100) > 2) return null;
  return m;
}

// ---- Action Network fallback ----
function ymd(d) { return d.toISOString().slice(0, 10).replace(/-/g, ""); }
async function fetchActionNetwork(L, now) {
  const games = [];
  const seen = new Set();
  for (let off = 0; off < 3; off++) {
    const d = new Date(now.getTime() + off * 86400e3);
    const txt = await getText("https://api.actionnetwork.com/web/v2/scoreboard/publicbetting/" + L.toLowerCase() + "?period=game&date=" + ymd(d));
    if (!txt) continue;
    let j; try { j = JSON.parse(txt); } catch { continue; }
    for (const g of j.games || []) {
      if (seen.has(g.id) || g.status !== "scheduled") continue;
      seen.add(g.id);
      const t = Object.fromEntries((g.teams || []).map((x) => [x.id, x]));
      const aw = t[g.away_team_id], hm = t[g.home_team_id];
      if (!aw || !hm) continue;
      const cons = g.markets && (g.markets["15"] || Object.values(g.markets)[0]);
      const ev = cons && cons.event;
      if (!ev) continue;
      const out = { away: String(aw.abbr).toUpperCase(), home: String(hm.abbr).toUpperCase(), awayName: aw.full_name, homeName: hm.full_name, start: g.start_time, numBets: g.num_bets ?? null, markets: {} };
      for (const [src, key] of [["spread", "spread"], ["moneyline", "moneyline"], ["total", "total"]]) {
        const arr = ev[src];
        if (!Array.isArray(arr)) continue;
        const m = {};
        for (const o of arr) {
          const bi = o.bet_info;
          if (!bi) continue;
          m[o.side] = { bets: bi.tickets?.percent ?? null, money: bi.money?.percent ?? null, odds: o.odds ?? null };
          if (key !== "moneyline") m[o.side].line = o.value ?? null;
        }
        if (Object.keys(m).length === 2) { const c = cleanMarket(m); if (c) out.markets[key] = c; }
      }
      if (Object.keys(out.markets).length) games.push(out);
    }
  }
  return games;
}

export async function fetchPublicBets() {
const now = new Date();
const out = {
  fetchedAt: now.toISOString(),
  sources: {
    dk: { name: "DraftKings Sportsbook betting splits", via: "DK Network (dknetwork.draftkings.com)", url: "https://dknetwork.draftkings.com/draftkings-sportsbook-betting-splits/", note: "Real DraftKings bets: % of bets = share of wagers, Handle % = share of money. All DraftKings locations combined." },
    an: { name: "Action Network public betting splits", via: "Action Network", url: "https://www.actionnetwork.com/public-betting", note: "Consensus splits shown by Action Network (fallback only)." },
  },
  leagues: {},
};
let okLeagues = 0;
for (const L of ["NFL", "NBA", "NHL", "MLB"]) {
  const html = await getText(DK_URL(L));
  let res = null;
  if (html && /tb-se|No splits|betting splits/i.test(html)) {
    res = parseDk(html, L, now);
    // NFL lists 10 games per page; read page 2 and keep games not already seen.
    const html2 = await getText(DK_URL(L) + "&tb_page=2");
    if (html2) {
      const r2 = parseDk(html2, L, now);
      const key = (g) => g.away + "@" + g.home + "|" + g.start;
      const seen = new Set(res.games.map(key));
      for (const g of r2.games) if (!seen.has(key(g))) { res.games.push(g); seen.add(key(g)); }
    }
  }
  if (res && (res.games.length || L === "MLB")) {
    out.leagues[L] = { source: "dk", sourceUpdatedAt: res.generatedAt, games: res.games };
    okLeagues++;
    console.log(L, "DraftKings splits:", res.games.length, "game(s), page updated", res.generatedAt);
    continue;
  }
  const an = await fetchActionNetwork(L, now);
  if (an.length || html) {
    out.leagues[L] = { source: "an", sourceUpdatedAt: new Date().toISOString(), games: an, fallbackReason: html ? "DraftKings page had no games for this league" : "DraftKings page could not be read" };
    okLeagues++;
    console.log(L, "fallback Action Network:", an.length, "game(s)");
  } else {
    console.error(L, "FAILED: no source readable");
  }
}
if (!okLeagues) { throw new Error("No public betting source could be read"); }
return out;
}
async function cli() {
const out = await fetchPublicBets();
process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..")); // repo root
mkdirSync("data/real", { recursive: true });
writeFileSync("data/real/public-bets.js.tmp", "// REAL DATA: public betting splits. Generated " + out.fetchedAt + " by tools/fetch-public-bets.mjs\nwindow.PUBLIC_BETS = " + JSON.stringify(out) + ";\n");
renameSync("data/real/public-bets.js.tmp", "data/real/public-bets.js");
console.log("wrote data/real/public-bets.js");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) cli().catch((e) => { console.error(e); process.exit(1); });
