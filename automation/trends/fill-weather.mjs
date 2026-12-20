// Fill missing nflverse temp/wind for completed outdoor NFL games using Open-Meteo historical hourly weather
// at the stadium location, averaged over kickoff hour .. kickoff+3h (local time). Validates against 2025 recorded values.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const ST = JSON.parse(readFileSync("stadiums.json", "utf8"));
const raw = readFileSync("cache/nflverse-games.csv", "utf8").trim().split("\n");
function parseCsvLine(line) { const out = []; let cur = "", q = false; for (const ch of line) { if (ch === '"') { q = !q; continue; } if (ch === "," && !q) { out.push(cur); cur = ""; continue; } cur += ch; } out.push(cur); return out; }
const hdr = parseCsvLine(raw[0]); const I = Object.fromEntries(hdr.map((h, i) => [h, i]));
const rows = raw.slice(1).map(parseCsvLine).filter((c) => +c[I.season] >= 2016);
const cacheP = "cache/open-meteo.json";
const cache = existsSync(cacheP) ? JSON.parse(readFileSync(cacheP, "utf8")) : {};
async function get(st, date) {
  const k = st + "|" + date;
  if (cache[k]) return cache[k];
  const [la, lo] = ST[st];
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${la}&longitude=${lo}&start_date=${date}&end_date=${date}&hourly=temperature_2m,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
  for (let t = 0; t < 4; t++) {
    const r = await fetch(url);
    if (r.ok) { const j = await r.json(); cache[k] = { time: j.hourly.time, temp: j.hourly.temperature_2m, wind: j.hourly.wind_speed_10m }; return cache[k]; }
    await new Promise((r) => setTimeout(r, 1500 * (t + 1)));
  }
  return null;
}
function est(h, gametime) {
  if (!h) return null;
  const kh = gametime ? +gametime.split(":")[0] : 13;
  const idx = h.time.map((t, i) => [ +t.slice(11, 13), i ]).filter(([hh]) => hh >= kh && hh <= kh + 3).map((x) => x[1]);
  const t = idx.map((i) => h.temp[i]).filter((x) => x != null), w = idx.map((i) => h.wind[i]).filter((x) => x != null);
  if (!t.length) return null;
  return { temp: t.reduce((a, b) => a + b, 0) / t.length, wind: w.length ? w.reduce((a, b) => a + b, 0) / w.length : null };
}
const outdoor = (c) => ["outdoors", "open"].includes(c[I.roof]);
const mode = process.argv[2] || "validate";
const out = {};
if (mode === "validate") {
  const sample = rows.filter((c) => +c[I.season] === 2025 && outdoor(c) && c[I.temp] !== "" && c[I.home_score] !== "" && ST[c[I.stadium_id]]);
  const diffs = [], wd = []; let coldAgree = 0, coldN = 0;
  for (const c of sample) {
    const e = est(await get(c[I.stadium_id], c[I.gameday]), c[I.gametime]);
    if (!e) continue;
    diffs.push(e.temp - +c[I.temp]);
    if (c[I.wind] !== "" && e.wind != null) wd.push(e.wind - +c[I.wind]);
    coldN++; if ((e.temp <= 40) === (+c[I.temp] <= 40)) coldAgree++;
  }
  const mae = (a) => (a.reduce((s, x) => s + Math.abs(x), 0) / a.length).toFixed(2);
  const bias = (a) => (a.reduce((s, x) => s + x, 0) / a.length).toFixed(2);
  console.log("2025 outdoor games compared", diffs.length, "temp MAE", mae(diffs), "bias", bias(diffs), "cold<=40 agree", coldAgree + "/" + coldN, "wind MAE", mae(wd), "wind bias", bias(wd), "wind n", wd.length);
  writeFileSync(cacheP, JSON.stringify(cache));
} else {
  const targets = rows.filter((c) => +c[I.season] >= 2022 && outdoor(c) && c[I.home_score] !== "" && (c[I.temp] === "" || c[I.wind] === ""));
  let filled = 0, failed = [];
  for (const c of targets) {
    if (!ST[c[I.stadium_id]]) { failed.push(c[I.game_id] + " nostadium"); continue; }
    const e = est(await get(c[I.stadium_id], c[I.gameday]), c[I.gametime]);
    if (!e) { failed.push(c[I.game_id]); continue; }
    out[c[I.game_id]] = { temp: c[I.temp] === "" ? Math.round(e.temp) : null, wind: c[I.wind] === "" && e.wind != null ? Math.round(e.wind) : null, season: +c[I.season], date: c[I.gameday] };
    filled++;
  }
  writeFileSync("cache/weather-fill.json", JSON.stringify(out));
  writeFileSync(cacheP, JSON.stringify(cache));
  const by = {}; for (const v of Object.values(out)) by[v.season] = (by[v.season] || 0) + 1;
  console.log("targets", targets.length, "filled", filled, JSON.stringify(by), "failed", failed);
}
