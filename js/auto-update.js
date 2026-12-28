// ============================================================================
// AUTO-UPDATE (runs inside the page; no install, no server, no keys)
// - Free source: ESPN public site API (CORS-enabled, works from file://).
// - Polls only while the page is visible and the browser is online.
// - Smart intervals: 60 s while a game in the viewed league is live, 5 min when one
//   starts within 3 h, 20 min otherwise; full refresh (standings, injuries, odds
//   open/current, leaders) every 30 min for the viewed league, every 2 h for others.
// - Failures back off exponentially (30 s → 30 min cap; 4x longer after HTTP 429).
// - A failed refresh NEVER replaces data: the last good data (snapshot or cache) stays.
// - Every good refresh is saved to localStorage, so reopening the app starts from the
//   newest data even offline. Each refresh also appends to a line-movement history.
// Test mode: open index.html?autotest=1 to use 10-30 s intervals.
// ============================================================================
(function () {
  const D = window.DataLayer, N = window.EspnNormalize;
  const TEST = /[?&]autotest=1/.test(location.search);
  const P = TEST ? { live: 10e3, soon: 12e3, idle: 15e3, full: 30e3, otherFull: 60e3, offFull: 120e3 }
                 : { live: 60e3, soon: 5 * 60e3, idle: 20 * 60e3, full: 30 * 60e3, otherFull: 2 * 3600e3, offFull: 12 * 3600e3 };
  const BASE_BACKOFF = TEST ? 5e3 : 30e3, MAX_BACKOFF = 30 * 60e3;
  const LEAGUES = ["NFL", "NBA", "NHL", "MLB"];
  const st = {}; for (const L of LEAGUES) st[L] = { nextLight: 0, nextFull: 0, failures: 0, lastError: null, lastOkAt: null, lastKind: null, busy: false, updates: 0 };
  let calls = [], timer = null, offline = !navigator.onLine;
  const active = () => { const p = location.hash.replace(/^#\/?/, "").split("/")[0]; return LEAGUES.includes(p) ? p : "NFL"; };

  async function get(url) {
    calls.push(Date.now());
    let r; try { r = await fetch(url, { cache: "no-store" }); } catch (e) { const err = new Error("network error"); err.net = true; throw err; }
    if (r.status === 429) { const e = new Error("rate limited (HTTP 429)"); e.rate = true; throw e; }
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  // per-game summaries are optional: a single failure returns null instead of aborting the refresh
  async function getSoft(url) { try { return await get(url); } catch (e) { if (e.rate) throw e; return null; } }

  function interval(L) {
    const lg = D.getLeague(L); if (!lg || !lg.games.length) return P.idle;
    const now = Date.now();
    if (lg.games.some((g) => g.state === "in")) return P.live;
    if (lg.games.some((g) => g.state === "pre" && new Date(g.date) - now < 3 * 3600e3)) return P.soon;
    return P.idle;
  }
  function fingerprint(L) { const lg = D.getLeague(L); return lg ? lg.games.map((g) => g.id + g.state + g.statusText + g.home.score + g.away.score + JSON.stringify(g.odds || "")).join("|") : ""; }

  function recordLines(L) {
    const lg = D.getLeague(L); if (!lg) return;
    const key = "edgeline.linehist.v1." + L; let h = {};
    try { h = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) {}
    const now = Date.now();
    for (const g of lg.games) {
      if (g.state !== "pre" || !g.odds) continue;
      const arr = h[g.id] || (h[g.id] = []); const last = arr[arr.length - 1];
      const pt = { t: new Date().toISOString(), s: g.odds.spreadHome, o: g.odds.total, mh: g.odds.mlHome, ma: g.odds.mlAway };
      if (!last || last.s !== pt.s || last.o !== pt.o || last.mh !== pt.mh) { arr.push(pt); if (arr.length > 60) arr.shift(); }
    }
    for (const id of Object.keys(h)) { const g = lg.games.find((x) => x.id === id); if (!g && h[id].length && now - new Date(h[id][h[id].length - 1].t) > 7 * 864e5) delete h[id]; }
    try { localStorage.setItem(key, JSON.stringify(h)); } catch (e) {}
  }
  function lineHistory(L, id) { try { return (JSON.parse(localStorage.getItem("edgeline.linehist.v1." + L) || "{}"))[id] || []; } catch (e) { return []; } }

  async function run(L, kind) {
    const s = st[L]; if (s.busy) return; s.busy = true; s.lastAttempt = Date.now();
    const before = fingerprint(L);
    try {
      const prev = D.rawLeague(L);
      let data;
      if (kind === "full" || !prev) data = await N.fetchLeague(L, getSoft, { previous: prev, summaryWithinHours: 48, concurrency: 3 });
      else { data = JSON.parse(JSON.stringify(prev)); await N.refreshScores(L, get, data); data.fetchedAt = new Date().toISOString(); }
      if (!data || !data.teams || !Object.keys(data.teams).length) throw new Error("empty response");
      D.applyUpdate(L, data, kind); recordLines(L);
      if (window.App && window.App.capture) window.App.capture(L); // save upcoming model picks + grade finished ones (track record)
      s.failures = 0; s.lastError = null; s.lastOkAt = Date.now(); s.lastKind = kind; s.updates++;
      const now = Date.now();
      s.nextLight = now + interval(L);
      if (kind === "full") s.nextFull = now + (L === active() ? P.full : P.otherFull) * (D.getLeague(L).games.length ? 1 : P.offFull / P.otherFull);
      if (fingerprint(L) !== before && L === active() && window.App) { const y = window.scrollY; window.App.clearCache(); window.App.render(); window.scrollTo(0, y); }
    } catch (e) {
      s.failures++; s.lastError = e.message;
      const delay = Math.min(MAX_BACKOFF, BASE_BACKOFF * Math.pow(2, s.failures - 1)) * (e.rate ? 4 : 1);
      if (kind === "full") s.nextFull = Date.now() + delay; else s.nextLight = Date.now() + delay;
      if (e.net) offline = !navigator.onLine || offline;
    } finally { s.busy = false; paint(); }
  }

  let lastGradeLookup = 0;
  function tick() {
    paint();
    if (document.hidden || !navigator.onLine) return;
    if (window.PBP) window.PBP.tick(); // live play-by-play on an open game page
    if (window.Tracker && Date.now() - lastGradeLookup > 10 * 60e3) { lastGradeLookup = Date.now(); window.Tracker.gradeMissing((LL) => (D.getLeague(LL) || {}).games || [], getSoft, 3).then((ch) => { if (ch && window.App && /\/(picks|proof|brief|odds|team)/.test(location.hash)) window.App.render(); }); }
    offline = false;
    const now = Date.now(), A = active();
    for (const L of LEAGUES) {
      const s = st[L]; if (s.busy) continue;
      if (now >= s.nextFull) { run(L, "full"); continue; }
      if (L === A && now >= s.nextLight && D.getLeague(L) && D.getLeague(L).games.length) run(L, "light");
    }
  }
  const ago = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
  function status(L) {
    L = L || active(); const m = D.state.meta[L] || {}, s = st[L], now = Date.now();
    const age = m.fetchedAt ? now - new Date(m.fetchedAt) : null;
    const lg = D.getLeague(L); const inSeason = lg && lg.games.length;
    let level = "ok", label;
    if (!navigator.onLine && !(lg && (Object.keys(lg.teams || {}).length || (lg.games || []).length))) { level = "warn"; label = "Offline — no data available"; }
    else if (!navigator.onLine) { level = "quiet"; label = "Updated " + ago(age); }
    else if (s.lastError && s.failures && !(lg && (Object.keys(lg.teams || {}).length || (lg.games || []).length))) { level = "warn"; label = "Update failed (" + s.lastError + "), retrying " + (Math.max(0, Math.round((Math.min(s.nextLight || Infinity, s.nextFull || Infinity) - now) / 1000))) + " s"; }
    else if (s.lastError && s.failures) { level = "quiet"; label = "Updated " + ago(age); } // v25.2.3: good saved data is showing, so a failed background refresh stays quiet
    else if (m.src === "live") label = "Live · updated " + ago(age);
    else if (m.src === "cache") label = "Cached · from " + ago(age) + " (refreshing…)";
    else label = "Snapshot · built " + ago(age) + (document.hidden ? "" : " (refreshing…)");
    if (inSeason && age > 6 * 3600e3 && level === "ok" && m.src !== "live") level = "stale";
    const next = Math.min(s.nextLight || Infinity, s.nextFull || Infinity);
    return { league: L, src: m.src, fetchedAt: m.fetchedAt, level, label, nextInSec: isFinite(next) ? Math.max(0, Math.round((next - now) / 1000)) : null, failures: s.failures, updates: s.updates, callsLastHour: calls.filter((t) => now - t < 3600e3).length, test: TEST, paused: document.hidden };
  }
  function paint() {
    calls = calls.filter((t) => Date.now() - t < 3600e3);
    const el = document.getElementById("autoStatus"); if (!el) return;
    const s = status();
    const color = s.level === "ok" ? "var(--accent)" : s.level === "stale" ? "var(--gold)" : "var(--neg)";
    el.className = "status " + s.level;
    el.innerHTML = '<span class="dotc" style="color:' + color + '">●</span> <span class="stl">' + s.label + (TEST ? ' · <b>TEST MODE</b>' : '') + '</span>';
    el.title = "League " + s.league + (s.nextInSec != null && navigator.onLine ? " · next check in " + (s.nextInSec < 90 ? s.nextInSec + " s" : Math.round(s.nextInSec / 60) + " min") : "") + " · " + s.callsLastHour + " calls in the last hour · free live feed · Source: " + (s.src || "-") + " · data time " + (s.fetchedAt ? new Date(s.fetchedAt).toLocaleString() : "-") + " · updates this session: " + s.updates;
  }
  function start() {
    // first run: full refresh for the viewed league soon after load if its data is older than the full interval
    const now = Date.now();
    for (const L of LEAGUES) {
      const m = D.state.meta[L] || {}; const age = m.fetchedAt ? now - new Date(m.fetchedAt) : Infinity;
      st[L].nextFull = L === active() ? (age > P.full ? now + 1500 : now + P.full - age) : now + (age > P.otherFull ? 20e3 + LEAGUES.indexOf(L) * 15e3 : P.otherFull - age);
      st[L].nextLight = now + 3000;
    }
    clearInterval(timer); timer = setInterval(tick, TEST ? 2000 : 5000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
    window.addEventListener("online", () => { offline = false; for (const L of LEAGUES) st[L].nextLight = 0; tick(); });
    window.addEventListener("offline", () => { offline = true; paint(); });
    window.addEventListener("hashchange", () => setTimeout(paint, 50));
    paint();
  }
  window.AutoUpdate = { start, status, paint, refreshNow: (L) => run(L || active(), "full"), lineHistory, policy: P };
})();
