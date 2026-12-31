// ============================================================================
// UI  —  renders views from DataLayer + Model. No data logic lives here.
// Routes: #/<LEAGUE>/<view>[/<id>[/<tab>]]
// ============================================================================
(function () {
  const D = window.DataLayer, M = window.Model;
  const LEAGUES = ["NFL", "NBA", "MLB", "NHL"];
  const TABS = [["odds", "Odds"], ["picks", "Picks"], ["props", "Props"], ["standings", "Standings"], ["rankings", "Rankings"], ["advanced", "Advanced Metrics"], ["trends", "Trends & Insights"], ["records", "Records"]];
  function gamesViewEarly() {
    try { const s = localStorage.getItem("edgeline.gamesView.v1"); if (s === "cards" || s === "list" || s === "signals") return s; } catch (e) {}
    return window.matchMedia && window.matchMedia("(max-width:600px)").matches ? "list" : "cards";
  }
  const ui = { market: "spread", dates: {}, standMode: "spread", pickMarket: "all", pickSort: "score", minStars: 1, propGame: "all", propType: "all", propStars: 1, propPlayer: null, dayAll: null, rankMode: "power", standAll: false, pickLimit: 8, propLimit: 16, ppLimit: 8, ppType: "all", gview: gamesViewEarly(), lmMarket: "spread", pbpMode: "key", pbpLimit: 40, trTeam: "all", trMkt: "all", trDim: "all", trHeld: false, trLimit: 30, pfTier: "recommended", pfSport: "all", pfMarket: "all", pfLimit: 25, pfSplit: { recommended: "sport", locks: "sport", allPicks: "sport" } };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const BT = { derived: "Derived: simple math on real data (for example per-game averages).", model: "Model estimate from EdgeLine's own model, not a fact or a guarantee.", unavailable: "Not available in the free data sources." };
  const B = (src) => src === "real" ? "" : src === "unavailable" ? `<span class="badge na" data-tip="${BT.unavailable}" tabindex="0">not used</span>` : `<span class="badge ${src}" data-tip="${BT[src] || ""}" tabindex="0">${src}</span>`;
  const NA = (why) => `<span class="na-d" data-tip="${esc(why || "Not in the free data sources")}" tabindex="0">–</span>`;
  const POS = (p) => p ? (/^[A-Z]$/.test(p) || p === "OT" ? `<span class="pos" data-pos="${esc(p)}">${esc(p)}</span>` : esc(p)) : "";
  const odds = (n) => n == null ? "—" : (n > 0 ? "+" + n : String(n));
  const oddsS = (n) => n == null ? "" : (n > 0 ? "+" + n : String(n));
  const ln = (n) => n == null ? "—" : (n > 0 ? "+" + n : n === 0 ? "PK" : String(n));
  const pct = (x, d = 0) => x == null || isNaN(x) ? "—" : (x * 100).toFixed(d) + "%";
  // Header/card record: W-L only (drops the NHL standings-points suffix like ", 44 PTS").
  const recWL = (x) => String(x || "").replace(/,\s*-?\d+\s*PTS\b/i, "");
  // v7: the team's win-loss record for a game row. ESPN game records use "total" (NFL/NBA/MLB) or "ytd" (NHL).
  // Always the W-L (or W-L-OTL) record, never a score or standings points.
  const gRec = (g, side, t) => recWL((g[side].records && (g[side].records.total || g[side].records.ytd)) || (t && t.rec.overall) || "—");
  const f1 = (x) => x == null || isNaN(x) ? "—" : (Math.round(Number(x) * 10) / 10).toFixed(1); // v25.3.6: round to 1 decimal
  const rec = (a) => a ? a[0] + "-" + a[1] + (a[2] ? "-" + a[2] : "") : "—";
  const rpct = (a) => a && a[0] + a[1] ? a[0] / (a[0] + a[1]) : null;
  const stars = (n) => `<span class="stars conf" data-tip="Confidence: how strongly our model's reasons agree on this pick, from 1 to 5 stars." tabindex="0"><span class="conf-k">Confidence</span>${"★".repeat(n)}<span class="off">${"★".repeat(5 - n)}</span></span>`;
  // v24.4: a prop with no posted sportsbook price can be at most 3 stars.
  const propStars = (p) => p && p.priceSrc !== "real" ? Math.min(3, p.stars) : p.stars;
  const dots = (arr) => arr && arr.length ? arr.map((r) => `<span class="dot ${r}">${r}</span>`).join("") : NA("Recent results not in snapshot for this team");
  const dkey = (iso) => { const d = new Date(iso); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dlabel = (k) => new Date(k + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const tlabel = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const spreadName = (L) => L === "NHL" ? "Puck Line" : L === "MLB" ? "Run Line" : "Spread";
  const logo = (t) => t && t.logo ? `<img src="${t.logo}" alt="" loading="lazy" onerror="this.style.display='none'">` : "";
  const teamLink = (L, t, extra = "") => t ? `<a class="team" href="#/${L}/team/${t.id}">${logo(t)}<span>${esc(t.abbr)}</span>${extra}</a>` : "—";
  const evFmt = (e) => e == null ? "—" : `<span class="${e >= 0 ? "up" : "down"}">${e >= 0 ? "+" : ""}${(e * 100).toFixed(1)}%</span>`;

  // v9: compact date for every game ("Thu 12/17") and a short M/D
  // v9: totals and margins from the rounded scores we show, so the numbers on screen always add up
  const r1n = (x) => Math.round(x * 10) / 10;
  const rTot = (pr) => r1n(r1n(pr.projAway) + r1n(pr.projHome));
  const rMar = (pr) => r1n(r1n(pr.projHome) - r1n(pr.projAway));
  const dshort = (iso) => { const d = new Date(iso); return d.toLocaleDateString(undefined, { weekday: "short" }) + " " + (d.getMonth() + 1) + "/" + d.getDate(); };
  const mdy = (iso) => { const d = new Date(iso); return (d.getMonth() + 1) + "/" + d.getDate() + "/" + String(d.getFullYear()).slice(2); };
  const V = (o, txt) => o && o.src === "real" && txt != null && !/undefined|NaN/.test(String(txt)) ? txt : ""; // v23.2: blank when not real
  const SB = (L) => "";
  let route = { L: "NFL", view: "odds", id: null, tab: null };

  let lastLeague = "NFL";
  function parseRoute() {
    const p = location.hash.replace(/^#\/?/, "").split("/");
    if (p[0] === "sources") { route = { L: lastLeague || "NFL", view: "sources", id: null, tab: null }; return; } // v14
    if (!p[0] || p[0] === "today") { route = { L: lastLeague || "NFL", view: "today", id: null, tab: null }; return; } // v23.4: Today hub is the homepage
    if (p[0] === "proof") { route = { L: lastLeague || "NFL", view: "proof", id: null, tab: null }; return; }
    if (LEAGUES.includes(p[0])) lastLeague = p[0];
    route = { L: LEAGUES.includes(p[0]) ? p[0] : "NFL", view: p[1] || "odds", id: p[2] || null, tab: p[3] || null };
  }
  const go = (h) => { location.hash = h; };

  // ---------- analysis glue: builds the Model input from DataLayer ----------
  const acache = {};
  function teamInput(L, t, g, side) {
    const r = t.rec; let l10 = r.l10Pct, l10src = "L10", l10W = null, l10N = null;
    if (l10 != null) { const q = D.recParse(r.l10); if (q) { l10W = q.w; l10N = q.w + q.l + q.t; } }
    if (l10 == null && g && g.last5 && g.last5[side] && g.last5[side].length) { const a = g.last5[side]; l10W = a.filter((x) => x.result === "W").length; l10N = a.length; l10 = l10W / a.length; l10src = "L5"; }
    // v9: counts and records are passed for the wording only (the model math still uses the same percentages)
    return { l10W, l10N, homeRec: r.home ? recWL(r.home) : null, roadRec: r.road ? recWL(r.road) : null, abbr: t.abbr, winPct: r.pct, homePct: r.homePct, roadPct: r.roadPct, l10Pct: l10, l10src, pfpg: r.pfpg, papg: r.papg, diffpg: r.diffpg };
  }
  function analyze(L, g) {
    if (acache[g.id]) return acache[g.id];
    const th = D.getTeam(L, g.home.id), ta = D.getTeam(L, g.away.id);
    if (!th || !ta) return (acache[g.id] = null);
    const tbH = D.getTeamBetting(L, th), tbA = D.getTeamBetting(L, ta), NB = { ats: {}, ou: {} }, mk = D.getGameMarket(L, g);
    const pub = mk.public || { spread: {}, ml: {}, total: {} }, gap = (a, b) => a - b;
    const sideBy = (money, tix, hi, lo) => gap(money, tix) >= 10 ? hi : gap(money, tix) <= -10 ? lo : "";
    const wx = D.getWeather(L, g);
    const inp = {
      league: L, home: teamInput(L, th, g, "home"), away: teamInput(L, ta, g, "away"), market: g.odds || null,
      weather: wx.src === "real" ? wx : null,
      injuries: g.injuries ? { home: g.injuries.home.length, away: g.injuries.away.length } : null,
      rest: { home: D.getRest(L, g, "home")?.days ?? null, away: D.getRest(L, g, "away")?.days ?? null },
      sample: { atsHomePct: rpct((tbH.ats ? tbH : NB).ats.overall), atsAwayPct: rpct((tbA.ats ? tbA : NB).ats.overall), ouHomeOverPct: rpct((tbH.ats ? tbH : NB).ou.overall), ouAwayOverPct: rpct((tbA.ats ? tbA : NB).ou.overall),
        situationalHomePct: rpct((tbH.ats ? tbH : NB).ats.home), situationalAwayPct: rpct((tbA.ats ? tbA : NB).ats.road), situationalHomeRec: (tbH.ats ? tbH : NB).ats.home ? rec((tbH.ats ? tbH : NB).ats.home) : null, atsHomeRec: (tbH.ats ? tbH : NB).ats.overall ? rec((tbH.ats ? tbH : NB).ats.overall) : null, atsAwayRec: (tbA.ats ? tbA : NB).ats.overall ? rec((tbA.ats ? tbA : NB).ats.overall) : null, situationalAwayRec: (tbA.ats ? tbA : NB).ats.road ? rec((tbA.ats ? tbA : NB).ats.road) : null,
        sharpSpreadSide: sideBy(pub.spread.homeMoney, pub.spread.homeTickets, "home", "away"), sharpMlSide: sideBy(pub.ml.homeMoney, pub.ml.homeTickets, "home", "away"),
        sharpTotalSide: sideBy(pub.total.overMoney, pub.total.overTickets, "over", "under") },
    };
    inp.src = { atsTrend: D.betModelSrc(L), situational: D.betModelSrc(L), ouTrend: D.betModelSrc(L) }; // v23.2: display data changed, model inputs unchanged
    if (L === "NFL") { const kn = D.getKeyNumbers(); if (kn && kn.src === "real" && kn.NFLmargin) inp.keyPct = kn.NFLmargin; }
    const pr = M.predict(inp);
    const depth = window.PlayerDepth ? window.PlayerDepth.analyzeGame(L, g) : null;
    const picks = g.state === "pre" ? M.scorePicks(inp, pr) : [];
    if (window.PlayerDepth && depth && picks.length) window.PlayerDepth.applyToPicks(picks, depth, g);
    // v12: public betting splits stacking layer (after player depth; core model math unchanged)
    const pb = window.PublicBets && g.state === "pre" ? window.PublicBets.forGame(L, g) : null;
    if (pb && picks.length) window.PublicBets.applyToPicks(picks, pb, g);
    if (picks.length && M.capStarsByValue) M.capStarsByValue(picks); // v23.7: 4-5 stars need Good value
    if (picks.length) useOfficialPicks(L, g, picks); // v23.7: the tracker's saved pick is the official one
    if (g.state === "pre") for (const p of picks) {
      if (p.market !== "total" || p.pulled) continue;
      M.capTotal(p);
      if (p.official) { p.official.recommended = false; p.official.isLock = false; }
    }
    return (acache[g.id] = { th, ta, tbH, tbA, mk, inp, pr, picks, depth, wx, pb });
  }
  // v23.7: once the tracker has saved a game's picks before tip-off, those saved picks (side, line, price,
  // stars, value) are what every page shows for that game, so the page and the official track record agree.
  // Games the tracker has not saved yet keep the live model picks.
  function useOfficialPicks(L, g, picks) {
    const R = window.EDGELINE_LIVE_RECORD; if (!R || !Array.isArray(R.picks)) return;
    for (const p of picks) {
      const r = R.picks.find((x) => x.L === L && String(x.gid) === String(g.id) && x.market === p.market);
      if (!r || r.stars == null) continue;
      const flipped = r.side !== p.side;
      if (flipped && Array.isArray(p.factors)) {
        p.factors = p.factors.map((f) => Object.assign({}, f, { score: -f.score, contribution: -f.contribution }));
        const pros = p.pros || [], cons = p.cons || [];
        p.pros = cons.map((f) => p.factors.find((x) => x.key === f.key) || f).sort((x, y) => y.contribution - x.contribution);
        p.cons = pros.map((f) => p.factors.find((x) => x.key === f.key) || f).sort((x, y) => x.contribution - y.contribution);
      }
      p.side = r.side; p.line = r.line; p.odds = r.odds;
      for (const k of ["prob", "modelProb", "implied", "ev", "conf", "score", "leanStars", "valueCap", "baseStars", "coverage"]) if (r[k] != null) p[k] = r[k];
      p.noEdge = !!r.noEdge;
      if (r.playerDepth) p.playerDepth = r.playerDepth;
      if (r.publicBets) p.publicBets = r.publicBets;
      p.stars = r.stars;
      p.official = { savedAt: r.savedAt, recommended: !!r.recommended, isLock: !!r.isLock, starsBeforeValueCap: r.starsBeforeValueCap ?? null };
      if (r.starsBeforeValueCap != null && r.starsBeforeValueCap > r.stars) { p.starsBeforeValueCap = r.starsBeforeValueCap; p.valueCapped = true; } else { delete p.valueCapped; delete p.starsBeforeValueCap; }
    }
    // v24.0: a pulled saved pick stays shown as the saved pick, marked Pulled, instead of a new pick.
    const PL = Array.isArray(R.pulledPicks) ? R.pulledPicks : [];
    for (const p of picks) {
      const r = PL.find((x) => x.L === L && String(x.gid) === String(g.id) && x.market === p.market);
      if (!r) continue;
      if (r.side !== p.side && Array.isArray(p.factors)) {
        p.factors = p.factors.map((f) => Object.assign({}, f, { score: -f.score, contribution: -f.contribution }));
        const pros = p.pros || [], cons = p.cons || [];
        p.pros = cons.map((f) => p.factors.find((x) => x.key === f.key) || f).sort((x, y) => y.contribution - x.contribution);
        p.cons = pros.map((f) => p.factors.find((x) => x.key === f.key) || f).sort((x, y) => x.contribution - y.contribution);
      }
      p.side = r.side; p.line = r.line; p.odds = r.odds; p.stars = r.stars;
      p.pulled = { reason: r.pulledReason || "", line: r.pulledLine, at: r.pulledAt, recommended: !!r.recommendedBeforePull, inj: !!r.pulledByInjury || /ruled out|injury/i.test(r.pulledReason || "") };
      p.official = { savedAt: r.savedAt, recommended: false, isLock: false, starsBeforeValueCap: null };
    }
  }
  // v25.3.1: why a pick was pulled. Injury first, then a 2+ point line move against us, otherwise the re-check dropped it below recommended.
  function pulledInfo(p) {
    const u = p.pulled && typeof p.pulled === "object" ? p.pulled : {};
    const reason = String(u.reason || p.pulledReason || "");
    const inj = !!u.inj || !!p.pulledByInjury || /ruled out|injur|injured reserve/i.test(reason);
    const line = p.line != null ? Number(p.line) : null, to = u.line != null ? Number(u.line) : p.pulledLine != null ? Number(p.pulledLine) : null;
    const moved = line != null && to != null && isFinite(line) && isFinite(to) ? Math.abs(to - line) : 0;
    const at = u.at || p.pulledAt || null;
    if (inj) {
      let d = reason.replace(/Pulled\s*·\s*/g, "").replace(/^Pulled,\s*key injury:\s*/i, "").replace(/\s*Now \d+ stars?, no longer a recommended pick with good value\.?/i, "").trim();
      d = d.split(/\s*Pulled,\s*key injury:\s*/i)[0].trim();
      d = d.replace(/^./, (c) => c.toUpperCase()).replace(/([^.])$/, "$1.");
      return { tag: "Pulled · Key injury", detail: d, at };
    }
    if (moved >= 2 || (moved === 0 && /line moved/i.test(reason) && p.market !== "moneyline")) {
      const n = moved ? tpFmt(moved) : "";
      return { tag: "Pulled · Line moved" + (n ? " " + n + (n === "1" ? " pt" : " pts") : "") + " against us", detail: to != null && line != null ? "Line moved from " + p.line + " to " + to + " against us." : reason, at };
    }
    if (/price moved/i.test(reason)) return { tag: "Pulled · Price moved against us", detail: reason.replace(/([^.])$/, "$1."), at };
    return { tag: "Pulled · Dropped below recommended", detail: "Pre-game re-check: no longer 4★+ with Good value.", at };
  }
  // v25.3.6: display times in the viewer's own time zone (browser local), not Pacific.
  const LZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch (e) { return undefined; } })();
  const ZMAP = { "America/New_York": "ET", "America/Detroit": "ET", "America/Indiana/Indianapolis": "ET", "America/Kentucky/Louisville": "ET", "America/Toronto": "ET", "America/Chicago": "CT", "America/Indiana/Knox": "CT", "America/Menominee": "CT", "America/Winnipeg": "CT", "America/Denver": "MT", "America/Boise": "MT", "America/Phoenix": "MT", "America/Edmonton": "MT", "America/Los_Angeles": "PT", "America/Vancouver": "PT", "America/Anchorage": "AKT", "America/Juneau": "AKT", "Pacific/Honolulu": "HT" };
  const zAbbr = (d) => { if (LZ && ZMAP[LZ]) return ZMAP[LZ]; try { const p = new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZoneName: "short" }).formatToParts(d || new Date()).find((x) => x.type === "timeZoneName"); return p ? p.value : ""; } catch (e) { return ""; } };
  const lDay = (d) => d.toLocaleDateString("en-US", { weekday: "short" }) + " " + (d.getMonth() + 1) + "/" + d.getDate();
  const lStamp = (d) => lDay(d) + " " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + (zAbbr(d) ? " " + zAbbr(d) : "");
  const pulledWhen = (at) => { if (!at) return ""; const d = new Date(at); if (isNaN(d)) return ""; return " Pulled " + lStamp(d) + "."; };
  const pulledWord = (p) => pulledInfo(p).tag;
  const pulledTag = (p) => p && p.pulled ? '<span class="pulltag">' + esc(pulledWord(p)) + "</span>" : "";
  const pulledNote = (p) => p && p.pulled ? '<div class="pullnote">' + esc(pulledInfo(p).detail) + '<span class="pn-when">' + esc(pulledWhen(pulledInfo(p).at)) + " Not graded.</span></div>" : "";
  // Headline pick for a game: picks with value at the price first, then more stars, then bet score.
  const bestPick = (a) => a.picks.slice().sort((x, y) => (x.noEdge - y.noEdge) || (y.stars - x.stars) || (y.score - x.score))[0];
  function pickLabel(L, g, p, a) {
    if (p.market === "total") return (p.side === "over" ? "Over " : "Under ") + p.line;
    const t = p.side === "home" ? a.th : a.ta;
    return t.abbr + (p.market === "spread" ? " " + ln(p.line) : " ML");
  }


  // ---------- chrome ----------
  const LNAME = { NFL: "Football", NBA: "Basketball", MLB: "Baseball", NHL: "Hockey" };
  const SECTIONS = [["Today", ["today"], "today"], ["Games", ["odds", "game"], "odds"], ["Picks", ["picks"], "picks"], ["Props", ["proppicks", "props", "player"], "proppicks"], ["Proof", ["proof"], "proof"], ["Teams", ["standings", "rankings", "advanced", "team", "brief"], "standings"], ["Trends", ["trends", "records"], "trends"]];
  const SUBNAV = { picks: [["picks", "Best bets"], ["proppicks", "Props board"]], standings: [["standings", "Standings"], ["brief", "My teams"], ["rankings", "Rankings"], ["advanced", "Advanced stats"]], trends: [["trends", "Insights & trends"], ["records", "Records"]] };
  const SUBKEY = { picks: "picks", proppicks: "picks", props: "picks", standings: "standings", rankings: "standings", advanced: "standings", team: "standings", brief: "standings", trends: "trends", records: "trends" };
  function subnav() {
    const k = SUBKEY[route.view]; if (!k) return "";
    let h = `<div class="subnav">` + SUBNAV[k].map(([v, n]) => `<a href="#/${route.L}/${v}" class="${v === route.view ? "on" : ""}">${n}</a>`).join("");
    if (k === "standings") h += `<label class="teampick"><span>Find a team</span><select id="teamJump"><option value="">Choose a team…</option>${teamsOf(route.L).slice().sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<option value="${t.id}" ${route.view === "team" && String(route.id) === String(t.id) ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></label>`;
    return h + `</div>`;
  }
  function renderChrome() {
    const sec = SECTIONS.find((s) => s[1].includes(route.view)) || SECTIONS[0];
    const today = route.view === "today";
    document.body.classList.toggle("today-page", today);
    $("#leagueNav").innerHTML = LEAGUES.map((L) => `<button class="${L === route.L && !today ? "on" : ""}" data-l="${L}" aria-pressed="${L === route.L}"><b>${L}</b><span>${LNAME[L]}</span></button>`).join("");
    $("#leagueNav").querySelectorAll("button").forEach((b) => b.onclick = () => { go("#/" + b.dataset.l + "/" + (route.view === "team" ? "standings" : route.view === "game" || route.view === "today" ? "odds" : route.view === "player" ? "proppicks" : route.view)); if (ui.pb) { ui.pb.all = false; ui.pb.game = "all"; } });
    $("#tabNav").innerHTML = SECTIONS.map(([n, , first]) => `<a href="${first === "today" ? "#/today" : "#/" + route.L + "/" + first}" class="${n === sec[0] ? "on" : ""}">${n}</a>`).join("");
    const gsKeep = document.getElementById("gsearch"); if (gsKeep && gsKeep.parentNode === $("#dataStatus")) gsKeep.remove(); // v25.2.8: keep the search box alive across re-renders
    $("#dataStatus").innerHTML = `<span id="autoStatus" class="status">Loading…</span><button class="btn" id="refreshBtn" title="Fetch the latest data now (free, no key)">↻ Refresh</button>`;
    if (window.EdgeLineSearch && window.EdgeLineSearch.place) window.EdgeLineSearch.place(); // v25.2.8: search lives in the top bar on wider screens
    $("#refreshBtn").onclick = () => { if (window.EdgeLineVersion) window.EdgeLineVersion.onRefresh(route.L); else if (window.AutoUpdate) window.AutoUpdate.refreshNow(route.L); };
    renderStrip();
    const stripEl = document.getElementById("scoreStrip"); if (stripEl && today) { stripEl.hidden = true; }
    document.querySelectorAll("[data-about]").forEach((ab) => ab.onclick = () => { const d = document.getElementById("about"); d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" }); });
  }


  // v13: the saved data can be old (opened from a file, live refresh blocked), so judge each game by the
  // user's own clock. A game is past once ESPN says final, or once its start is further back than a
  // normal game length. A game that started but is still inside that length counts as live.
  const GAME_LEN_H = { NFL: 4.5, NBA: 4, NHL: 4.5, MLB: 5 };
  const srcState = (g) => g.srcState || g.state;
  function clockState(L, g, now) {
    const st = srcState(g);
    if (st === "post") return "post";
    const start = new Date(g.date).getTime();
    if (!isFinite(start)) return st;
    const age = (now == null ? Date.now() : now) - start;
    if (age >= (GAME_LEN_H[L] || 4.5) * 3600e3) return "post";
    if (age >= 0) return "in";
    return st === "in" ? "in" : "pre";
  }
  const isPast = (L, g) => clockState(L, g) === "post";
  function applyClock() {
    const now = Date.now(); let changed = false;
    for (const L of LEAGUES) {
      const lg = D.getLeague(L); if (!lg) continue;
      lg.games = lg.games.map((g) => {
        const src = srcState(g), cs = clockState(L, Object.assign({}, g, { srcState: src }), now);
        if (cs === g.state && g.srcState) return g;
        if (cs === src && !g.srcState) return g;
        changed = true;
        const o = Object.assign({}, g, { srcState: src, srcStatusText: g.srcStatusText != null ? g.srcStatusText : g.statusText, state: cs });
        o.statusText = cs === src ? o.srcStatusText : cs === "in" ? "Live" : "Final";
        return o;
      });
    }
    if (changed) Object.keys(acache).forEach((k) => delete acache[k]);
  }
  const NO_UPCOMING = '<div class="empty noupcoming">No upcoming games in the saved data. Refresh coming.</div>';


  // v13: live and final scores. The score is whatever the loaded data has (saved snapshot, browser cache,
  // or the ESPN refresh that runs every 60 s while a game in this league is live). "as of" is that data's time.
  function scoreAsOf(L) {
    const m = (D.state.meta && D.state.meta[L]) || {};
    const at = m.fetchedAt || D.state.fetchedAt; if (!at) return "";
    const src = m.src === "live" ? "updated live" : m.src === "cache" ? "saved in this browser" : "saved data";
    return '<span class="sc-asof">as of ' + dshort(at) + " " + tlabel(at) + " · " + src + "</span>";
  }
  function scoreBlock(L, g, where) {
    if (g.state !== "in" && g.state !== "post") return "";
    const live = g.state === "in";
    const sc = (sd) => g[sd].score != null && g[sd].score !== "" ? esc(String(g[sd].score)) : "—";
    const tag = live ? '<span class="sc-tag live"><i class="livedot"></i>LIVE</span>' : '<span class="sc-tag final">FINAL</span>';
    // v25.0: live cards, leading score in lime, trailing score dimmed; clock and period in a small pill
    const num = (sd) => g[sd].score != null && g[sd].score !== "" && isFinite(Number(g[sd].score)) ? Number(g[sd].score) : null;
    const na = num("away"), nh = num("home");
    const lead = (sd) => !live || na == null || nh == null || na === nh ? "" : (sd === "away" ? na > nh : nh > na) ? " lead" : " trail";
    const clock = live && g.statusText ? liveClockText(g.statusText) : "";
    // v25.2.4: score line centered in the box, team logos beside each abbreviation: [logo] TEN 10 - 16 LV [logo]
    const lg = (sd) => g[sd] && g[sd].logo ? logo(g[sd]).replace("<img ", '<img class="sc-logo" ') : "";
    return '<div class="scorebox ' + (live ? "live" : "final") + " " + where + '">' + tag
      + '<span class="sc-mid"><span class="sc-line">' + lg("away") + '<b>' + esc(g.away.abbr) + '</b> <span class="sc-n' + lead("away") + '">' + sc("away") + '</span><i>–</i><span class="sc-n' + lead("home") + '">' + sc("home") + '</span> <b>' + esc(g.home.abbr) + "</b>" + lg("home") + "</span>"
      + (clock ? '<span class="sc-status sc-clock">' + esc(clock) + "</span>" : "") + "</span>"
      + (live ? scoreAsOf(L) : "") + "</div>";
  }

  const depthSrcText = (L, d) => L === "MLB" ? (/MLB Stats/.test(d.source || "") ? "probable pitchers, lineups & injuries" : "injuries & team leaders") : L === "NHL" ? "goalies, injuries & team leaders" : "injuries & team leaders";
  // ---------- SCORE STRIP (slim, under the header) ----------
  function syncStripEdges() {
    const wrap = document.querySelector("#scoreStrip .strip-wrap");
    const sc = document.querySelector("#scoreStrip .stripin");
    if (!wrap || !sc) return;
    const max = Math.max(0, sc.scrollWidth - sc.clientWidth);
    const hasL = sc.scrollLeft > 4;
    const hasR = max > 4 && sc.scrollLeft < max - 4;
    wrap.classList.toggle("has-l", hasL);
    wrap.classList.toggle("has-r", hasR);
    const bL = wrap.querySelector(".strip-btn.prev"), bR = wrap.querySelector(".strip-btn.next");
    if (bL) bL.hidden = !hasL;
    if (bR) bR.hidden = !hasR;
  }
  function renderStrip() {
    const el = document.getElementById("scoreStrip"); if (!el) return;
    const L = route.L, lg = D.getLeague(L), now = Date.now();
    const gs = ((lg && lg.games) || []).filter((g) => !isPast(L, g) && (g.state === "in" || (g.state === "pre" && new Date(g.date) - now < 168 * 3600e3)));
    gs.sort((x, y) => (x.state === "in" ? 0 : 1) - (y.state === "in" ? 0 : 1) || new Date(x.date) - new Date(y.date));
    if (!gs.length) { el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false;
    const tm = (g, s) => { const sc = g[s].score; return `<span class="ct">${esc(g[s].abbr)}${g.state === "in" && sc != null ? " <b>" + sc + "</b>" : ""}</span>`; };
    el.innerHTML = `<div class="strip-wrap"><span class="strip-l">${L}</span><button type="button" class="strip-btn prev" aria-label="Scroll games left" hidden>‹</button><div class="stripin" tabindex="0">${gs.slice(0, 32).map((g) => `<a class="chip ${g.state}" href="#/${L}/game/${g.id}/${g.state === "pre" ? "matchup" : "plays"}"><span class="cs">${g.state === "in" ? '<i class="livedot"></i>' + esc(g.statusText) : (dkey(g.date) === dkey(new Date().toISOString()) ? "" : dshort(g.date) + " ") + tlabel(g.date)}</span>${tm(g, "away")}<span class="cat">${g.state === "pre" ? "@" : "·"}</span>${tm(g, "home")}</a>`).join("")}</div><button type="button" class="strip-btn next" aria-label="Scroll games right" hidden>›</button></div>`;
    const sc = el.querySelector(".stripin");
    if (sc) {
      sc.addEventListener("scroll", syncStripEdges, { passive: true });
      sc.addEventListener("wheel", (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && sc.scrollWidth > sc.clientWidth + 4) {
          e.preventDefault();
          sc.scrollBy({ left: e.deltaY * 1.4, behavior: "auto" });
        }
      }, { passive: false });
      const bL = el.querySelector(".strip-btn.prev"), bR = el.querySelector(".strip-btn.next");
      const step = () => Math.max(220, Math.round(sc.clientWidth * 0.65));
      if (bL) bL.onclick = () => sc.scrollBy({ left: -step(), behavior: "smooth" });
      if (bR) bR.onclick = () => sc.scrollBy({ left: step(), behavior: "smooth" });
      requestAnimationFrame(syncStripEdges);
    }
  }

  // ---------- v16: FINAL GAMES (bottom of the homepage, per league) ----------
  // Finished games from the same scoreboard data the rest of the app uses (live refresh, browser cache or
  // saved snapshot). Only games the data marks final, with both scores. Pick results come only from the
  // official tracker record.
  const FIN_ORDER = { spread: 0, moneyline: 1, total: 2 };
  function finalPicksFor(L, gid) {
    const R = window.ProofUI ? window.ProofUI.getRecord() : null;
    if (!R || !R.picks) return [];
    return R.picks.filter((r) => r.L === L && String(r.gid) === String(gid) && r.result !== "V")
      .sort((x, y) => (y.recommended ? 1 : 0) - (x.recommended ? 1 : 0) || (FIN_ORDER[x.market] ?? 9) - (FIN_ORDER[y.market] ?? 9));
  }
  function finalsSection(L) {
    const lg = D.getLeague(L); if (!lg) return "";
    const hasScore = (v) => v != null && v !== "" && isFinite(Number(v));
    const fin = (lg.games || []).filter((g) => srcState(g) === "post" && hasScore(g.home.score) && hasScore(g.away.score) && !/CANCEL|POSTPONE/i.test(g.statusText || ""));
    // Saved-data fallback: a game the saved data hasn't marked final yet, but that the official tracker has
    // already graded from the real final score, is shown with the tracker's final score.
    const R0 = window.ProofUI ? window.ProofUI.getRecord() : null;
    const gradedByGid = {};
    for (const r of ((R0 && R0.picks) || [])) if (r.L === L && r.result && r.result !== "V" && r.homeScore != null && r.awayScore != null) gradedByGid[String(r.gid)] = r;
    const seenIds = new Set(fin.map((g) => String(g.id)));
    for (const g of (lg.games || [])) {
      const r = gradedByGid[String(g.id)];
      if (!r || seenIds.has(String(g.id)) || /CANCEL|POSTPONE/i.test(g.statusText || "")) continue;
      const o = Object.assign({}, g, { home: Object.assign({}, g.home), away: Object.assign({}, g.away), fromTracker: true });
      o.home.score = r.homeScore; o.away.score = r.awayScore;
      o.home.winner = r.homeScore > r.awayScore; o.away.winner = r.awayScore > r.homeScore;
      fin.push(o); seenIds.add(String(g.id));
    }
    if (!fin.length) return "";
    const todayK = dkey(new Date().toISOString());
    const yK = dkey(new Date(Date.now() - 864e5).toISOString());
    let list = fin.filter((g) => { const k = dkey(g.date); return k === todayK || k === yK; });
    let note = "Today and yesterday";
    if (!list.length) {
      const lastK = fin.map((g) => dkey(g.date)).sort().pop();
      list = fin.filter((g) => dkey(g.date) === lastK);
      note = "Most recent finished games";
    }
    list.sort((x, y) => y.date.localeCompare(x.date));
    const days = byDay(list);
    // A game added from the tracker fallback still carries the saved data's pre-game record, so its record is left out.
    const recTxt = (g, sd) => { if (g.fromTracker) return ""; const rc = g[sd].records && (g[sd].records.total || g[sd].records.ytd); return rc ? recWL(rc) : ""; };
    const resWord = (r) => r.result === "W" ? "Win" : r.result === "L" ? "Loss" : r.result === "P" ? "Push" : "Waiting";
    const resCls = (r) => r.result === "W" ? "win" : r.result === "L" ? "loss" : r.result === "P" ? "push" : "wait";
    const teamRow = (g, sd) => {
      const t = g[sd], lgT = lg.teams[t.id] || t, rc = recTxt(g, sd);
      const lost = t.winner === false && (g.home.winner || g.away.winner);
      return '<div class="fin-t' + (lost ? " lost" : "") + '"' + tcStyle(L, lgT) + '>' + logo(lgT)
        + '<span class="fin-name">' + esc(t.short || lgT.short || t.name || t.abbr) + '</span>'
        + '<span class="fin-abbr">' + esc(t.abbr) + '</span>'
        + (rc ? '<span class="fin-rec">' + esc(rc) + '</span>' : '<span class="fin-rec"></span>')
        + '<b class="fin-sc">' + esc(String(t.score)) + '</b></div>';
    };
    const row = (g) => {
      const picks = finalPicksFor(L, g.id);
      const ot = /OT|Shootout|SO\b/i.test(g.statusText || "") ? " OT" : "";
      const pk = picks.length ? '<div class="fin-picks"><span class="fin-pk-k">Our pick' + (picks.length > 1 ? "s" : "") + '</span>'
        + picks.map((r) => '<span class="fin-pk' + (r.recommended ? " rec" : "") + '">'
          + (r.recommended ? '<span class="fin-pk-star" data-tip="Recommended pick: 4+ stars of confidence with Odds: Good price (picks saved before v22 used 3+ stars)" tabindex="0">★</span>' : "")
          + '<b>' + esc(window.ProofUI.plainPick(r)) + '</b>'
          + '<span class="pf-res ' + resCls(r) + '">' + resWord(r) + '</span></span>').join("") + "</div>" : "";
      return '<a class="fin-row" href="#/' + L + '/game/' + g.id + '/plays"><div class="fin-st"><span class="fin-final">Final' + ot + '</span><span class="fin-time">' + tlabel(g.date) + '</span></div>'
        + '<div class="fin-teams">' + teamRow(g, "away") + teamRow(g, "home") + '</div>' + pk + '</a>';
    };
    return '<section class="finals" id="finalGames"><div class="fin-h"><h2>Final games</h2><span class="fin-note">' + note + ' · ' + list.length + ' game' + (list.length === 1 ? '' : 's') + '</span></div>'
      + days.map((d) => '<div class="fin-day">' + dshort(d.k + "T12:00:00") + ' <span>' + d.games.length + ' game' + (d.games.length === 1 ? '' : 's') + '</span></div><div class="fin-grid">' + d.games.map(row).join("") + '</div>').join("")
      + '<p class="fin-foot">★ marks a recommended pick (4+ stars of confidence with Odds: Good price; picks saved before v22 used 3+ stars). Results come from our official track record. <a href="#/' + L + '/proof">See the Proof page ›</a></p></section>';
  }

  // ---------- ODDS BOARD ----------
  function bookCell(L, g, b, mkt, isReal) {
    if (!b || b.unavailable) return NA("No line posted");
    const w = (x) => x;
    if (mkt === "spread") return b.spreadHome == null ? NA() : `<span class="line">${w(ln(-b.spreadHome))} <small>${oddsS(b.spreadOddsAway ?? b.spreadOdds)}</small></span><span class="line">${w(ln(b.spreadHome))} <small>${oddsS(b.spreadOddsHome ?? b.spreadOdds)}</small></span>`;
    if (mkt === "moneyline") return b.mlHome == null ? NA() : `<span class="line">${w(odds(b.mlAway))}</span><span class="line">${w(odds(b.mlHome))}</span>`;
    if (mkt === "total") return b.total == null ? NA() : `<span class="line">${w("o" + b.total)} <small>${oddsS(b.overOdds ?? b.totalOdds)}</small></span><span class="line">${w("u" + b.total)} <small>${oddsS(b.underOdds ?? b.totalOdds)}</small></span>`;
    return `<span class="line">${w(ln(-b.spreadHome))} · ${w("o" + b.total)} · ${w(odds(b.mlAway))}</span><span class="line">${w(ln(b.spreadHome))} · ${w("u" + b.total)} · ${w(odds(b.mlHome))}</span>`;
  }

  function gameCard(L, g, a, opt) {
    opt = opt || {};
    const o = g.odds, best = bestPick(a);
    const isPk = (m, s) => best && best.market === m && best.side === s;
    const off = '<div class="lb off"><b>—</b></div>';
    const lb = (top, bot, pk) => `<div class="lb${pk ? " picked" : ""}"${pk ? ' title="Our pick"' : ""}><b>${top}</b>${bot ? `<small>${bot}</small>` : ""}</div>`;
    const cell = (mkt, side) => {
      if (!o) return off; const aw = side === "away";
      if (mkt === "spread") return o.spreadHome == null ? off : lb(ln(aw ? -o.spreadHome : o.spreadHome), oddsS(aw ? (o.spreadOddsAway ?? o.spreadOdds) : (o.spreadOddsHome ?? o.spreadOdds)), isPk("spread", side));
      if (mkt === "total") return o.total == null ? off : lb((aw ? "o" : "u") + o.total, oddsS(aw ? (o.overOdds ?? o.totalOdds) : (o.underOdds ?? o.totalOdds)), isPk("total", aw ? "over" : "under"));
      const v = aw ? o.mlAway : o.mlHome; return v == null ? off : lb(odds(v), "", isPk("moneyline", side));
    };
    const trow = (side) => { const t = side === "home" ? a.th : a.ta; return `<div class="tm"${tcStyle(L, t)}>${logo(t)}<div class="tmt"><a class="tname" href="#/${L}/team/${t.id}">${esc(t.name)}</a><div class="trec">${esc(gRec(g, side, t))}</div></div></div>${cell("spread", side)}${cell("total", side)}${cell("moneyline", side)}`; };
    const detail = o ? `<details class="more"><summary>All lines & books</summary><div class="inner scroll"><table class="grid"><thead><tr><th>Book</th><th>Lines — ${esc(a.ta.abbr)} (top) · ${esc(a.th.abbr)} (bottom)</th></tr></thead><tbody>
        <tr><td>Opening line</td><td>${bookCell(L, g, { spreadHome: o.open.spreadHome, total: o.open.total, mlHome: o.open.mlHome, mlAway: o.open.mlAway }, "merged", true)}</td></tr>
        <tr><td>Current line</td><td>${bookCell(L, g, o, "merged", true)}</td></tr>
        </tbody></table>
        <p class="note">Opening and current lines are real betting lines. Half, quarter and period lines are not in the free data.</p></div></details>` : "";
    const pickLine = best ? `<div class="gc-pick"><span class="lbl">Our pick</span><b>${esc(pickLabel(L, g, best, a))}</b> ${stars(best.stars)}<span class="muted">${RATING(best)}</span> ${pulledTag(best)}</div>` : g.state === "pre" ? `<div class="gc-pick muted">Pick appears once odds are posted</div>` : (() => { const sv = savedPicksFor(L, g.id); return sv.length ? `<div class="gc-pick"><span class="lbl">Our saved pick</span>${sv.map((r) => "<b>" + esc(r.label) + "</b> " + (r.result ? '<span class="res ' + r.result + '">' + r.result + "</span>" : '<span class="muted">waiting for final</span>')).join(" · ")}<a class="muted" href="#/${L}/proof">Track record ›</a></div>` : `<div class="gc-pick muted">${g.state === "in" ? "In progress" : "Final"} · no saved pick for this game</div>`; })();
    const sb = scoreBlock(L, g, "card");
    return `<article class="gcard${g.state === "in" ? " live" : ""}${g.state === "post" ? " final" : ""}"${opt.first && opt.k ? ` id="day-${opt.k}"` : ""}><div class="gc-top"><span class="gday">${dshort(g.date)}</span><span class="gtime">${g.state === "pre" ? tlabel(g.date) : g.state === "in" ? (sb ? "" : '<i class="livedot"></i>' + esc(g.statusText)) : esc(g.statusText)}</span><span class="muted">${esc(g.broadcast || "")}</span><a class="btn sm" href="#/${L}/game/${g.id}/matchup">Matchup ›</a></div>
      ${sb}<div class="gc-grid"><div class="ch"></div><div class="ch">${spreadName(L)}</div><div class="ch">Total</div><div class="ch">Moneyline</div>${trow("away")}${trow("home")}</div>
      ${pickLine}${window.TrendsUI ? window.TrendsUI.renderCardBadges(L, g, a) : ""}${detail}</article>`;
  }
  // v8: team color accent from ESPN team colors (readable on dark): primary unless too dark, then alternate.
  const lum = (hx) => { if (!/^[0-9a-f]{6}$/i.test(hx || "")) return -1; const c = [0, 2, 4].map((i) => parseInt(hx.substr(i, 2), 16) / 255).map((v) => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4)); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  function teamColor(L, id) {
    const c = window.TEAM_COLORS && window.TEAM_COLORS[L] && window.TEAM_COLORS[L][id]; if (!c) return "";
    const [p, s] = c, lp = lum(p), ls = lum(s);
    const ok = (l) => l > .05 && l < .85;
    if (ok(lp)) return "#" + p;
    if (ok(ls)) return "#" + s;
    if (lp < 0) return "";
    // Neither team color stands out on charcoal: use the alternate if it is white, otherwise lighten the better of the two.
    if (ls >= .85) return "#" + s;
    const base = ls > lp ? s : p;
    return "#" + [0, 2, 4].map((i) => { const v = parseInt(base.substr(i, 2), 16); return Math.round(v + (255 - v) * .5).toString(16).padStart(2, "0"); }).join("");
  }
  const tcStyle = (L, t) => { const c = t && teamColor(L, t.id); return c ? ' style="--tc:' + c + '"' : ""; };
  // Team header cards: readable accent plus the primary and secondary colors for the faint tint.
  const teamHeadStyle = (L, t) => {
    const c = t && teamColor(L, t.id); if (!c) return "";
    const pair = window.TEAM_COLORS[L][t.id], hex = (x) => /^[0-9a-f]{6}$/i.test(x || "") ? "#" + x : c;
    return ' style="--tc:' + c + ";--team1:" + hex(pair[0]) + ";--team2:" + hex(pair[1]) + '"';
  };
  // v8 home rail: top picks for the games in view, a short proof summary, and My teams.
  function railPicks(L, games) {
    const rows = [];
    for (const g of games) { if (g.state !== "pre") continue; const a = analyze(L, g); if (!a) continue; const b = bestPick(a); if (b && !b.pulled && !b.noEdge && b.stars >= 4) rows.push({ g, a, b }); }
    rows.sort((x, y) => y.b.stars - x.b.stars || y.b.score - x.b.score);
    const top = rows.slice(0, 5);
    const body = top.length ? top.map(({ g, a, b }) => '<a class="rp-row" href="#/' + L + '/game/' + g.id + '/prediction"><span class="rp-m">' + esc(a.ta.abbr) + " @ " + esc(a.th.abbr) + '<small>' + dshort(g.date) + " · " + tlabel(g.date) + '</small></span><span class="rp-p"><b>' + esc(pickLabel(L, g, b, a)) + '</b><span class="rp-s">' + stars(b.stars) + " " + RATING(b) + "</span></span></a>").join("")
      : '<p class="rp-empty">No recommended picks (4+ stars with a good price) for these games' + (games.some((g) => g.state === "pre") ? " yet." : ". They have all started or finished.") + "</p>";
    return '<section class="rcard"><div class="rc-h"><h2>Top picks</h2><a href="#/' + L + '/picks">All picks ›</a></div>' + body + "</section>";
  }
  // v9: live record across all four leagues leads; the past-games test is a small secondary line.
  function railProof(L) {
    return window.ProofUI ? window.ProofUI.renderRailSummary(L) : "";
  }
  function railTeams() {
    const list = followedTeams();
    if (!list.length) return '<section class="rcard"><div class="rc-h"><h2>My teams</h2><a href="#/' + route.L + '/brief">Set up ›</a></div><p class="rp-empty">Follow your teams to see their next game and our pick here.</p></section>';
    const now = Date.now(), rows = [];
    for (const { L, t } of list) { const g = D.getLeague(L).games.filter((x) => (x.home.id === t.id || x.away.id === t.id) && (x.state === "in" || x.state === "pre") && !isPast(L, x)).sort((x, y) => x.date.localeCompare(y.date))[0];
      if (!g) { rows.push('<div class="rp-row dim"><span class="rp-m">' + esc(t.abbr) + '<small>' + L + '</small></span><span class="rp-p muted">No game scheduled</span></div>'); continue; }
      const a = analyze(L, g), best = a && g.state === "pre" ? bestPick(a) : null;
      rows.push('<a class="rp-row" href="#/' + L + "/game/" + g.id + "/" + (g.state === "pre" ? "prediction" : "plays") + '"><span class="rp-m">' + esc(g.away.abbr) + " @ " + esc(g.home.abbr) + "<small>" + (g.state === "in" ? "Live" : dshort(g.date) + " · " + tlabel(g.date)) + '</small></span><span class="rp-p">' + (best ? "<b>" + esc(pickLabel(L, g, best, a)) + '</b><span class="rp-s">' + stars(best.stars) + "</span>" : '<span class="muted">' + (g.state === "in" ? "In progress" : "No line yet") + "</span>") + "</span></a>"); }
    return '<section class="rcard"><div class="rc-h"><h2>My teams</h2><a href="#/' + route.L + '/brief">Brief ›</a></div>' + rows.slice(0, 6).join("") + "</section>";
  }
  // v23: search result for a date. Shows every game on that date in this league, finished games included.
  function viewDay(L, k) {
    const lg = D.getLeague(L);
    const games = (lg.games || []).filter((g) => dkey(g.date) === k).sort((x, y) => String(x.date).localeCompare(String(y.date)));
    let h = '<div class="pagebar"><div class="pb-title"><h1>' + L + ' <span>' + dlabel(k) + '</span></h1><p class="sub">' + games.length + " game" + (games.length === 1 ? "" : "s") + ' on this date</p></div><div class="pb-ctrl"><button type="button" class="btn sm" id="dayAllBack">All games ›</button></div></div>';
    if (!games.length) return h + '<div class="empty">No ' + L + ' games on this date.</div>';
    h += '<div class="gcards">';
    for (const g of games) { const a = analyze(L, g); if (a) h += gameCard(L, g, a, {}); }
    return h + "</div>";
  }

  function viewOdds() {
    if (ui.dayAll && ui.dayAll.L === route.L) return viewDay(route.L, ui.dayAll.k);
    const L = route.L, lg = D.getLeague(L);
    if (!lg.games.length) return offseason(L) + finalsSection(L);
    // v13: only live and upcoming games on the homepage / odds board
    const open = lg.games.filter((g) => !isPast(L, g));
    const head0 = '<div class="pagebar"><div class="pb-title"><h1>' + L + ' <span>Games</span></h1><p class="sub"></p></div></div>';
    if (!open.length) return head0 + NO_UPCOMING + finalsSection(L);
    const keys = [...new Set(open.map((g) => dkey(g.date)))];
    const todayK = dkey(new Date().toISOString());
    ui.date = ui.dates[L];
    if (!ui.date || !keys.includes(ui.date)) ui.date = ui.dates[L] = keys.find((k) => k >= todayK) || keys[0];
    const weeks = [...new Set(open.map((g) => g.week))].filter((w) => w != null);
    if (L === "NFL" && (ui.week == null || !weeks.includes(ui.week))) ui.week = weeks[0];
    const games = L === "NFL" ? open.filter((g) => g.week === ui.week) : open.filter((g) => dkey(g.date) === ui.date);
    const days = byDay(games);
    const span = L === "NFL" && days.length ? dlabel(days[0].k) + (days.length > 1 ? " – " + dlabel(days[days.length - 1].k) : "") : "";
    const pills = L === "NFL" ? weeks.map((w) => '<button data-w="' + w + '" class="' + (w === ui.week ? "on" : "") + '">Week ' + w + "</button>").join("") : keys.map((k) => '<button data-d="' + k + '" class="' + (k === ui.date ? "on" : "") + '">' + (k === todayK ? "Today" : dlabel(k)) + "</button>").join("");
    let h = '<div class="pagebar"><div class="pb-title"><h1>' + L + ' <span>' + (L === "NFL" ? "Week " + ui.week : dlabel(ui.date)) + '</span></h1><p class="sub">' + games.length + " game" + (games.length === 1 ? "" : "s") + (span ? " · " + span : "") + '</p></div>'
      + '<div class="pb-ctrl"><div class="dates">' + pills + '</div><div class="seg" id="gvSeg" role="group" aria-label="Games layout">' + [["cards", "Cards"], ["list", "List"], ["signals", "Signals"]].map(([k, n]) => '<button data-k="' + k + '" class="' + (ui.gview === k ? "on" : "") + '">' + n + "</button>").join("") + "</div></div></div>";
    h += (() => { const nx = open.map((g) => new Date(g.date)).sort((x, y) => x - y)[0]; return nx && nx - Date.now() > 14 * 864e5 ? '<div class="warn">The ' + L + " season is on break. The next game on the schedule is " + nx.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + ". Records shown are from the " + lg.seasonYear + " season, and odds appear once sportsbooks post them.</div>" : ""; })();
    let slate = "";
    if (ui.gview === "list") slate = gamesList(L, games);
    else if (ui.gview === "signals") slate = gamesSignals(L, games);
    else {
      if (days.length > 1) slate += '<div class="dayjump"><span class="dj-k">Jump to</span>' + days.map((d) => '<button data-jump="day-' + d.k + '">' + dshort(d.k + "T12:00:00") + " <b>" + d.games.length + "</b></button>").join("") + "</div>";
      slate += '<div class="gcards">';
      let lastK = null;
      for (const g of games) {
        const a = analyze(L, g); if (!a) continue;
        const k = dkey(g.date), first = k !== lastK; lastK = k;
        slate += gameCard(L, g, a, { day: days.length > 1, first, k });
      }
      slate += "</div>";
      if (!games.length) slate += NO_UPCOMING;
    }
    if (L !== "NFL" && games.length < 6) {
      const nk = keys.find((k) => k > ui.date);
      const ng = nk ? open.filter((g) => dkey(g.date) === nk) : [];
      if (ng.length) slate += '<section class="nextup"><div class="nu-h"><h2>Next up · ' + dlabel(nk) + ' <span>' + ng.length + " game" + (ng.length === 1 ? "" : "s") + '</span></h2><button class="btn sm" data-d="' + nk + '">Open day ›</button></div>' + ng.slice(0, 10).map((g) => { const a = analyze(L, g); const b = a ? bestPick(a) : null; const t = (sd) => { const tt = sd === "home" ? (a ? a.th : g.home) : (a ? a.ta : g.away); return '<span class="nu-t"' + tcStyle(L, tt) + ">" + logo(tt) + "<b>" + esc(tt.abbr) + '</b><span class="muted">' + esc(gRec(g, sd, tt)) + "</span></span>"; }; return '<a class="nu-row" href="#/' + L + "/game/" + g.id + '/matchup"><span class="nu-time">' + dshort(g.date) + "<br>" + tlabel(g.date) + '</span><span class="nu-m">' + t("away") + '<i>@</i>' + t("home") + '</span><span class="nu-p">' + (b ? ("<b>" + esc(pickLabel(L, g, b, a)) + "</b> " + stars(b.stars)) : '<span class="muted">No line yet</span>') + "</span></a>"; }).join("") + (ng.length > 10 ? '<p class="note">+' + (ng.length - 10) + " more</p>" : "") + "</section>";
    }
    const fin = finalsSection(L); // v16: finished games at the bottom
    if (ui.gview === "signals") return h + '<div class="slate">' + slate + "</div>" + fin; // v9: Signals uses the full width
    return h + '<div class="home"><div class="slate">' + slate + '</div><aside class="rail">' + railPicks(L, games) + railProof(L) + railTeams() + "</aside></div>" + fin;
  }
  const byDay = (games) => { const out = []; for (const g of games) { const k = dkey(g.date); let grp = out.find((x) => x.k === k); if (!grp) out.push(grp = { k, games: [] }); grp.games.push(g); } return out; };
  const two = (x, y) => `<span class="line">${x}</span><span class="line">${y}</span>`;
  function gamesList(L, games) {
    let h = "";
    for (const grp of byDay(games)) {
      h += `<div class="panel listday"><h3>${dlabel(grp.k)} · ${grp.games.length} game${grp.games.length === 1 ? "" : "s"}</h3><div class="scroll"><table class="grid gl-list"><thead><tr><th>Time</th><th>Matchup</th><th class="c">Open</th><th class="c">${spreadName(L)}</th><th class="c">Total</th><th class="c">Moneyline</th><th>Model pick</th></tr></thead><tbody>`;
      for (const g of grp.games) {
        const a = analyze(L, g); if (!a) continue; const o = g.odds, best = bestPick(a);
        const tr = (s) => { const t = s === "home" ? a.th : a.ta; return `<span class="line lt">${logo(t)}<b>${esc(t.abbr)}</b> <span class="muted">${esc(gRec(g, s, t))}</span></span>`; };
        const sp = (src) => src && src.spreadHome != null ? two(ln(-src.spreadHome), ln(src.spreadHome)) : "—";
        h += `<tr><td class="nowrap">${dshort(g.date)}<br>${g.state === "pre" ? tlabel(g.date) : esc(g.statusText)}<div class="note">${esc(g.broadcast || "")}</div></td><td><a class="rowlink" href="#/${L}/game/${g.id}/matchup">${tr("away")}${tr("home")}</a></td>
          <td class="c muted">${o ? sp(o.open) : "—"}</td><td class="c">${o ? sp(o) : "—"}</td><td class="c">${o && o.total != null ? two("o" + o.total, "u" + o.total) : "—"}</td><td class="c">${o && o.mlHome != null ? two(odds(o.mlAway), odds(o.mlHome)) : "—"}</td>
          <td>${best ? `<b>${esc(pickLabel(L, g, best, a))}</b><div class="stcell">${stars(best.stars)}</div>${pulledTag(best)}` : `<span class="muted">${g.state === "pre" ? "No line yet" : "—"}</span>`}</td></tr>`;
      }
      h += `</tbody></table></div></div>`;
    }
    return h + `<p class="note">Open = the first line posted. Top line = away team, bottom line = home team. Click a matchup for the full breakdown.</p>`;
  }
  const a0Home = () => "home team";
  function gamesSignals(L, games) {
    // v23.4: Signals shows the alive trends plus any Think Twice flag (line moves stay on the Matchup page)
    const rows = games.map((g) => { const a = analyze(L, g); return a ? { L, g, a, best: g.state === "pre" ? bestPick(a) : null } : null; }).filter(Boolean);
    if (!rows.some((r) => r.g.state === "pre")) return '<div class="empty">Signals are for upcoming games. Every game in this view has started or finished.</div>';
    return '<div class="today sigleague">' + signalsList(rows) + "</div>";
  }

  function offseason(L) {
    const lg = D.getLeague(L);
    return `<div class="hero-empty"><h2>${L} is in the offseason</h2><p>No games, lines, picks or props are scheduled right now (data snapshot from ${new Date(D.state.fetchedAt).toLocaleDateString()}). Standings, rankings, stats and records still show the final ${lg.seasonYear} season.</p><div class="btnrow"><a class="btn primary" href="#/${L}/standings">See standings</a><a class="btn" href="#/${L}/rankings">Rankings</a><a class="btn" href="#/${L}/records">Records</a></div></div>`;
  }

  // ---------- PICKS ----------
  // v11: compact factor list. One tight row per factor: name + source tag, weight, slim signal bar.
  // The detail sentence and contribution are kept as a hover/tap tip on the row.
  function factorTable(p, noteOverride) {
    const rows = p.factors.map((f) => {
      const w = Math.min(50, Math.abs(f.score) * 50);
      const src = !f.available ? B("unavailable") : f.src === "real" ? '<span class="badge real">real</span>' : B(f.src);
      const contrib = f.available ? " It moves the pick by " + (f.contribution >= 0 ? "+" : "−") + (Math.abs(f.contribution) * 100).toFixed(1) + "." : "";
      const sig = !f.available ? "not used" : f.score > 0.05 ? "supports this pick" : f.score < -0.05 ? "points against this pick" : "neutral";
      const tip = (f.note ? f.note + " " : "") + "This " + sig + "." + contrib;
      return `<div class="fl-row" data-tip="${esc(tip)}" tabindex="0"><div class="fl-name"><span class="fl-label">${esc(f.label)}</span>${src}</div><div class="fl-w"><small>weight</small>${(f.weight * 100).toFixed(0)}%</div>` +
        `<div class="bar fl-bar" aria-label="${sig}"><span class="mid"></span><i class="${f.score < 0 ? "neg" : ""}" style="${f.score < 0 ? "right:50%" : "left:50%"};width:${w}%"></i></div></div>`;
    }).join("");
    const note = noteOverride ? `<p class="note">${noteOverride}</p>` : `<details class="more fl-how"><summary>How the stars are set</summary><div class="inner note">Each factor gets a weight (how much it counts) and a signal (green bar = supports this pick, red bar = points against it, tick = neutral). Stronger agreement gives more stars: an agreement score of 72 or more is 5 stars, 65 is 4, 60 is 3, 55 is 2, otherwise 1. Stars show our confidence in the pick. Then the odds can cap the stars: a pick can be 4 or 5 stars only when the Odds tag says Good price; Odds: Short price means at most 2 stars. Player depth can then add or remove one star. Missing data counts as neutral. No outside predictions are used. Data coverage ${pct(p.coverage)}.</div></details>`;
    return `<div class="flist"><div class="fl-legend"><span>Green bar = for this pick · red bar = against</span><span>Hover or tap a row for details</span></div>${rows}</div>` + note;
  }
  function reasoning(L, g, p, a) {
    const lab = pickLabel(L, g, p, a);
    const lc = (s) => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s, nd = (s) => String(s).replace(/[.\s]+$/, "");
    const pros = p.pros.slice(0, 3).map((f) => lc(f.label) +  + ": " + nd(f.note));
    const cons = p.cons.slice(0, 3).map((f) => lc(f.label) +  + ": " + nd(f.note));
    const pr = a.pr;
    let txt = `<b>${esc(lab)}</b>: ${p.stars}★ ${RATING(p)}. We project ${esc(a.ta.abbr)} ${f1(pr.projAway)} – ${esc(a.th.abbr)} ${f1(pr.projHome)} (total ${f1(rTot(pr))}). `;
    txt += pros.length ? "Main support: " + esc(pros.join("; ")) + ". " : "No strong supporting factors. ";
    txt += cons.length ? "Against it: " + esc(cons.join("; ")) + "." : "Nothing in the available data argues strongly against it.";
    return `<div class="insight">${txt} <span class="badge model">RULE-BASED EXPLANATION</span></div>`;
  }
  // v12: real public betting splits (replaces the old sample "Money vs tickets"). Hidden when there is no data.
  function moneyTickets(a) {
    const pb = a.pb; if (!pb) return "";
    const bits = [];
    for (const mk of ["spread", "moneyline", "total"]) {
      const m = pb.markets[mk]; if (!m) continue;
      const sides = mk === "total" ? ["over", "under"] : ["away", "home"];
      bits.push("<div><b>" + (mk === "spread" ? "Spread" : mk === "moneyline" ? "Moneyline" : "Total") + ":</b> " + sides.map((sd) => esc((mk === "total" ? (sd === "over" ? "Over" : "Under") : (sd === "home" ? a.th : a.ta).abbr) + " " + (m[sd].bets ?? "") + "% of bets, " + (m[sd].money ?? "") + "% of money")).join(" · ") + "</div>");
    }
    if (!bits.length) return "";
    return '<details class="more mt"><summary>Public betting</summary><div class="inner note">' + bits.join("") + '<div class="muted">' + 'Updated ' + esc(pbTime(pb.updatedAt)) + '</div></div></details>';
  }
  function supportBlock(L, g, a) {
    const r = (side) => D.getRest(L, g, side);
    const o = g.odds || {};
    const spk = a.picks.find((x) => x.market === "spread"), kf = spk && spk.factors.find((f) => f.key === "keyNumber"), keyNoteTxt = kf && kf.available ? kf.note : "";
    const ss = g.seasonSeries;
    return `<div class="three" style="margin-top:8px">
      <div><b>ATS ${SB(L)}</b><div class="kv"><div>${a.ta.abbr} overall / road</div><div>${V(a.tbA, rec(a.tbA.ats.overall) + " / " + rec(a.tbA.ats.road))}</div><div>${a.th.abbr} overall / home</div><div>${V(a.tbH, rec(a.tbH.ats.overall) + " / " + rec(a.tbH.ats.home))}</div><div>Fav / dog (${a.th.abbr})</div><div>${V(a.tbH, rec(a.tbH.ats.fav) + " / " + rec(a.tbH.ats.dog))}</div><div>O/U ${a.ta.abbr} / ${a.th.abbr}</div><div>${V(a.tbA, rec(a.tbA.ou.overall) + " / " + rec(a.tbH.ou.overall))}</div></div></div>
      <div><b>Splits & rest</b><div class="kv"><div>${a.ta.abbr} road SU</div><div>${esc(a.ta.rec.road || "—")}</div><div>${a.th.abbr} home SU</div><div>${esc(a.th.rec.home || "—")}</div><div>Rest (days)</div><div>${r("away") ? r("away").days : "—"} vs ${r("home") ? r("home").days : "—"} ${B("derived")}</div><div>Weather</div><div>${a.wx.indoor ? "Indoor" : a.wx.temp != null ? a.wx.temp + "°F " + esc(a.wx.text || "") : NA()}</div><div>H2H this season</div><div>${ss ? esc(ss.summary) : NA("Head-to-head not in free feed for this league")}</div></div></div>
      <div><b>Line & key number</b><div class="kv"><div>Line move (real)</div><div>${o.open?.spreadHome == null || o.spreadHome == null ? "–" : (o.open.spreadHome === o.spreadHome ? "No change" : "From " + (o.open.spreadHome === 0 ? "pick'em" : esc((o.open.spreadHome < 0 ? a.th : a.ta).abbr) + " " + ln(-Math.abs(o.open.spreadHome))) + " to " + (o.spreadHome === 0 ? "pick'em" : esc((o.spreadHome < 0 ? a.th : a.ta).abbr) + " " + ln(-Math.abs(o.spreadHome))))}</div>${L === "NFL" && keyNoteTxt ? `<div>Key number</div><div>${esc(keyNoteTxt)}</div>` : ""}</div>${moneyTickets(a)}</div>
    </div>`;
  }
  const WORD = (s) => s >= 4 ? "Strong" : s === 3 ? "Solid" : "Pass"; // v25.2.8: 1-2 star picks say Pass (never "Lean")
  const gid = (L, g) => "tg-" + L + "-" + String(g.id).replace(/[^A-Za-z0-9_-]/g, "");
  // One strength signal: stars + word. "No value" when the price takes away the edge.
  const RATING = (p) => WORD(p.stars);
  const gapPts = (p) => ((p.prob - p.implied) * 100).toFixed(1);
  // v9: one plain verdict for value at the price + one plain sentence (replaces "+0.2 pts" / "we say 52% · price needs 52%")
  const gapNum = (p) => (p.prob - p.implied) * 100;
  const VERDICT = (p) => p.prob == null || p.implied == null ? null : (p.noEdge || gapNum(p) <= 0) ? "No value" : gapNum(p) < 1 ? "Fair price" : gapNum(p) < 3 ? "Some value" : "Good value";
  const VCLS = { "Good value": "good", "Some value": "small", "Fair price": "fair", "No value": "none" };
  const VTIP = { "Good value": "Our chance is clearly above what the price needs to break even.", "Some value": "Our chance is a little above what the price needs to break even.", "Fair price": "Our chance is only just above what the price needs, so it is barely worth it.", "No value": "Our chance is not above what the price needs to break even, so it is not worth betting at this price." };
  // v24.4: stars = confidence; the price gets its own "Odds:" tag. Hidden when there is no real price.
  const ODDSW = { "Good value": "Good price", "Some value": "Fair price", "Fair price": "Fair price", "No value": "Short price" };
  const oddsShown = (p) => !!VERDICT(p) && p.odds != null && !(p.priceSrc != null && p.priceSrc !== "real");
  const oddsTip = (p) => { let x = pct(p.prob), y = pct(p.implied); if (x === y) { x = pct(p.prob, 1); y = pct(p.implied, 1); } return "Our model gives this a " + x + " chance; these odds only need " + y + "."; };
  const verdictChip = (p) => { const v = VERDICT(p); return oddsShown(p) ? '<span class="vchip ochip ' + VCLS[v] + '" data-tip="' + esc(oddsTip(p)) + '" tabindex="0"><span class="ok-k">Odds:</span> ' + ODDSW[v] + "</span>" : ""; };
  function valueSentence(p, lab) {
    if (p.prob == null || p.implied == null) return "";
    const v = VERDICT(p); let x = pct(p.prob), y = pct(p.implied); if (x === y) { x = pct(p.prob, 1); y = pct(p.implied, 1); }
    const verb = p.market === "spread" ? "covers" : p.market === "moneyline" ? "wins" : "hits";
    const who = p.market === "moneyline" ? lab.replace(/ ML$/, "") : lab;
    const tail = { "Good value": "the odds are a good price", "Some value": "the odds are a fair price", "Fair price": "the odds are a fair price", "No value": "the odds are a short price" }[v];
    return "We think " + who + " " + verb + " " + x + " of the time. At " + odds(p.odds) + " you need " + y + " to break even, so " + tail + ".";
  }
  const doesWord = (p) => p.market === "spread" ? "covers" : p.market === "moneyline" ? "wins" : "hits";
  // v11: one plain sentence that explains the FINAL stars, naming the real reason they are where they are.
  // The value word describes the price; the stars describe overall confidence. When they differ, say why.
  const starWord = (n) => n + " star" + (n === 1 ? "" : "s");
  // Short plain reason from player depth, e.g. "ATL is missing Jalen Johnson (Out)".
  function depthBecause(p, a) {
    const pd = p.playerDepth || {};
    const d = a && a.depth;
    if (p.market === "total" && d && d.available) {
      const unit = "scoring";
      if (p.side === "under") return "the player matchup points to more " + unit;
      const outs = [];
      for (const sd of [d.away, d.home]) for (const k of (sd && sd.keyOut) || []) if (k.isStar || (k.weight || 0) >= 0.75) outs.push({ abbr: sd.abbr, name: k.name });
      if (outs.length) {
        const teams = [...new Set(outs.map((o) => o.abbr))];
        const names = outs.map((o) => o.name);
        const list = names.length === 1 ? names[0] : names.slice(0, 2).join(" and ") + (names.length > 2 ? ", plus other key players" : "");
        return (teams.length === 1 ? teams[0] + " is missing " : teams.join(" and ") + " are missing ") + list + ", which points to less " + unit;
      }
      return "the player matchup points to less " + unit;
    }
    const sum = String(pd.summary || "").replace(/^Player depth favors [A-Z]{2,4}:\s*/, "").replace(/\.$/, "");
    if (sum && !/^Player depth/.test(sum)) return sum;
    return "player depth points the other way";
  }
  function depthForText(p) {
    const sum = String((p.playerDepth && p.playerDepth.summary) || "").replace(/^Player depth favors [A-Z]{2,4}:\s*/, "").replace(/\.$/, "");
    if (p.market === "total") return p.side === "under" ? "the player matchup points to less scoring" : "the player matchup points to more scoring";
    if (sum && !/^Player depth/.test(sum)) return sum;
    return "the players line up this way";
  }
  // v12: one plain clause per layer that moved the stars.
  const cap1 = (t) => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  function pbForText(p) { const q = p.publicBets || {}; return (q.betsPct != null && q.moneyPct != null) ? "bigger bettors lean " + lab0(p) + ", with " + q.moneyPct + "% of the money vs " + q.betsPct + "% of the bets" : "bigger bettors lean our way"; }
  function pbAgainstText(p) { const q = p.publicBets || {}; return (q.betsPct != null && q.moneyPct != null) ? "the public is clearly against " + lab0(p) + ", with only " + q.betsPct + "% of bets and " + q.moneyPct + "% of money on it" : "the public is clearly against it"; }
  let _lab0 = "";
  const lab0 = () => _lab0;
  function ratingWhy(p, lab, a) {
    const why = ratingWhyBase(p, lab, a);
    if (p && p.totalsCapNote && !p.pulled) return p.totalsCapNote + "." + (why ? " " + why : "");
    return why;
  }
  function ratingWhyBase(p, lab, a) {
    if (p.prob == null || p.implied == null) return "";
    _lab0 = lab;
    const pd = p.playerDepth || {}, qb = p.publicBets || {};
    const dD = pd.ratingDelta || 0;
    const pD = qb.ratingDelta || 0;
    const base = p.baseStars != null ? p.baseStars : (pd.baseStars != null ? pd.baseStars : p.stars);
    const fin = p.stars;
    const v = VERDICT(p);
    const priceCapped = p.leanStars != null && p.leanStars > base;
    const priceTxt = p.noEdge ? "the price is too steep" : v === "Fair price" ? "the odds are only a fair price" : v === "Some value" ? "the odds are only a fair price" : "the price is not good enough";
    const afterDepth = pd.finalStars != null ? pd.finalStars : base + dD;
    // v23.7: the price kept this pick below 4 stars.
    if (p.valueCapped && fin <= 3 && v && v !== "Good value") {
      const raised = dD > 0 || pD > 0;
      const priceWord = v === "Some value" || v === "Fair price" ? "only a fair price" : "a short price";
      return (raised ? "Our reasons are strong" : "Our numbers favor " + lab) + ", but the price is " + priceWord + ", so it stays at " + starWord(fin) + ".";
    }
    // v12 A) Public betting moved the stars (on top of player depth).
    if (false && pD !== 0) { // v24.2: public betting is info only
      const parts = [];
      if (dD < 0) parts.push(depthBecause(p, a));
      if (dD > 0) parts.push("player depth agrees");
      parts.push(pD > 0 ? pbForText(p) : pbAgainstText(p));
      const joined = parts.length > 1 ? parts.slice(0, -1).join(", ") + ", and " + parts[parts.length - 1] : parts[0];
      if (fin === base) return cap1(joined) + ". Those balance out, so it stays at " + starWord(fin) + ".";
      if (fin < base) {
        if (p.noEdge) return "The price is too steep, and " + joined + ", so we lowered it to " + starWord(fin) + ".";
        return "Our reasons had this at " + starWord(base) + ", but " + joined + ", so we lowered it to " + starWord(fin) + ".";
      }
      return cap1(joined) + ", so we raised it from " + starWord(base) + " to " + starWord(fin) + ".";
    }
    // v12 B) Public betting pointed against the pick but could not lower it (already 1 star, or capped).
    const pbAgainstNoMove = qb.direction === "minus" && pD === 0;
    const delta = dD;
    // 1) Player depth lowered the stars: name that, never the price (unless the price also held it down).
    if (delta < 0 && fin < base) {
      let t = "Our reasons had this at " + starWord(base) + ", but " + depthBecause(p, a) + ", so we lowered it to " + starWord(fin) + ".";
      if (p.noEdge) t = "The price is too steep, and " + depthBecause(p, a) + ", so we lowered it to " + starWord(fin) + ".";
      else if (priceCapped) t = "The price is not great, and " + depthBecause(p, a) + ", so it ends up at " + starWord(fin) + ".";
      
      return t;
    }
    // 2) Player depth raised the stars.
    if (delta > 0 && fin > base) {
      let t = "Player depth agrees (" + depthForText(p) + "), so we raised it from " + starWord(base) + " to " + starWord(fin) + ".";
      if ((v === "Some value" || v === "Fair price") && fin >= 4) t = "Player depth agrees, so we raised it to " + starWord(fin) + ", even though the odds are only a fair price.";
      else if (v === "Some value" || v === "Fair price") t = "Player depth agrees (" + depthForText(p) + "), so we raised it from " + starWord(base) + " to " + starWord(fin) + ".";

      return t;
    }
    // 3) The price held the stars down.
    if (p.noEdge) return "Our numbers favor " + lab + ", but the price is too steep" + (priceCapped || p.leanStars > fin ? ", so it gets only " + starWord(fin) : "") + "." + "";
    if (priceCapped) return "Our numbers clearly favor " + lab + ", but " + priceTxt + ", so it gets " + starWord(fin) + "." + "";
    // 4) Good price, but the reasons are only a lean.
    if ((v === "Good value" || v === "Some value") && fin <= 2) { const c = pd.direction === "minus" ? ", and player depth points against it (" + depthBecause(p, a) + ")" : ""; const c2 = ""; return "The odds are " + (v === "Good value" ? "a good price" : "only a fair price") + ", but our numbers only slightly favor " + lab + c + c2 + ", so it gets " + starWord(fin) + "."; }
    // 5) Player depth points against it but could not lower it further.
    if (pd.direction === "minus" && delta === 0) return "Player depth points against this pick (" + depthBecause(p, a) + ")" + "" + ".";
    
    return "";
  }
  function edgeSentence(p, lab) { return esc(valueSentence(p, lab)); }
  function edgeBreakdown(p, a, lab) {
    if (p.prob == null || p.implied == null) return "";
    const pr = a.pr, nudge = (p.prob - p.modelProb) * 100;
const pull = "then pulled 60% of the way back toward 50/50, because a simple season-average model is noisy. No betting odds are used here";
    return '<details class="more edgewhy"><summary>Where our ' + pct(p.prob) + ' comes from</summary><div class="inner"><ol class="steps">' +
      '<li><b>Projected score:</b> ' + esc(a.ta.abbr) + ' ' + f1(pr.projAway) + ' – ' + esc(a.th.abbr) + ' ' + f1(pr.projHome) + '. Built from each team\'s real points scored and allowed per game, home field, home/road records and recent form.</li>' +
      '<li><b>Projection vs the line:</b> that gives ' + esc(lab) + ' about ' + pct(p.modelProb) + ', ' + pull + '.</li>' +
      '<li><b>Other factors:</b> ' + p.pros.length + ' favor this pick, ' + p.cons.length + ' point against it. Together they move it ' + (nudge >= 0 ? "up " : "down ") + Math.abs(nudge).toFixed(1) + ' percentage points, to <b>' + pct(p.prob) + '</b>.</li>' +
      '<li><b>The price:</b> at ' + odds(p.odds) + ' a bet has to win ' + pct(p.implied) + ' of the time just to break even. ' + (p.noEdge ? "Our estimate is not above that, so there is no value." : "Our estimate is " + gapPts(p) + " percentage points above that.") + '</li></ol>' +
      '<p class="note">These are EdgeLine\'s own estimates from a simple rule-based model, not a tested win probability. The Track record on Best bets grades every Solid and Strong pick against real final scores.</p></div></details>';
  }
  const reasonItem = (f, i, neg) => '<li class="rs' + (neg ? " neg" : "") + '"><span class="rn">' + (neg ? "!" : i + 1) + '</span><div class="rb"><div class="rh"><b>' + esc(f.label) + '</b>' + (f.src === "sample" ? "" : f.src === "real" ? '<span class="badge real">real</span>' : B(f.src)) + '</div><div class="rt">' + esc(f.note) + '</div></div></li>';
  function teamPvp(p, a, lab) {
    if (p.prob == null || p.implied == null) return "";
    const edge = (p.prob - p.implied) * 100;
    const eq = pct(p.prob) === pct(p.implied), d1 = eq ? 1 : 0;
    return '<div class="pvp ff-pvp"><div class="pv"><div class="pv-k">Our chance</div><div class="pv-v">' + pct(p.prob, d1) + '</div></div><div class="pv-bar" title="Our chance compared with the chance the betting odds imply"><i style="width:' + (p.prob * 100).toFixed(1) + '%"></i><em style="left:' + (p.implied * 100).toFixed(1) + '%"></em></div><div class="pv right"><div class="pv-k">Needed to break even</div><div class="pv-v">' + pct(p.implied, d1) + '</div></div></div>' +
      edgeBreakdown(p, a, lab);
  }
  const valueBox = (p) => oddsShown(p) ? '<div class="pk-verdict ochip ' + VCLS[VERDICT(p)] + '" data-tip="' + esc(oddsTip(p)) + '" tabindex="0"><div class="pk-vk">Odds</div><div class="pk-vv">' + ODDSW[VERDICT(p)] + "</div></div>" : "";
  function depthChip(p) {
    const pd = p && p.playerDepth;
    if (!pd || pd.direction === "neutral") return "";
    if (pd.ratingDelta > 0 && p.valueCapped) return '<span class="pd-chip plus" data-tip="' + esc(pd.note) + '" tabindex="0">+ Player depth agrees</span>';
    if (pd.ratingDelta > 0) return '<span class="pd-chip plus" data-tip="' + esc(pd.note) + '" tabindex="0">+1★ Boosted by player depth</span>';
    if (pd.ratingDelta < 0) return '<span class="pd-chip minus" data-tip="' + esc(pd.note) + '" tabindex="0">−1★ Lowered by player depth</span>';
    if (pd.direction === "plus") return '<span class="pd-chip plus" data-tip="' + esc(pd.note) + '" tabindex="0">+ Player depth agrees</span>';
    return '<span class="pd-chip minus" data-tip="' + esc(pd.note) + '" tabindex="0">− Player depth caution</span>';
  }
  function pbChip(p) { return ""; } // v24.2: public betting is info only and no longer moves stars

  const pbTime = (iso) => { if (!iso) return ""; const d = new Date(iso); if (isNaN(d)) return ""; return lStamp(d); };
  const pbLine = (x) => x == null ? "" : (+x > 0 ? "+" + (+x) : +x === 0 ? "PK" : String(+x));
  function pbMarketText(L, g, a, mk, m) {
    const sides = mk === "total" ? ["over", "under"] : ["away", "home"];
    const nm = (sd, withLine) => mk === "total" ? (sd === "over" ? "Over " : "Under ") + m[sd].line : (sd === "home" ? a.th : a.ta).abbr + (mk === "spread" && withLine !== false ? " " + pbLine(m[sd].line) : "");
    const [x, y] = sides;
    const bx = m[x].bets, by = m[y].bets, mx = m[x].money, my = m[y].money;
    if (bx == null || by == null) return "";
    const top = bx === by ? null : bx > by ? x : y;
    let t;
    if (!top) t = "Bets are split evenly, " + bx + "% each.";
    else { t = Math.max(bx, by) + "% of bets are on " + nm(top) + (m[top].money != null ? ", and " + m[top].money + "% of the money" : "") + "."; }
    let note = "";
    if (mx != null && my != null) {
      const mTop = mx === my ? null : mx > my ? x : y;
      if (top && mTop && mTop !== top) note = "More bets are on " + nm(top, false) + ", but more money is on " + nm(mTop, false) + ", so bigger bettors lean " + nm(mTop, false) + ".";
      else if (top && mTop === top && Math.abs(m[top].money - m[top].bets) >= 10) note = m[top].money > m[top].bets ? "The money on " + nm(top, false) + " is well ahead of the bets, so bigger bettors lean " + nm(top, false) + " too." : "The money on " + nm(top, false) + " is well behind the bets, so the bigger bets lean toward " + nm(top === x ? y : x, false) + ".";
      else if (!top && mTop) note = "More money is on " + nm(mTop, false) + ", so bigger bettors lean " + nm(mTop, false) + ".";
    }
    return { t, note };
  }
  // v24.2: redesigned Public betting panel (approved mockup). Info only: public betting no longer moves stars.
  const pbFmtLine = (x) => x == null ? "" : x === 0 ? "PK" : (x > 0 ? "+" : "") + x;
  const pbFmtOdds = (x) => x == null ? "" : (x > 0 ? "+" : "") + x;
  const pbAb = (g, sd) => (sd === "home" ? g.home : g.away).abbr;
  function pbOpenedNow(L, g, mk) {
    const o = g.odds, op = o && o.open; if (!op) return "";
    if (mk === "spread") {
      if (op.spreadHome == null || o.spreadHome == null) return "";
      const h = pbAb(g, "home");
      return op.spreadHome === o.spreadHome ? "Opened " + h + " " + pbFmtLine(op.spreadHome) + ", unchanged" : "Opened " + h + " " + pbFmtLine(op.spreadHome) + ", now " + h + " " + pbFmtLine(o.spreadHome);
    }
    if (mk === "total") {
      if (op.total == null || o.total == null) return "";
      return op.total === o.total ? "Opened " + op.total + ", unchanged" : "Opened " + op.total + ", now " + o.total;
    }
    if (op.mlAway == null || o.mlAway == null) return "";
    const w = pbAb(g, "away");
    return op.mlAway === o.mlAway ? "Opened " + w + " " + pbFmtOdds(op.mlAway) + ", unchanged" : "Opened " + w + " " + pbFmtOdds(op.mlAway) + ", now " + w + " " + pbFmtOdds(o.mlAway);
  }
  function pbHeadline(names, A, B) {
    const bMaj = A.bets > B.bets ? "A" : B.bets > A.bets ? "B" : null;
    const mMaj = A.money > B.money ? "A" : B.money > A.money ? "B" : null;
    const nm = (k) => k === "A" ? names[0] : names[1];
    if (bMaj && mMaj && bMaj === mMaj) {
      const S = bMaj === "A" ? A : B;
      if (S.money - S.bets >= 10) return { t: "Bigger bettors on " + nm(bMaj), k: bMaj };
      if (S.bets - S.money >= 10) return { t: "Most bets on " + nm(bMaj) + ", but the money is closer", k: bMaj };
      return { t: "Public and money agree on " + nm(bMaj), k: bMaj };
    }
    if (bMaj && mMaj) return { t: "More bets on " + nm(bMaj) + ", more money on " + nm(mMaj), k: null };
    if (mMaj) return { t: "Bets are split evenly, more money on " + nm(mMaj), k: mMaj };
    if (bMaj) return { t: "More bets on " + nm(bMaj) + ", money is split evenly", k: bMaj };
    return { t: "Bets and money are split evenly", k: null };
  }
  function publicBetsPanel(L, g, a) {
    const pb = a.pb; if (!pb) return "";
    const boxes = [];
    for (const mk of ["spread", "moneyline", "total"]) {
      const m = pb.markets[mk]; if (!m) continue;
      const sides = mk === "total" ? ["over", "under"] : ["away", "home"];
      const A = m[sides[0]], B = m[sides[1]];
      if (!A || !B || A.bets == null || B.bets == null || A.money == null || B.money == null) continue;
      const nm = (sd) => mk === "total" ? (sd === "over" ? "Over " : "Under ") + m[sd].line : (sd === "home" ? a.th : a.ta).abbr + (mk === "spread" ? " " + pbFmtLine(m[sd].line) : " ML");
      const shortNm = (sd) => mk === "total" ? (sd === "over" ? "the Over" : "the Under") : (sd === "home" ? a.th : a.ta).abbr;
      const head = pbHeadline([shortNm(sides[0]), shortNm(sides[1])], A, B);
      const pick = a.picks.find((p) => p.market === mk);
      let pickLine = "";
      if (pick) {
        const lab = pickLabel(L, g, pick, a);
        if (!isRec(pick)) pickLine = '<div class="pbx-pick muted"><b>Our pick: ' + esc(lab) + " (" + pick.stars + '★)</b> <span class="pbx-nr">Not recommended</span></div>';
        else {
          const ps = pick.side === sides[0] ? "A" : "B";
          const rel = head.k ? (head.k === ps ? " Public and money are on our side." : " Public and money are on the other side.") : "";
          pickLine = '<div class="pbx-pick"><b>Our pick: ' + esc(lab) + " (" + pick.stars + "★).</b>" + rel + "</div>";
        }
      }
      const split = (lab, x, y) => '<div class="pbx-bl"><span class="pbx-lab">' + lab + '</span><div class="pbx-bar"><i class="l" style="width:' + x + '%">' + (x >= 15 ? x + "%" : "") + '</i><i class="r" style="width:' + y + '%">' + (y >= 15 ? y + "%" : "") + "</i>" + (x < 15 ? '<b class="pbx-sm l" style="left:calc(' + x + '% + 5px)">' + x + '%</b>' : "") + (y < 15 ? '<b class="pbx-sm r" style="right:calc(' + y + '% + 5px)">' + y + '%</b>' : "") + "</div></div>";
      const on = pbOpenedNow(L, g, mk);
      boxes.push('<div class="pbx"><div class="pbx-top"><b>' + (mk === "spread" ? spreadName(L) : mk === "moneyline" ? "Moneyline" : "Total") + '</b><span class="pbx-tag' + (head.k ? " on" : "") + '">' + esc(head.t) + "</span></div>" +
        '<div class="pbx-sides"><span>' + esc(nm(sides[0])) + "</span><span>" + esc(nm(sides[1])) + "</span></div>" +
        split("Bets", A.bets, B.bets) + split("Money", A.money, B.money) +
        (on ? '<div class="pbx-open">' + esc(on) + "</div>" : "") + pickLine + "</div>");
    }
    if (!boxes.length) return "";
    return '<section class="panel mxp pb-panel pbx-panel"><div class="pbx-h"><h3>Public betting</h3><span>Share of bets and share of money on each side</span></div><div class="pbx-grid">' + boxes.join("") + "</div>" +
      (function () { const uw = upsetWatch(L, g, a); return uw.length ? '<div class="uw-wrap">' + uw.map((u) => '<div class="uw-tag"><b>Upset watch · ' + esc(u.abbr) + '</b> <span>' + esc(u.reason) + ' A watch note, not a pick.</span></div>').join('') + '</div>' : ''; })() +
      (a.pr && a.pr.homeWinProb != null ? '<div class="pbx-chance">Our chance to win: ' + esc(a.ta.abbr) + " " + pct(1 - a.pr.homeWinProb) + " · " + esc(a.th.abbr) + " " + pct(a.pr.homeWinProb) + "</div>" : "") + "</section>";
  }
  // v24.7: Players & props on the game overview. Face strips per team + one dense props grid.
  const HS_SPORT = { NFL: "nfl", NBA: "nba", NHL: "nhl", MLB: "mlb" };
  const ppNorm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b/g, "").replace(/\s+/g, " ").trim();
  const ppInitials = (n) => String(n || "").split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const pp1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  function ppIdIndex(L, g) {
    const byId = {}, byName = {};
    const add = (id, name) => { if (!id || !name) return; byId[String(id)] = 1; const k = ppNorm(name); if (!byName[k]) byName[k] = String(id); };
    for (const sd of ["away", "home"]) {
      for (const l of (g.leaders && g.leaders[sd]) || []) add(l.playerId, l.player);
      for (const i of (g.injuries && g.injuries[sd]) || []) add(i.id, i.name);
      for (const p of (g.probables && g.probables[sd]) || []) add(p.id, p.name);
      for (const p of (g.goalies && g.goalies[sd]) || []) add(p.id, p.name);
    }
    const PP = window.PLAYER_PROPS && window.PLAYER_PROPS.leagues && window.PLAYER_PROPS.leagues[L];
    if (PP && PP.players) for (const [pid, p] of Object.entries(PP.players)) add(pid, p.name);
    return { byName };
  }
  function ppLogByName(L, name, abbr) {
    const PP = window.PLAYER_PROPS && window.PLAYER_PROPS.leagues && window.PLAYER_PROPS.leagues[L];
    if (!PP || !PP.players) return null;
    const k = ppNorm(name);
    for (const [pid, p] of Object.entries(PP.players)) if (ppNorm(p.name) === k && (!abbr || p.team === abbr)) return { pid, log: p };
    return null;
  }
  function ppAvg(log, key) {
    const gs = (log && log.games) || [];
    const vals = gs.map((x) => x.s && x.s[key]).filter((v) => v != null && isFinite(v));
    if (vals.length < 3) return null; // small sample hidden
    return vals.reduce((s, v) => s + v, 0) / vals.length;
  }
  // Returns [{v, t}] lines; empty when the data has nothing real.
  function ppFaceStats(L, g, side, pl) {
    const out = [];
    const pos = String(pl.pos || "").toUpperCase();
    const found = ppLogByName(L, pl.name, pl.abbr);
    const log = found && found.log;
    const addAvg = (key, label) => { const v = ppAvg(log, key); if (v != null) out.push({ v: pp1(v), t: label }); };
    if (L === "NHL" && pos === "G") {
      const gl = ((g.goalies && g.goalies[side]) || []).find((x) => ppNorm(x.name) === ppNorm(pl.name));
      if (gl && gl.gp >= 3) {
        if (gl.svPct != null) out.push({ v: Number(gl.svPct).toFixed(3).replace(/^0/, ""), t: "save pct" });
        if (gl.gaa != null) out.push({ v: Number(gl.gaa).toFixed(2), t: "goals against avg" });
      }
      return out;
    }
    if (log) {
      if (L === "NFL") {
        if (pos === "QB") { addAvg("passYds", "pass yds/game"); addAvg("rushYds", "rush yds/game"); }
        else if (pos === "RB" || pos === "FB") { addAvg("rushYds", "rush yds/game"); addAvg("recYds", "rec yds/game"); }
        else { addAvg("recYds", "rec yds/game"); addAvg("rec", "catches/game"); }
      } else if (L === "NBA") {
        addAvg("pts", "pts/game");
        const rb = ppAvg(log, "reb"), as = ppAvg(log, "ast");
        if (pos === "C" && rb != null) out.push({ v: pp1(rb), t: "reb/game" });
        else if (as != null && (rb == null || as >= rb)) out.push({ v: pp1(as), t: "ast/game" });
        else if (rb != null) out.push({ v: pp1(rb), t: "reb/game" });
      } else if (L === "NHL") {
        addAvg("pts", "pts/game"); addAvg("sog", "shots/game");
      } else if (L === "MLB") {
        const keys = Object.keys(((log.games || [])[0] || {}).s || {});
        for (const k of keys.slice(0, 2)) addAvg(k, k + "/game");
      }
      if (out.length) return out.slice(0, 2);
    }
    // No game log: use the season totals the snapshot lists for team leaders, labeled as season totals.
    const leads = ((g.leaders && g.leaders[side]) || []).filter((l) => ppNorm(l.player) === ppNorm(pl.name));
    const lab = { sacks: "sacks", totalTackles: "tackles", goals: "goals", assists: "assists", points: "points", passingYards: "pass yds", rushingYards: "rush yds", receivingYards: "rec yds" };
    for (const l of leads) {
      if (l.value == null || !lab[l.cat]) continue;
      const perGame = /PerGame$/.test(l.cat);
      out.push({ v: String(Math.round(l.value * 10) / 10), t: lab[l.cat] + (perGame ? "/game" : " · season") });
    }
    if (!out.length && L === "NBA") {
      for (const l of leads) if (l.value != null && /PerGame$/.test(l.cat)) out.push({ v: pp1(l.value), t: String(l.label || "").toLowerCase() + "/game" });
    }
    return out.slice(0, 2);
  }
  function ppFace(L, g, side, pl) {
    const st = pl.status || "Active";
    const cls = /out|injured|doubtful|suspend/i.test(st) ? "o" : /questionable|day-to-day|probable|game time/i.test(st) && !/^active$/i.test(st) ? "q" : "a";
    const id = pl.id;
    const img = id && HS_SPORT[L] ? '<img src="https://a.espncdn.com/i/headshots/' + HS_SPORT[L] + '/players/full/' + esc(id) + '.png" alt="" loading="lazy" onerror="this.remove()">' : "";
    const stats = ppFaceStats(L, g, side, pl);
    return '<a class="plink ppf ' + cls + '" href="' + playerHref(L, pl.name, pl.id) + '">' +
      '<span class="ppf-ph"><span class="ppf-in">' + esc(ppInitials(pl.name)) + '</span>' + img + '</span>' +
      '<b>' + esc(pl.name) + '</b>' +
      '<span class="ppf-pos">' + (pl.pos ? POS(pl.pos) + " · " : "") + '<i>' + esc(st) + '</i></span>' +
      stats.map((s, i) => '<span class="ppf-s' + (i ? " sub" : "") + '"><b>' + esc(s.v) + '</b><small>' + esc(s.t) + '</small></span>').join("") +
      '</a>';
  }
  // v25.0: every player we have real data for on this team, ranked by impact (usage from game logs, team-leader and injury weights).
  function ppRoster(L, g, a, side) {
    const d = a.depth && a.depth[side];
    const t = side === "home" ? a.th : a.ta;
    const idx = ppIdIndex(L, g);
    const list = [], seen = new Map();
    const add = (p) => {
      if (!p || !p.name) return null;
      const k = ppNorm(p.name);
      if (seen.has(k)) { const o = seen.get(k); for (const f of ["id", "pos", "status"]) if (!o[f] && p[f]) o[f] = p[f]; if (p.leader) o.leader = true; if (p.weight != null && o.weight == null) o.weight = p.weight; if (p.goalie) o.goalie = true; return o; }
      const o = { ...p, abbr: t.abbr, id: p.id || idx.byName[k] || null }; seen.set(k, o); list.push(o); return o;
    };
    if (L === "NHL") for (const pg of (g.probables && g.probables[side]) || []) if (pg && pg.name) add({ id: pg.id, name: pg.name, pos: "G", goalie: true });
    for (const s of (d && d.starsActive) || []) add({ name: s.name, pos: s.pos, leader: true });
    for (const l of (g.leaders && g.leaders[side]) || []) if (l.player) add({ id: l.playerId, name: l.player, pos: l.pos, leader: true });
    for (const x of (d && d.keyOut) || []) add({ name: x.name, pos: x.pos, status: x.status, weight: x.weight, leader: !!x.isStar });
    for (const x of (d && d.questionable) || []) add({ name: x.name, pos: x.pos, status: x.status, weight: x.weight, leader: !!x.isStar });
    const injAll = (g.injuries && g.injuries[side]) || [];
    for (const x of injAll) if (x && x.name) add({ id: x.id, name: x.name, pos: x.pos });
    const PP = window.PLAYER_PROPS && window.PLAYER_PROPS.leagues && window.PLAYER_PROPS.leagues[L];
    if (PP && PP.players) for (const [pid, p] of Object.entries(PP.players)) if (p.team === t.abbr) add({ id: pid, name: p.name, pos: p.pos });
    for (const p of list) {
      const inj = injAll.find((x) => ppNorm(x.name) === ppNorm(p.name));
      p.status = inj && inj.status ? inj.status : (p.status || "Active");
      const found = ppLogByName(L, p.name, t.abbr);
      const gs = ((found && found.log && found.log.games) || []).filter((x) => x && x.s);
      const avg = (k) => { const v = gs.map((x) => x.s[k]).filter((v) => v != null && isFinite(v)); return v.length ? v.reduce((s, v) => s + v, 0) / v.length : null; };
      let u = 0;
      if (L === "NBA") { const m = avg("min"), pts = avg("pts"); u = m != null ? m : pts != null ? pts : 0; }
      else if (L === "NFL") { const py = avg("passYds") || 0, ry = avg("rushYds") || 0, cy = avg("recYds") || 0; u = (py + ry + cy) / 8; }
      else if (L === "NHL") { const toi = avg("toi"); u = toi != null ? toi : 0; if (String(p.pos).toUpperCase() === "G") { const gl = ((g.goalies && g.goalies[side]) || []).find((x) => ppNorm(x.name) === ppNorm(p.name)); u = gl && gl.gp ? 20 + Math.min(gl.gp, 30) / 3 : (p.goalie ? 22 : 0); } }
      else { u = gs.length; }
      p.impact = u + (p.leader ? 12 : 0) + (p.weight ? p.weight * 2 : 0) + (p.goalie ? 6 : 0);
      p.games = gs.length;
    }
    const kept = list.filter((p) => p.leader || p.weight != null || p.goalie || p.games > 0 || injAll.some((x) => ppNorm(x.name) === ppNorm(p.name)));
    kept.sort((x, y) => y.impact - x.impact || String(x.name).localeCompare(String(y.name)));
    return kept;
  }
  function ppStrip(L, g, a, side) {
    const t = side === "home" ? a.th : a.ta;
    const list = ppRoster(L, g, a, side);
    if (!list.length) return "";
    const top = list.slice(0, 3), rest = list.slice(3);
    const dd = a.depth && a.depth[side]; const nOut = ((dd && dd.keyOut) || []).length;
    const face = (p) => ppFace(L, g, side, p);
    return '<div class="ppstrip-t"' + tcStyle(L, t) + '><div class="ppstrip-h">' + logo(t) + '<b>' + esc(t.name) + '</b>' + (nOut ? '<span class="pd-cnt">' + nOut + ' out</span>' : '<span class="pd-cnt clean">No one out</span>') + '</div>' +
      '<div class="ppstrip ppgrid3' + (top.length < 3 ? ' n' + top.length : '') + '">' + top.map(face).join("") + '</div>' +
      (rest.length ? '<div class="ppx"><div class="ppx-in"><div class="ppstrip ppgrid3 ppx-rest">' + rest.map(face).join("") + '</div></div></div>' +
        '<button type="button" class="ppmore" data-more="See more (' + rest.length + ')" aria-expanded="false">See more (' + rest.length + ')</button>' : "") +
      '</div>';
  }
  function ppStatusOf(L, g, name) {
    for (const sd of ["away", "home"]) for (const i of (g.injuries && g.injuries[sd]) || []) if (ppNorm(i.name) === ppNorm(name)) return i.status;
    return null;
  }
  function propMinutes(r) {
    const games = ((r.log && r.log.games) || []).slice(0, 10);
    const vals = [];
    for (const g of games) {
      const st = g.s || {};
      const v = st.min != null ? Number(st.min) : st.toi != null ? Number(st.toi) : null;
      if (v != null && isFinite(v)) vals.push(v);
    }
    if (vals.length) return vals.reduce((a, b) => a + b, 0) / vals.length;
    let u = 0, n = 0;
    for (const g of games) {
      const st = g.s || {};
      u += (Number(st.tgt) || 0) + (Number(st.carries) || 0) + (Number(st.passYds) || 0) / 25;
      n++;
    }
    return n ? u / n : 0;
  }
  const propPlayerKey = (r) => String(r.x.pid || (r.log && r.log.name) || "");
  function propKeyPlayers(pk) {
    const byTeam = {};
    for (const r of pk) {
      const t = (r.tm && r.tm.abbr) || "";
      (byTeam[t] = byTeam[t] || []).push(r);
    }
    const key = new Set();
    for (const t of Object.keys(byTeam)) {
      const seen = new Map();
      for (const r of byTeam[t]) { const k = propPlayerKey(r); if (!seen.has(k)) seen.set(k, propMinutes(r)); }
      const ranked = [...seen.entries()].sort((a, b) => b[1] - a[1]);
      ranked.slice(0, 5).forEach(([k]) => key.add(k));
    }
    return key;
  }
  function ppPropsGrid(L, g, a) {
    const pk = sortPropPicks(buildPropPicks(L).filter((r) => String(r.g.id) === String(g.id)));
    if (!pk.length) return '<div class="ppg-h"><h3>Prop lines</h3></div><div class="note">No player prop lines are posted yet for this game. Sportsbooks usually post props a day or two before each game.</div>';
    // v25.2.6: up front, recommended (4★+) first, then 3★ from key players. 1★/2★ only inside See all.
    const mins = (r) => propMinutes(r);
    const key = propKeyPlayers(pk);
    const recs = pk.filter((r) => r.p.stars >= 4 && !r.p.pulled && PropsCore.isRecProp(r));
    const recSet = new Set(recs);
    const threes = pk.filter((r) => r.p.stars === 3 && !r.p.pulled && key.has(propPlayerKey(r))).sort((x, y) => mins(y) - mins(x) || y.p.score - x.p.score);
    const frontPool = recs.concat(threes).slice(0, 10);
    const frontSet = new Set(frontPool);
    const rest = pk.filter((r) => !frontSet.has(r)).sort((x, y) => y.p.stars - x.p.stars || mins(y) - mins(x) || y.p.score - x.p.score);
    const tilesA = frontPool.map((r) => propTile(r, false)).join("");
    const tilesB = rest.map((r) => propTile(r, false)).join("");
    const more = rest.length ? '<div class="ppx"><div class="ppx-in"><div class="ppgrid ppx-rest">' + tilesB + '</div></div></div><div class="ppmore-row"><button type="button" class="ppmore" data-more="See all ' + pk.length + ' lines" aria-expanded="false">See all ' + pk.length + ' lines</button></div>' : "";
    return '<div class="ppg-h"><h3>Prop lines</h3><span>' + pk.length + ' line' + (pk.length === 1 ? "" : "s") + ' · strongest first · line, our projection, stars</span></div><div class="ppgrid" data-front="1" data-pool="' + frontPool.length + '">' + tilesA + '</div>' + more + '<div class="ppg-more"><a href="#/' + L + '/game/' + g.id + '/props">Open the Props tab ›</a></div>';
  }
  function playersPropsSection(L, g, a) {
    const depth = playerDepthPanel(L, g, a, true);
    const strips = [ppStrip(L, g, a, "away"), ppStrip(L, g, a, "home")].filter(Boolean).join("");
    return '<div class="ovsh" id="ov-players"><h2>Players &amp; props</h2><span class="ovsub">Tap a face for the full player page</span></div>' +
      '<section class="panel mxp ppsec">' + depth + (strips ? '<div class="ppstrips">' + strips + '</div>' : "") + ppPropsGrid(L, g, a) + '</section>';
  }
  const ovJump = () => '<nav class="ovjump" aria-label="Overview sections"><a href="javascript:void 0" class="on" data-ov="ov-pick"><span>Pick</span></a><a href="javascript:void 0" data-ov="ov-teams"><span>Teams</span></a><a href="javascript:void 0" data-ov="ov-players"><span>Players &amp; props</span></a></nav>';
  const ovHead = (id, n, title, sub) => '<div class="ovsh" id="' + id + '"><h2>' + title + '</h2>' + (sub ? '<span class="ovsub">' + sub + '</span>' : "") + '</div>';
  // v24.2: Player depth & lineups, styled as one set with Public betting and Trends.
  const pdRole = (r) => r && r.roleNote ? String(r.roleNote).replace(/^starting QB$/, "team's passing leader").replace(/^backup QB$/, "").replace(/^team leader \(.*\)$/, "team leader") : "";
  function pdTopLine(L, g, a, best) {
    const d = a.depth, pd = best && best.playerDepth;
    if (!best || !pd || pd.direction === "neutral") {
      if (d.direction === "home" || d.direction === "away") {
        const fav = d.direction === "home" ? a.th : a.ta, dog = d.direction === "home" ? a.ta : a.th;
        const dogOut = ((d[d.direction === "home" ? "away" : "home"] || {}).keyOut || []).filter((x) => x.isStar);
        return "Injuries and lineups favor " + fav.abbr + (dogOut.length ? ": " + dog.abbr + " is missing " + dogOut[0].name + " (" + dogOut[0].status + ")." : ".");
      }
      return "Injuries and lineups are about even between " + a.ta.abbr + " and " + a.th.abbr + ".";
    }
    const lab = pickLabel(L, g, best, a);
    const moved = pd.finalStars != null && pd.baseStars != null ? pd.finalStars - pd.baseStars : (pd.ratingDelta || 0);
    let head;
    if (pd.direction === "minus") head = moved < 0 ? "Injuries and lineups cost our " + lab + (moved === -1 ? " one star" : " " + (-moved) + " stars") : "Injuries and lineups work against our " + lab;
    else head = moved > 0 ? "Injuries and lineups added " + (moved === 1 ? "one star" : moved + " stars") + " to our " + lab : "Injuries and lineups support our " + lab;
    let why = "";
    const outs = (sd) => (d[sd] && d[sd].keyOut) || [];
    const nm = (x) => x.name + (x.pos ? " (" + x.pos + ")" : "");
    if (best.market === "total") {
      const under = pd.direction === (best.side === "under" ? "plus" : "minus");
      if (under) {
        const off = ["QB", "RB", "WR", "TE", "FB"];
        const parts = [];
        for (const sd of ["away", "home"]) {
          const t = sd === "home" ? a.th : a.ta;
          const list = outs(sd).filter((x) => L === "NFL" ? (x.isStar && off.includes(String(x.pos || "").toUpperCase())) : true);
          if (list.length) parts.push(t.abbr + " is missing " + list.slice(0, 2).map(nm).join(" and "));
        }
        if (parts.length) why = parts.join(", and ");
        else if (L === "NHL") why = "the goalies point to fewer goals";
        else if (L === "MLB") why = "the starting pitchers point to fewer runs";
      } else if (L === "NHL") why = "the goalies point to more goals";
      else if (L === "MLB") why = "the starting pitchers point to more runs";
    } else {
      const pickSide = best.side;
      const hurtSide = pd.direction === "minus" ? pickSide : (pickSide === "home" ? "away" : "home");
      const t = hurtSide === "home" ? a.th : a.ta;
      const list = outs(hurtSide);
      const stars = list.filter((x) => x.isStar);
      const use = (stars.length ? stars : list).slice(0, 2);
      if (use.length) why = t.abbr + " is missing " + use.map(nm).join(" and ") + (list.length > use.length ? " and " + (list.length - use.length) + " more" : "");
    }
    return head + (why ? ": " + why : "") + ".";
  }
  // v24.3: "updated Wed 12/23 9:47 PM PT" from the source's injury timestamp
  const injUpd = (iso) => { if (!iso) return ""; const d = new Date(iso); if (isNaN(d)) return ""; return "updated " + lStamp(d); };
  function playerDepthPanel(L, g, a, compact) {
    const d = a && a.depth;
    if (!d || !d.available) return "";
    const best = bestPick(a);
    const top = pdTopLine(L, g, a, best);
    const pd = best && best.playerDepth;
    const topCls = pd && pd.direction !== "neutral" ? (pd.direction === "plus" ? " plus" : " minus") : "";
    const rank = (p) => {
      const pos = String(p.pos || "").toUpperCase();
      if (L === "NFL" && pos === "QB") return 0;
      if (L === "NHL" && pos === "G") return 0;
      if (p.isStar) return 1;
      return 2;
    };
    const byImp = (x, y) => (rank(x) - rank(y)) || ((y.weight || 0) - (x.weight || 0));
    const row = (p, kind) => {
      const role = pdRole(p);
      const meta = [p.status, role || p.detail, injUpd(p.date)].filter(Boolean).join(" · ");
      return '<div class="pd-row"><span class="pd-sign ' + (kind === "q" ? "neutral" : "minus") + '">' + (kind === "q" ? "?" : "−") + '</span><div class="pd-txt"><b>' + plink(L, p.name) + '</b>' + (p.pos ? ' <span class="pd-pos">' + POS(p.pos) + '</span>' : '') + ' <span class="muted">' + esc(meta) + '</span></div></div>';
    };
    const renderTeam = (sd, t) => {
      const rows = [];
      if (sd.starter && sd.starter.name) {
        const s = sd.starter;
        const stats = L === "NHL"
          ? [s.status, s.svPct != null ? s.svPct.toFixed(3).replace(/^0/, "") + " SV%" : null, s.gaa != null ? s.gaa.toFixed(2) + " GAA" : null, s.wins != null && s.losses != null ? Math.round(s.wins) + "-" + Math.round(s.losses) + (s.otl != null ? "-" + Math.round(s.otl) : "") : null].filter(Boolean).join(" · ")
          : [s.era != null ? s.era.toFixed(2) + " ERA" : null, s.whip != null ? s.whip.toFixed(2) + " WHIP" : null, s.wins != null && s.losses != null ? s.wins + "-" + s.losses : null, s.note].filter(Boolean).join(" · ");
        const tag = L === "MLB" ? ' <span class="pd-starter">Probable starter</span>' : "";
        rows.push('<div class="pd-row pd-top"><span class="pd-sign neutral">' + (L === "NHL" ? "G" : "SP") + '</span><div class="pd-txt"><b>' + esc(L === "NHL" ? "Goalie: " : "Pitcher: ") + plink(L, s.name) + '</b>' + tag + (stats ? ' <span class="muted">' + esc(stats) + '</span>' : '') + '</div></div>');
      }
      if (sd.lineup && sd.lineup.length) {
        const top4 = sd.lineup.slice(0, 4).map((b) => esc(b.name) + (b.ops != null ? " (" + b.ops.toFixed(3).replace(/^0/, "") + " OPS)" : "")).join(", ");
        rows.push('<div class="pd-row pd-top"><span class="pd-sign plus">+</span><div class="pd-txt"><b>Lineup posted (' + sd.lineup.length + ')</b> <span class="muted">' + sd.lineup.slice(0, 4).map((b) => plink(L, b.name) + (b.ops != null ? " (" + b.ops.toFixed(3).replace(/^0/, "") + " OPS)" : "")).join(", ") + '</span></div></div>');
      }
      const ko = (sd.keyOut || []).slice().sort(byImp);
      const qs = (sd.questionable || []).slice().sort(byImp);
      if (ko.length) {
        rows.push('<div class="pd-grp">Out / IR</div>');
        for (const p of ko.slice(0, 5)) rows.push(row(p, "o"));
        if (ko.length > 5) rows.push('<div class="pd-row"><span class="pd-sign minus">−</span><div class="pd-txt muted">+' + (ko.length - 5) + ' more listed out or doubtful</div></div>');
      }
      if (qs.length) {
        rows.push('<div class="pd-grp">Questionable</div>');
        for (const q of qs.slice(0, 3)) rows.push(row(q, "q"));
        if (qs.length > 3) rows.push('<div class="pd-row"><span class="pd-sign neutral">?</span><div class="pd-txt muted">+' + (qs.length - 3) + ' more questionable</div></div>');
      }
      const activeNames = (sd.starsActive || []).filter((x) => x.status === "Active").slice(0, 3).map((x) => plink(L, x.name) + (x.pos ? " (" + esc(x.pos) + ")" : ""));
      if (activeNames.length) rows.push('<div class="pd-row pd-active"><span class="pd-sign plus">+</span><div class="pd-txt"><b>Key leaders active:</b> <span class="muted">' + activeNames.join(", ") + '</span></div></div>');
      if (!rows.length) rows.push('<div class="pd-row"><span class="pd-sign neutral">0</span><div class="pd-txt muted">No key absences reported.</div></div>');
      return '<div class="pd-team pdx-team"' + tcStyle(L, t) + '><div class="pd-th">' + logo(t) + '<b>' + esc(t.name) + '</b>' + ((sd.keyOut || []).length ? '<span class="pd-cnt">' + sd.keyOut.length + ' out</span>' : '<span class="pd-cnt clean">No one out</span>') + '</div>' + rows.join("") + '</div>';
    };
    if (compact) return '<div class="ppdepth"><div class="pbx-h"><h3>Player depth &amp; lineups</h3><span>' + esc(depthSrcText(L, d)) + '</span></div>'
      + '<div class="tg-story pdx-top' + topCls + '">' + esc(top) + '</div></div>';
    return '<section class="panel mxp pd-panel pdx-panel"><div class="pbx-h"><h3>Player depth &amp; lineups</h3><span>' + esc(depthSrcText(L, d)) + '</span></div>'
      + '<div class="tg-story pdx-top' + topCls + '">' + esc(top) + '</div>'
      + '<div class="pd-grid pdx-grid">' + renderTeam(d.away, a.ta) + renderTeam(d.home, a.th) + '</div></section>';
  }

  // ======================= v23.8: facts-first pick explanations =======================
  // Every fact below comes from data already loaded in the app. A fact is only used when it backs the pick's side.
  const FF_SMALL = 4;
  const ffName = (t) => (t && (t.short || (t.name || "").split(" ").pop())) || "";
  const ffRate = (hits, n) => n ? hits / n : 0;
  function ffRec(arr) { if (!Array.isArray(arr)) return null; const [w, l, p] = arr.map((x) => +x || 0); return { w, l, p: p || 0, n: w + l }; }
  function ffScore(hits, n, bonus) { // how striking: how one-sided, how big the sample, plus a bonus for streaks/directness
    if (!n) return 0;
    const r = hits / n;
    return (r - 0.5) * 2 * Math.min(1, Math.sqrt(n / 10)) * 100 + (bonus || 0) - (n < FF_SMALL ? 60 : 0);
  }
  function ffStreak(results, want) { let k = 0; for (const x of results) { if (x === want) k++; else break; } return k; }
  function ffGameFacts(L, g, a, p) {
    const out = [];
    const add = (text, hits, n, bonus, kind) => { if (text && n >= 1) out.push({ text, hits, n, score: ffScore(hits, n, bonus), kind }); };
    const atsWord = L === "NHL" ? "on the puck line" : L === "MLB" ? "on the run line" : "ATS";
    const recTxt = (r) => r.w + "-" + r.l + (r.p ? "-" + r.p : "");
    // v23.9: facts read as "X of N", never as W-L records.
    const ffPoss = (n) => n + (/s$/i.test(n) ? "\u2019" : "\u2019s");
    const ffPush = (psh) => psh ? " (" + psh + " push" + (psh === 1 ? "" : "es") + ")" : "";
    const ffCnt = (hits, r) => hits + " of " + (r.n + (r.p || 0)) + ffPush(r.p || 0);
    // game-by-game logs (NFL) let us use a recent window
    const ffLog = (t, tb) => {
      if (!tb || !Array.isArray(tb.log) || !tb.log.length) return null;
      return tb.log.map((x) => ({ road: /^@/.test(String(x.opp || "")), fav: x.line != null ? +x.line < 0 : null, ats: x.ats, ou: x.ou, su: x.su }));
    };
    // results: array newest-last of "hit"/"miss"/"push"; returns best recent window if as strong as the season split
    const ffWindow = (games, key, wantHit) => {
      if (!games || games.length < 10) return null;
      let best = null;
      for (const N of [10, 15]) {
        if (games.length <= N) continue;
        const w = games.slice(-N);
        let hits = 0, miss = 0, psh = 0;
        for (const x of w) { const v = x[key]; if (v == null || v === "") continue; const hit = wantHit(v); if (hit == null) psh++; else if (hit) hits++; else miss++; }
        const n = hits + miss; if (!n) continue;
        const c = { hits, n, p: psh, N, rate: hits / n };
        if (!best || c.rate > best.rate + 1e-9) best = c;
      }
      return best;
    };
    const sideT = p.side === "home" ? a.th : p.side === "away" ? a.ta : null;
    const oppT = p.side === "home" ? a.ta : p.side === "away" ? a.th : null;
    const tbOf = (t) => { try { const tb = D.getTeamBetting(L, t); return tb && tb.src === "real" ? tb : null; } catch (e) { return null; } };
    const venueOf = (sd) => sd === "home" ? "home" : "road";
    if (p.market === "spread" && sideT) {
      const line = p.line;
      for (const [t, forPick] of [[sideT, true], [oppT, false]]) {
        const tb = tbOf(t); if (!tb || !tb.ats) continue;
        const sd = t === a.th ? "home" : "away";
        const cands = [["overall", tb.ats.overall, ""]];
        cands.push([venueOf(sd), tb.ats[venueOf(sd)], " " + (sd === "home" ? "at home" : "on the road")]);
        const tLine = t === sideT ? line : (line == null ? null : -line);
        if (tLine != null && tLine !== 0) cands.push([tLine < 0 ? "fav" : "dog", tb.ats[tLine < 0 ? "fav" : "dog"], tLine < 0 ? " as favorites" : " as underdogs"]);
        if (tLine != null && tLine !== 0) { const v = tb.ats[venueOf(sd) + (tLine < 0 ? "Fav" : "Dog")]; if (v) cands.push(["vd", v, " " + (sd === "home" ? "at home" : "on the road") + (tLine < 0 ? " as favorites" : " as underdogs")]); }
        const log = ffLog(t, tb);
        for (const [kind, arr, where] of cands) {
          const r = ffRec(arr); if (!r || !r.n) continue;
          let hits = forPick ? r.w : r.l;
          if (hits / r.n < 0.6) continue;
          let recent = null;
          if (log) {
            const sub = log.filter((x) => (kind === "overall" || ((kind === "home" || kind === "road" || kind === "vd") ? (kind === "home" || (kind === "vd" && sd === "home") ? !x.road : x.road) : true)) && ((kind === "fav" || kind === "dog" || kind === "vd") ? x.fav === ((kind === "fav") || (kind === "vd" && tLine < 0)) : true));
            const w = ffWindow(sub, "ats", (v) => v === "P" ? null : forPick ? v === "W" : v === "L");
            if (w && w.rate >= hits / r.n && w.rate >= 0.6) recent = w;
          } else if (kind === "overall" && Array.isArray(tb.ats.last10) && forPick) {
            const l10 = ffRec(tb.ats.last10);
            if (l10 && l10.n && tb.ats.last10.length >= 2 && l10.w / l10.n >= hits / r.n && l10.w / l10.n >= 0.6) recent = { hits: l10.w, n: l10.n, p: l10.p, N: l10.n + l10.p };
          }
          const nm = ffName(t);
          const tail = forPick ? "" : ", so betting against them has paid off";
          if (recent) {
            const cnt = recent.hits + " of their last " + recent.N  + " games" + where + ffPush(recent.p);
            add(forPick ? nm + " have covered in " + cnt : nm + " have failed to cover in " + cnt + tail, recent.hits, recent.n, (where ? 6 : 0) + 3, "ats");
          } else {
            const games = (r.n + (r.p || 0));
            const phrase = hits + " of their " + games  + " games" + where + " this season" + ffPush(r.p || 0);
            add(forPick ? nm + " have covered in " + phrase : nm + " have failed to cover in " + phrase + tail, hits, r.n, where ? 6 : 0, "ats");
          }
        }
      }
    }
    if (p.market === "moneyline" && sideT) {
      for (const [t, forPick] of [[sideT, true], [oppT, false]]) {
        const sd = t === a.th ? "home" : "away";
        const l5 = (g.last5 && g.last5[sd]) || [];
        const res = l5.map((x) => x.result).filter((x) => x === "W" || x === "L");
        if (res.length) {
          const w = res.filter((x) => x === "W").length, hits = forPick ? w : res.length - w;
          if (hits / res.length >= 0.6) add(forPick ? ffName(t) + " won " + hits + " of their own last " + res.length + " games" : ffName(t) + " lost " + hits + " of their own last " + res.length + " games", hits, res.length, 4, "form");
          const st = ffStreak(res, forPick ? "W" : "L");
          if (st >= 3) add(forPick ? ffName(t) + " have won " + st + " straight" : ffName(t) + " have lost " + st + " straight", st, st, 15, "streak");
        }
        const rec = t.rec || {};
        const vr = sd === "home" ? rec.home : rec.road;
        const m = vr && String(vr).match(/^(\d+)-(\d+)(?:-(\d+))?/);
        if (m) { const w = +m[1], l = +m[2], n = w + l, hits = forPick ? w : l; if (n && hits / n >= 0.6) { const ties = m[3] ? +m[3] : 0; const all = n + ties; const where2 = sd === "home" ? " at home" : " on the road"; add(forPick ? ffName(t) + " have won " + w + " of their " + all + " games " + where2 + " this season" + (ties ? " (" + ties + " tie" + (ties === 1 ? "" : "s") + ")" : "") : ffName(t) + " have lost " + l + " of their " + all + " games " + where2 + " this season" + (ties ? " (" + ties + " tie" + (ties === 1 ? "" : "s") + ")" : ""), hits, n, 3, "split"); } }
      }
    }
    if (p.market === "total") {
      const want = p.side;
      for (const t of [a.ta, a.th]) {
        const tb = tbOf(t); if (!tb || !tb.ou) continue;
        const sd = t === a.th ? "home" : "away";
        for (const [arr, where] of [[tb.ou.overall, ""], [tb.ou[venueOf(sd)], sd === "home" ? " at home" : " on the road"]]) {
          const r = ffRec(arr); if (!r || !r.n) continue;
          const hits = want === "over" ? r.w : r.l;
          if (hits / r.n < 0.6) continue;
          const W = want === "over" ? "Over" : "Under";
          const log = ffLog(t, tb);
          let recent = null;
          if (log) {
            const sub = where ? log.filter((x) => sd === "home" ? !x.road : x.road) : log;
            const w = ffWindow(sub, "ou", (v) => v === "P" ? null : want === "over" ? v === "O" : v === "U");
            if (w && w.rate >= hits / r.n && w.rate >= 0.6) recent = w;
          }
          if (recent) add("The " + W + " has hit in " + recent.hits + " of " + ffPoss(ffName(t)).replace(/s'$/, "s'") + " last " + recent.N  + " games" + where + ffPush(recent.p), recent.hits, recent.n, (where ? 5 : 0) + 3, "ou");
          else add("The " + W + " has hit in " + hits + " of " + ffPoss(ffName(t)).replace(/s'$/, "s'") + " " + (r.n + (r.p || 0))  + " games" + where + " this season" + ffPush(r.p || 0), hits, r.n, where ? 5 : 0, "ou");
        }
      }
    }
    // current trends (only trends still holding this season, already filtered by the trends module)
    for (const t of supportTrends(L, g, a, p)) {
      const n = (t.w || 0) + (t.l || 0); if (!n) continue;
      const hits = t.dir === "fail" || t.dir === "loss" ? t.l : t.w;
      if (hits / n < 0.6) continue;
      let txt;
      const tname = t.teamName ? String(t.teamName).split(" ").pop() : t.team;
      const lab = t.label ? " " + t.label : "";
      const since = t.since ? " since " + t.since : "";
      const psh = t.p || 0, N = n + psh;
      const last5 = t.last5 && t.last5.n >= 5 && t.last5.hits != null ? t.last5 : null;
      const useLast = last5 && last5.hits / last5.n >= hits / n && last5.hits / last5.n >= 0.6;
      if (t.market === "OU") {
        const W = t.dir === "over" ? "Over" : "Under";
        txt = useLast ? "The " + W + " has hit in " + last5.hits + " of " + ffPoss(tname) + " last " + last5.n + " games" + lab : "The " + W + " has hit in " + hits + " of " + ffPoss(tname) + " " + N + " games" + lab + since + ffPush(psh);
      } else if (t.market === "ATS") {
        const against = t.dir === "fail";
        txt = useLast ? tname + " have covered in " + (against ? "only " : "") + (against ? last5.n - last5.hits : last5.hits) + " of their last " + last5.n + " games" + lab : tname + " have covered in " + (against ? "only " : "") + hits + " of their " + N + " games" + lab + since + ffPush(psh);
        if (against) txt += ", so betting against them has paid off";
      } else {
        const lost = t.dir === "loss";
        txt = tname + " have " + (lost ? "lost " : "won ") + hits + " of their " + N + " games" + lab + since + ffPush(psh);
      }
      add(txt, hits, n, 2, "trend");
    }
    // vs each other (head-to-head meetings already loaded)
    try {
      const hd = h2hData(L, g, a);
      const rows = (hd && hd.rows) || [];
      if (rows.length >= 2) {
        let hits = 0, n = 0;
        for (const x of rows) {
          if (p.market === "total") { if (!x.ou || x.ou === "Push") continue; n++; if (x.ou.toLowerCase() === p.side) hits++; }
          else if (p.market === "spread") { if (!x.cover || x.cover === "Push") continue; n++; if (x.cover === sideT.abbr) hits++; }
          else { if (x.as == null || x.hs == null || +x.as === +x.hs) continue; n++; const w = +x.hs > +x.as ? x.home : x.away; if (w === sideT.abbr) hits++; }
        }
        if (n >= 2 && hits / n >= 0.6) {
          const what = p.market === "total" ? (p.side === "over" ? "Over" : "Under") + " hit in " : p.market === "spread" ? ffName(sideT) + " covered " : ffName(sideT) + " won ";
          add(what + hits + " of the last " + n + " meetings vs each other", hits, n, 5, "h2h");
        }
      }
    } catch (e) {}
    // rest
    try {
      if (p.market !== "total" && sideT) {
        const rp = D.getRest(L, g, p.side), ro = D.getRest(L, g, p.side === "home" ? "away" : "home");
        if (rp && ro && rp.days != null && ro.days != null && rp.days - ro.days >= 2) add(ffName(sideT) + " have " + rp.days + " days of rest, " + oppT.abbr + " have " + ro.days, 1, 1, 0, "rest"), out[out.length - 1].score = 20 + (rp.days - ro.days) * 3;
      }
    } catch (e) {}
    // injuries / player depth
    const pd = p.playerDepth;
    if (pd && pd.direction === "plus" && pd.summary) add("Injuries and lineups favor this pick: " + String(pd.summary).replace(/^Player depth favors [A-Z]{2,4}:\s*/, "").replace(/^Player depth agrees[^:]*:\s*/i, "").replace(/^Boosted \+1 star:\s*/, "").replace(/\.$/, ""), 1, 1, 0, "depth"), out[out.length - 1].score = 28;
    // public betting
    const qb = p.publicBets;
    if (qb && qb.available && qb.direction === "plus" && qb.moneyPct != null && qb.betsPct != null) { add("More of the money than of the bets is on this pick: " + qb.moneyPct + "% of the money vs " + qb.betsPct + "% of the bets", 1, 1, 0, "public"), out[out.length - 1].score = 18 + Math.min(15, qb.moneyPct - qb.betsPct) / 2; }
    return out.sort((x, y) => y.score - x.score);
  }
  function ffHeadline(facts) {
    if (!facts.length) return null;
    const good = facts.filter((f) => f.n >= FF_SMALL || ["depth", "public", "rest"].includes(f.kind));
    return (good[0] || facts[0]).text;
  }
  // "Why" list: facts first (most striking first), then the model's projection and other model reasons.
  // v23.9: rewrite W-L records in model reasons as "X of N".
  const ffTie = (t) => t ? " (" + t + (t === 1 ? " tie" : " ties") + ")" : "";
  function ffRephraseRecords(t) {
    let s = String(t || "");
    const D1 = "[\\u2011-]";
    s = s.replace(new RegExp("Against the spread this season: ([A-Z]{2,4}) (\\d+)" + D1 + "(\\d+)(?:" + D1 + "(\\d+))?, ([A-Z]{2,4}) (\\d+)" + D1 + "(\\d+)(?:" + D1 + "(\\d+))?", "g"),
      (m, a, w1, l1, p1, b, w2, l2, p2) => { const t1 = +(p1 || 0), t2 = +(p2 || 0); return a + " have covered in " + w1 + " of their " + (+w1 + +l1 + t1) + " games this season" + ffTie(t1) + "; " + b + " have covered in " + w2 + " of their " + (+w2 + +l2 + t2) + " games this season" + ffTie(t2); });
    s = s.replace(new RegExp("Against the spread: ([A-Z]{2,4}) (at home|on the road) (\\d+)" + D1 + "(\\d+)(?:" + D1 + "(\\d+))? \\(\\d+%\\)(?:; ([A-Z]{2,4}) (at home|on the road) (\\d+)" + D1 + "(\\d+)(?:" + D1 + "(\\d+))? \\(\\d+%\\))?", "g"),
      (m, a, wa, w1, l1, p1, b, wb, w2, l2, p2) => { const t1 = +(p1 || 0); let o = a + " have covered in " + w1 + " of their " + (+w1 + +l1 + t1) + " games " + wa + " this season" + ffTie(t1); if (b) { const t2 = +(p2 || 0); o += "; " + b + " have covered in " + w2 + " of their " + (+w2 + +l2 + t2) + " games " + wb + " this season" + ffTie(t2); } return o; });
    s = s.replace(new RegExp("\\b([A-Z]{2,4}) are (\\d+)" + D1 + "(\\d+)(?:(" + D1 + ")(\\d+))? (at home|on the road)", "g"),
      (m, a, w, l, dash, t, where) => { const tt = +(t || 0); return a + " have won " + w + " of their " + (+w + +l + tt) + " games " + where + " this season" + ffTie(tt); });
    return s;
  }
  function ffWhyList(p, facts, a) {
    const seen = new Set();
    const items = [];
    for (const f of facts) { const k = f.text.toLowerCase(); if (!seen.has(k)) { seen.add(k); items.push(f.text); } }
    const model = (p.pros || []).filter((f) => !["playerDepth", "publicBets"].includes(f.key) && ffNoteOk(String(f.note || ""), p) && (!a || ffFormOk(String(f.note || ""), p, a)));
    const proj = model.filter((f) => f.key === "modelEdge");
    const rest = model.filter((f) => f.key !== "modelEdge");
    for (const f of rest.concat(proj)) { const t = String(f.note || "").replace(/\s+$/, ""); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); items.push(/[.!?]$/.test(t) ? t : t + "."); } }
    return items.map(ffRephraseRecords);
  }
  const ffSentence = (t) => /[.!?)]$/.test(t) ? t : t + ".";
  function ffWhyHtml(label, items, cons, open) {
    if (!items.length && !cons.length) return "";
    const li = (t, i, neg) => '<li class="rs' + (neg ? " neg" : "") + '"><span class="rn">' + (neg ? "!" : i + 1) + '</span><div class="rb"><div class="rt ff-rt">' + esc(ffSentence(t)) + "</div></div></li>";
    const body = (items.length ? '<ol class="reasons-list">' + items.map((t, i) => li(t, i, false)).join("") + "</ol>" : "") +
      (cons.length ? '<div class="rs-against">Against this pick</div><ol class="reasons-list">' + cons.slice(0, 4).map((f, i) => li(ffRephraseRecords(String(f.note || f.label || "")), i, true)).join("") + "</ol>" : "");
    return '<details class="more reasons ff-why"' + (open ? " open" : "") + '><summary>Why ' + esc(label) + " · " + items.length + " reason" + (items.length === 1 ? "" : "s") + (cons.length ? ", " + cons.length + " against" : "") + '</summary><div class="inner">' + body + "</div></details>";
  }
  // Drop model notes that quote a different line than the saved pick, or recent-form notes that don't clearly back the picked team.
  function ffNoteOk(t, p) {
    if (p.line != null && p.market !== "moneyline") {
      const shown = Math.abs(+p.line);
      const found = [];
      let m;
      const re = /(?:vs a line of|The line is [A-Z]{2,4}|moved from .+? to(?: [A-Z]{2,4})?)\s*([+-]?\d+(?:\.\d+)?)/g;
      while ((m = re.exec(t))) found.push(Math.abs(+m[1]));
      if (found.some((n) => Math.abs(n - shown) > 0.01)) return false;
    }
    return true;
  }
  function ffFormOk(t, p, a) {
    const m = t.match(/Each team's own last (\d+) games \(not vs each other\): ([A-Z]{2,4}) won (\d+) of (\d+), ([A-Z]{2,4}) won (\d+) of (\d+)/);
    if (!m || p.market === "total") return true;
    const side = p.side === "home" ? a.th.abbr : a.ta.abbr;
    const pick = m[2] === side ? [+m[3], +m[4]] : m[5] === side ? [+m[6], +m[7]] : null;
    const opp = m[2] === side ? [+m[6], +m[7]] : [+m[3], +m[4]];
    if (!pick) return true;
    return pick[0] / pick[1] >= 0.6 && pick[0] / pick[1] > opp[0] / opp[1];
  }
  function ffPropFacts(r) {
    const p = r.p, h = r.h, out = [];
    const over = p.side === "over";
    const word = over ? "Over" : "Under";
    const add = (text, hits, n, bonus, kind) => out.push({ text, hits, n, score: ffScore(hits, n, bonus), kind });
    const cnt = (s) => over ? s.hits : s.n - s.hits;
    const sur = String(r.log.name || "").replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, "").trim().split(" ").slice(-1)[0] || "his";
    if (h.l10 && h.l10.n) { const k = cnt(h.l10); if (k / h.l10.n >= 0.6) add(word + " in " + k + " of " + sur + "'s last " + h.l10.n + " games", k, h.l10.n, 6, "l10"); }
    if (h.l5 && h.l5.n >= 3) { const k = cnt(h.l5); if (k === h.l5.n && h.l5.n >= 4) add(word + " in all " + h.l5.n + " of " + sur + "'s last " + h.l5.n + " games", k, h.l5.n, 14, "streak"); }
    const venue = r.side === "home" ? h.home : h.away;
    if (venue && venue.n >= 3) { const k = cnt(venue); if (k / venue.n >= 0.6) add(word + " in " + k + " of " + sur + "'s " + venue.n + " games " + (r.side === "home" ? "at home" : "on the road") + " this season", k, venue.n, 4, "venue"); }
    if (h.opp && h.opp.n >= 3) { const k = cnt(h.opp); if (k / h.opp.n >= 0.6) add(word + " in " + k + " of " + sur + "'s " + h.opp.n + " games vs " + r.opp.abbr + " this season", k, h.opp.n, 5, "opp"); }
    if (h.season && h.season.n >= 5) { const k = cnt(h.season); if (k / h.season.n >= 0.6) add(word + " in " + k + " of " + sur + "'s " + h.season.n + " games this season", k, h.season.n, 0, "season"); }
    return out.sort((x, y) => y.score - x.score);
  }
  function ffPropWhy(r, facts) {
    const items = facts.map((f) => f.text);
    const hitKey = (t) => { const m = String(t).match(/^(Over|Under) [\d.]+ in (\d+) of (?:the )?(last )?(\d+)/); return m ? (m[3] ? "l" : "s") + m[4] + ":" + (m[1] === "Over" ? +m[2] : +m[4] - +m[2]) : null; };
    const have = new Set(facts.map((f) => { const m = f.text.match(/^(Over|Under) in (\d+) of .*?(last )?(\d+) games/); return m ? (m[3] ? "l" : "s") + m[4] + ":" + m[2] : null; }).filter(Boolean));
    const model = (r.p.pros || []).filter((f) => { const k = hitKey(f.note); if (k && have.has(k)) return false; const m2 = String(f.note || "").match(/^(Over|Under) [\d.]+ in (\d+) of (?:the )?(last )?(\d+)/); if (m2) { const hits = m2[1] === "Over" ? +m2[2] : +m2[4] - +m2[2]; const inv = (m2[3] ? "l" : "s") + m2[4] + ":" + (+m2[4] - hits); if (have.has(inv)) return false; } return true; }).map((f) => String(f.note || "")).filter(Boolean).map((t) => /[.!?]$/.test(t) ? t : t + ".");
    const over = r.p.side === "over";
    const backs = (t) => {
      const lead = t.match(/^(Over|Under) [\d.]+ in /);
      if (lead && (lead[1] === "Over") !== over) return false;
      const m = t.match(/\b(?:over|under)(?: [\d.]+)? in (\d+) of (\d+)/i) ? (() => { const q = t.match(/\b(over|under)(?: [\d.]+)? in (\d+) of (\d+)/i); return [q[0], q[1], q[2], q[3]]; })() : null;
      if (m) { const k = m[1].toLowerCase() === "over" ? +m[2] : +m[3] - +m[2]; const kk = over ? k : +m[3] - k; if (+m[3] < 3 || kk / +m[3] < 0.6) return false; }
      const la = t.match(/^Last 5 avg ([\d.]+) vs season ([\d.]+)/);
      if (la) { if (over ? +la[1] <= r.p.line : +la[1] >= r.p.line) return false; }
      return true;
    };
    return items.concat(model.filter(backs));
  }
  const ffHeadHtml = (txt) => txt ? '<p class="ff-head">' + esc(ffSentence(txt)) + "</p>" : "";

  function pickCard(L, g, p, a, expanded) {
    const why = p.pros[0], vs = p.cons[0];
    const mk = p.market === "spread" ? spreadName(L) : p.market === "moneyline" ? "Moneyline" : "Total";
    const fl = (f) => esc(f.label) + " — " + esc(f.note);
    return `<article class="pick${expanded ? " wide" : ""}"><div class="pk-top"><span>${esc(a.ta.abbr)} @ ${esc(a.th.abbr)} · ${dlabel(dkey(g.date))} ${tlabel(g.date)}</span><a href="#/${L}/game/${g.id}/prediction">Matchup ›</a></div>
      <div class="pk-main"><div><div class="pk-market">${mk}</div><div class="pk-label">${esc(pickLabel(L, g, p, a))} <span class="pk-odds">${odds(p.odds)}</span></div>
        <div class="pk-sub">${stars(p.stars)} <b>${RATING(p)}</b> ${pulledTag(p)} ${depthChip(p)} ${pbChip(p)}</div></div>
        ${valueBox(p)}</div>
      ${pulledNote(p)}
      ${ffHeadHtml(ffHeadline(ffGameFacts(L, g, a, p)))}
      ${ratingWhy(p, pickLabel(L, g, p, a), a) ? '<p class="rwhy">' + esc(ratingWhy(p, pickLabel(L, g, p, a), a)) + '</p>' : ""}
      ${pnoteHtml(priceNote(L, g, a, p))}
      ${ffWhyHtml(pickLabel(L, g, p, a), ffWhyList(p, ffGameFacts(L, g, a, p), a), p.cons || [], false)}
      ${teamPvp(p, a, pickLabel(L, g, p, a))}
      <details class="more"><summary>Full breakdown</summary><div class="inner">${reasoning(L, g, p, a)}
      <div class="kpis"><div class="kpi"><div class="k">Our estimate</div><div class="v">${pct(p.prob)}</div></div><div class="kpi"><div class="k">Agreement score</div><div class="v">${p.confidence}<small>/100</small></div></div><div class="kpi"><div class="k">Break-even</div><div class="v">${pct(p.implied)}</div></div><div class="kpi"><div class="k">Expected value / unit</div><div class="v">${evFmt(p.ev)}</div></div><div class="kpi"><div class="k">Best line</div><div class="v">${p.market === "moneyline" ? odds(p.odds) : p.market === "total" ? (p.side === "over" ? "o" : "u") + p.line : ln(p.line)}</div></div><div class="kpi"><div class="k">Data coverage</div><div class="v">${pct(p.coverage)}</div></div></div>
      <p class="note">Projected score: ${esc(a.ta.abbr)} ${f1(a.pr.projAway)} – ${esc(a.th.abbr)} ${f1(a.pr.projHome)} · projected total ${f1(rTot(a.pr))}</p>
      ${factorTable(p)}${supportBlock(L, g, a)}</div></details></article>`;
  }
  function allPicks(L) {
    const out = [];
    for (const g of D.getLeague(L).games) { if (g.state !== "pre" || isPast(L, g)) continue; const a = analyze(L, g); if (!a) continue; for (const p of a.picks) out.push({ g, a, p }); }
    return out;
  }
  // v7: the Best bets page shows a one-line summary; the full record, closing-line value, backtest and report card live on Proof.
  function trackRecordPanel(L) {
    return window.ProofUI ? window.ProofUI.renderPicksBar(L) : "";
  }
  function viewPicks() {
    const L = route.L; if (!D.getLeague(L).games.length) return offseason(L);
    let list = allPicks(L).filter((x) => (ui.pickMarket === "all" || x.p.market === ui.pickMarket) && x.p.stars >= ui.minStars);
    // v25.3.2: Best bet first uses the final displayed stars, after every adjustment.
    const tiers = { "Good price": 3, "Fair price": 2, "Short price": 1 };
      const tier = (p) => oddsShown(p) ? (tiers[ODDSW[VERDICT(p)]] || 0) : 0;
      const edge = (p) => p.prob != null && p.implied != null ? gapNum(p) : -Infinity;
      const cmp = (x, y) => x === y ? 0 : y > x ? 1 : -1;
      const best = (x, y) => cmp(Number(x.p.stars) || 0, Number(y.p.stars) || 0) || cmp(tier(x.p), tier(y.p)) || cmp(edge(x.p), edge(y.p)) || cmp(Number(x.p.prob) || 0, Number(y.p.prob) || 0);
    if (ui.pickSort === "score") {
      list.sort(best);
    } else if (ui.pickSort === "date") { // v25.3.6: soonest game start first, ties keep Best bet order
      list.sort((x, y) => (new Date(x.g.date) - new Date(y.g.date)) || best(x, y));
    } else {
      const sorter = { ev: (x) => x.p.ev ?? -9, confidence: (x) => x.p.confidence }[ui.pickSort];
      list.sort((x, y) => sorter(y) - sorter(x));
    }
    const tr = D.getTrackRecord();
    const shown = list.slice(0, ui.pickLimit);
    let h = `<div class="pagehead"><div><h1>Best bets · ${L}</h1><p class="sub">${list.length} pick${list.length === 1 ? "" : "s"}, strongest first</p></div></div>
      <details class="demo"><summary><span class="pill">Our model</span> Picks come from our own model. No pick is guaranteed. Tap to read more.</summary><p>Picks are ranked by a transparent weighted-factor model that uses real data and values derived from it (weights are in each pick's breakdown). The Proof page shows our live track record across all four sports.</p></details>
      ${trackRecordPanel(L)}
      <div class="toolbar"><div class="seg" id="pmSeg">${[["all", "All"], ["spread", spreadName(L)], ["moneyline", "Moneyline"], ["total", "Total"]].map(([k, n]) => `<button data-k="${k}" class="${ui.pickMarket === k ? "on" : ""}">${n}</button>`).join("")}</div>
      <details class="opts"><summary>More filters</summary><div class="optbody"><label>Sort by <select id="pSort">${[["score", "Best bet first"], ["date", "By date"], ["ev", "Expected value"], ["confidence", "Agreement score"]].map(([k, n]) => `<option value="${k}" ${ui.pickSort === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Minimum rating <select id="pStars">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${ui.minStars === n ? "selected" : ""}>${"★".repeat(n)} and up</option>`).join("")}</select></label></div></details></div>`;
    if (!list.length) h += `<div class="empty">No picks match. Upcoming games need posted odds (lines are posted closer to game day).</div>`;
    h += `<div class="cards">${shown.map((x, i) => pickCard(L, x.g, x.p, x.a, false)).join("")}</div>`;
    if (list.length > shown.length) h += `<div class="center"><button class="btn big morebtn" data-lim="pickLimit">Show ${Math.min(12, list.length - shown.length)} more of ${list.length - shown.length}</button></div>`;
    const pp = sortPropPicks(buildPropPicks(L)).slice(0, 3);
    if (pp.length) h += `<div class="secthead"><h2>Top player prop picks</h2><a class="btn sm" href="#/${L}/proppicks">See all prop picks ›</a></div><div class="cards">${pp.map((r) => propPickCard(L, r, false)).join("")}</div>`;
    return h;
  }

  // ============ v7: PRICE NOTE — the line or price where a pick turns into value, from our own model ============
  // Re-runs EdgeLine's model with only the line (or price) changed; nothing else is invented.
  const AMER = (() => { const x = []; for (let v = -1000; v <= -105; v += 5) x.push(v); x.push(100); for (let v = 105; v <= 1000; v += 5) x.push(v); return x; })(); // worst → best payout
  function rescore(a, p, mk) { const inp = Object.assign({}, a.inp, { market: Object.assign({}, a.inp.market, mk) }); const pr = M.predict(inp); return pr ? (M.scorePicks(inp, pr) || []).map((x) => M.capTotal(x)).find((x) => x.market === p.market) : null; }
  function priceNote(L, g, a, p) {
    if (!a || !a.inp || !a.inp.market || p.prob == null || g.state !== "pre") return null;
    const key = "pn|" + p.market; a.notes = a.notes || {}; if (key in a.notes) return a.notes[key];
    const ok = (q) => !!q && q.side === p.side && !q.noEdge;
    const team = p.market === "total" ? null : p.side === "home" ? a.th : a.ta;
    const lineTxt = (l) => p.market === "total" ? (p.side === "over" ? "Over " : "Under ") + l : team.abbr + " " + ln(l);
    let out = null;
    const priceOnly = p.market === "moneyline" || (p.market === "spread" && (L === "NHL" || L === "MLB"));
    if (!priceOnly) {
      // spread: more points is better for the side; total: a lower number is better for Over, higher for Under
      const step = 0.5, K = (L === "NHL" || L === "MLB") ? 3 : 8;
      const better = (l, k) => p.market === "total" ? (p.side === "over" ? l - step * k : l + step * k) : l + step * k;
      const mk = (l) => p.market === "total" ? { total: l } : { spreadHome: p.side === "home" ? l : -l };
      if (p.noEdge) { for (let k = 1; k <= K; k++) { const l = better(p.line, k); if (ok(rescore(a, p, mk(l)))) { out = "Worth a bet at " + lineTxt(l) + " or better (same " + odds(p.odds) + " price)."; break; } } }
      else { let last = p.line; for (let k = 1; k <= K; k++) { const l = better(p.line, -k); if (ok(rescore(a, p, mk(l)))) last = l; else { out = "Still worth it at " + lineTxt(last) + ", not at " + lineTxt(l) + "."; break; } } }
    } else {
      const cur = p.odds; if (cur == null) return (a.notes[key] = null);
      const mk = (o) => p.market === "moneyline" ? (p.side === "home" ? { mlHome: o } : { mlAway: o }) : (p.side === "home" ? { spreadOddsHome: o } : { spreadOddsAway: o });
      const pay = (o) => o < 0 ? 100 / -o : o / 100, ip = (o) => o < 0 ? -o / (-o + 100) : 100 / (o + 100);
      const lab = p.market === "moneyline" ? team.abbr + " to win" : team.abbr + " " + ln(p.line);
      if (p.noEdge) { const c = AMER.filter((o) => pay(o) > pay(cur) && ip(cur) - ip(o) <= 0.1); for (const o of c) if (ok(rescore(a, p, mk(o)))) { out = "Worth a bet at " + odds(o) + " or better for " + lab + " (now " + odds(cur) + ")."; break; } }
      else { const c = AMER.filter((o) => pay(o) < pay(cur) && ip(o) - ip(cur) <= 0.1).reverse(); let last = cur; for (const o of c) { if (ok(rescore(a, p, mk(o)))) last = o; else { out = "Still worth it down to " + odds(last) + ", not at " + odds(o) + "."; break; } } }
    }
    return (a.notes[key] = out);
  }
  const pnoteHtml = (txt) => txt ? '<p class="pnote"><span class="pn-k">Price check</span> ' + esc(txt) + '</p>' : "";

  // ============ v7: FOLLOWED TEAMS (saved in this browser) ============
  const FKEY = "edgeline.follow.v1";
  const follows = () => { try { return JSON.parse(localStorage.getItem(FKEY) || "[]"); } catch (e) { return []; } };
  const setFollows = (x) => { try { localStorage.setItem(FKEY, JSON.stringify(x)); } catch (e) {} };
  const isFollowed = (L, id) => follows().includes(L + "|" + id);
  function toggleFollow(k) { const f = follows(); setFollows(f.includes(k) ? f.filter((x) => x !== k) : f.concat(k)); }
  const followBtn = (L, t) => `<button class="btn sm follow${isFollowed(L, t.id) ? " on" : ""}" data-follow="${L}|${t.id}" aria-pressed="${isFollowed(L, t.id)}">${isFollowed(L, t.id) ? "★ Following" : "☆ Follow"}</button>`;
  const pulledFor = (L, gid) => { const R = window.EDGELINE_LIVE_RECORD; return R && Array.isArray(R.pulledPicks) ? R.pulledPicks.filter((r) => r.L === L && String(r.gid) === String(gid)) : []; };
  const savedPicksFor = (L, gid) => { const R = window.ProofUI ? window.ProofUI.getRecord() : null; const base = R && R.picks ? R.picks.filter((r) => r.L === L && String(r.gid) === String(gid) && r.recommended && r.result !== "V") : []; return base.concat(pulledFor(L, gid).filter((r) => r.recommendedBeforePull)); };

  // ============ v7: DAILY BRIEF ============
  function briefItem(L, t) {
    const lg = D.getLeague(L); if (!lg) return "";
    const now = Date.now(), mine = lg.games.filter((g) => g.home.id === t.id || g.away.id === t.id);
    const next = mine.filter((g) => (g.state === "in" || g.state === "pre") && !isPast(L, g) && (g.state === "in" || new Date(g.date) - now < 8 * 864e5)).sort((x, y) => x.date.localeCompare(y.date))[0];
    const last = mine.filter((g) => g.state === "post").sort((x, y) => y.date.localeCompare(x.date))[0];
    const lines = [];
    if (next) {
      const home = next.home.id === t.id, opp = home ? next.away : next.home;
      lines.push(`<div class="br-next">${next.state === "in" ? '<span class="livetxt"><i class="livedot"></i>Live now</span>' : "<b>" + esc(dlabel(dkey(next.date))) + " · " + tlabel(next.date) + "</b>"} ${home ? "vs" : "@"} <b>${esc(opp.abbr)}</b>${next.broadcast ? ' <span class="muted">· ' + esc(next.broadcast) + "</span>" : ""} <a href="#/${L}/game/${next.id}/${next.state === "pre" ? "prediction" : "plays"}">Matchup ›</a></div>`);
      const a = analyze(L, next), best = a && next.state === "pre" ? bestPick(a) : null;
      if (best) {
        const lab = pickLabel(L, next, best, a);
        lines.push(`<div class="br-pick"><span class="br-k">Our pick</span> <b>${esc(lab)}</b> ${odds(best.odds)} ${stars(best.stars)} <b>${RATING(best)}</b> ${verdictChip(best)}</div>`);
        const rwB = ratingWhy(best, lab, a); if (rwB) lines.push(`<div class="br-note">${esc(rwB)}</div>`); const pn = priceNote(L, next, a, best); if (pn) lines.push(`<div class="br-note">${esc(pn)}</div>`);
      } else if (next.state === "pre") lines.push('<div class="br-pick muted">Our pick appears once odds are posted.</div>');
      const notes = [];
      const o = next.odds;
      if (o && o.open && o.open.spreadHome != null && o.spreadHome != null && o.open.spreadHome !== o.spreadHome) { const fl = (sh) => sh === 0 ? "pick'em" : (sh < 0 ? next.home.abbr : next.away.abbr) + " " + ln(-Math.abs(sh)); notes.push("Line moved from " + fl(o.open.spreadHome) + " to " + fl(o.spreadHome)); }
      const rT = D.getRest(L, next, home ? "home" : "away"), rO = D.getRest(L, next, home ? "away" : "home");
      if (rT && rT.b2b) notes.push(t.abbr + " on a back-to-back"); else if (rO && rO.b2b) notes.push(opp.abbr + " on a back-to-back");
      else if (rT && rO && Math.abs(rT.days - rO.days) >= 3) notes.push("Rest: " + t.abbr + " " + rT.days + " days, " + opp.abbr + " " + rO.days);
      if (next.injuries) { const n = next.injuries[home ? "home" : "away"].filter((i) => /^(out|doubtful)/i.test(i.status || "")).length; if (n) notes.push(n + " " + t.abbr + " player" + (n === 1 ? "" : "s") + " out or doubtful"); }
      const w = D.getWeather(L, next); if (w.src === "real" && !w.indoor && ((w.gust ?? 0) >= 15 || (w.temp != null && w.temp <= 32))) notes.push("Weather: " + (w.temp != null ? w.temp + "°F" : "") + (w.gust != null ? ", gusts " + w.gust + " mph" : ""));
      if (savedPicksFor(L, next.id).length) notes.push("Our pick here is saved to the track record");
      if (notes.length) lines.push(`<div class="br-notes">${notes.map((x) => "<span>" + esc(x) + "</span>").join("")}</div>`);
    } else lines.push('<div class="br-next muted">No game in the next 7 days.</div>');
    if (last) { const home = last.home.id === t.id, us = +last[home ? "home" : "away"].score, them = +last[home ? "away" : "home"].score, opp = home ? last.away : last.home; lines.push(`<div class="br-last muted">Last game: ${us > them ? "W" : us < them ? "L" : "T"} ${us}–${them} ${home ? "vs" : "@"} ${esc(opp.abbr)}</div>`); }
    return `<article class="brief"><div class="br-head">${logo(t)}<div><a class="br-name" href="#/${L}/team/${t.id}">${esc(t.name)}</a><div class="muted">${L} · ${esc(recWL(t.rec.overall) || "—")}</div></div><button class="br-x" data-follow="${L}|${t.id}" title="Stop following" aria-label="Stop following ${esc(t.name)}">×</button></div>${lines.join("")}</article>`;
  }
  function followPicker() {
    return `<label class="teampick"><span>Follow a team</span><select id="followAdd"><option value="">Choose a team…</option>${LEAGUES.map((L) => { const lg = D.getLeague(L); if (!lg) return ""; return `<optgroup label="${L}">${Object.values(lg.teams).sort((x, y) => x.name.localeCompare(y.name)).filter((t) => !isFollowed(L, t.id)).map((t) => `<option value="${L}|${t.id}">${esc(t.name)}</option>`).join("")}</optgroup>`; }).join("")}</select></label>`;
  }
  const followedTeams = () => follows().map((k) => { const [L, id] = k.split("|"); const lg = D.getLeague(L); const t = lg && lg.teams[id]; return t ? { L, t } : null; }).filter(Boolean);
  function viewBrief() {
    const list = followedTeams();
    let h = `<div class="pagehead"><div><h1>My teams</h1><p class="sub">A short brief on the teams you follow: next game, our pick, and anything worth knowing. Your list is saved in this browser.</p></div></div><div class="toolbar">${followPicker()}</div>`;
    if (!list.length) return h + `<div class="hero-empty"><h2>Follow a team to start your brief</h2><p>Pick any NFL, NBA, MLB or NHL team above, or tap ☆ Follow on a team page.</p></div>`;
    return h + `<div class="briefs">${list.map((x) => briefItem(x.L, x.t)).join("")}</div><p class="note">Picks are EdgeLine's own model. "Price check" is the line or price where our model says the pick turns into value. Notes come from real data (lines, rest, injuries, weather).</p>`;
  }
  // Compact brief on the Games page: followed teams with a game in the next 36 hours.
  function briefStrip() {
    const list = followedTeams(); if (!list.length) return `<div class="bstrip none"><a href="#/${route.L}/brief">☆ Follow your teams for a daily brief ›</a></div>`;
    const now = Date.now(), rows = [];
    for (const { L, t } of list) { const g = D.getLeague(L).games.filter((x) => (x.home.id === t.id || x.away.id === t.id) && (x.state === "in" || (x.state === "pre" && new Date(x.date) - now < 36 * 3600e3)) && !isPast(L, x)).sort((x, y) => x.date.localeCompare(y.date))[0]; if (!g) continue;
      const a = analyze(L, g), best = a && g.state === "pre" ? bestPick(a) : null;
      rows.push(`<a class="bs-row" href="#/${L}/game/${g.id}/${g.state === "pre" ? "prediction" : "plays"}"><b>${esc(g.away.abbr)} @ ${esc(g.home.abbr)}</b><span class="muted">${g.state === "in" ? "Live" : tlabel(g.date)}</span>${best ? "<span>Our pick <b>" + esc(pickLabel(L, g, best, a)) + "</b> " + stars(best.stars) + "</span>" : ""}</a>`); }
    return `<div class="bstrip"><span class="bs-k">My teams</span>${rows.length ? rows.join("") : '<span class="muted">No games in the next 36 hours.</span>'}<a class="bs-all" href="#/${route.L}/brief">Brief ›</a></div>`;
  }


  // v13: the official track record comes from the EdgeLine tracker file (data/real/live-record.js),
  // not from picks saved in this browser. The browser's own saved picks are shown separately and labeled.
  const officialRec = () => (window.EDGELINE_LIVE_RECORD && window.EDGELINE_LIVE_RECORD.recommended ? window.EDGELINE_LIVE_RECORD : null);
  const wlpO = (o) => o ? o.w + "-" + o.l + "-" + o.p : "0-0-0";
  const pctO = (o) => o && o.winPct != null && o.graded ? Number(o.winPct).toFixed(1) + "%" : "—";
  const updO = (R) => dshort(R.generatedAt) + " " + tlabel(R.generatedAt);
  function officialTable(R, L) {
    const groups = [["Recommended picks", R.recommended, "4+ stars of confidence with Odds: Good price (before v22: 3+ stars)"], ["All picks", R.allPicks, "Every model pick"], ["Locks", R.locks, "Our strictest picks"]];
    let h = '<div class="scroll"><table class="grid pf-lg off-rec"><thead><tr><th>Record</th><th class="num">W-L-P</th><th class="num">Win %</th><th class="num">Units</th><th class="num">Waiting</th></tr></thead><tbody>';
    for (const [name, grp, note] of groups) {
      if (!grp || !grp.overall) continue;
      const o = grp.overall;
      h += '<tr class="off-main"><td><b>' + name + '</b> <span class="note">' + note + ' · all sports</span></td><td class="num"><b>' + wlpO(o) + '</b></td><td class="num">' + pctO(o) + '</td><td class="num ' + (o.units > 0 ? "up" : o.units < 0 ? "down" : "") + '">' + (o.graded ? unitsTxt(o.units) : "—") + '</td><td class="num">' + o.pending + "</td></tr>";
      if (grp.byLeague) for (const LL of LEAGUES) { const x = grp.byLeague[LL]; if (!x || !x.total) continue; h += '<tr class="off-lg' + (LL === L ? " on" : "") + '"><td class="off-lgname">' + LL + '</td><td class="num">' + wlpO(x) + '</td><td class="num">' + pctO(x) + '</td><td class="num ' + (x.units > 0 ? "up" : x.units < 0 ? "down" : "") + '">' + (x.graded ? unitsTxt(x.units) : "—") + '</td><td class="num">' + x.pending + "</td></tr>"; }
    }
    return h + "</tbody></table></div>";
  }
  function officialProof(L) {
    const R = officialRec();
    if (!R) return '<section class="proof"><div class="pf-head"><div><div class="pf-k">Official track record</div><h2>Official record file not loaded</h2></div></div><p class="pf-say">data/real/live-record.js is missing, so the official record cannot be shown.</p></section>';
    const o = R.recommended.overall;
    return '<section class="proof off-proof"><div class="pf-head"><div><div class="pf-k">Official track record · NFL, NBA, NHL, MLB</div><h2>Recommended picks ' + wlpO(o) + (o.graded ? ' · <span class="' + (o.units >= 0 ? "up" : "down") + '">' + unitsTxt(o.units) + " units</span>" : "") + '</h2><p class="pf-src">Updated ' + updO(R) + '. Picks saved by the EdgeLine tracker before each game and graded from real final scores.</p></div><span class="pf-tag live">Official</span></div>'
      + officialTable(R, L)
      + '<p class="note">W-L-P = wins-losses-pushes. Win % leaves out pushes. Units: 1 unit risked per pick at the saved price. Waiting = saved, game not final yet.</p></section>';
  }

  // ============ v7: PROOF — live track record, closing-line value, backtest, report card ============
  const BE110 = 0.5238;
  const wl = (s) => s.w + "-" + s.l + (s.p ? "-" + s.p : "");
  const unitsTxt = (u) => (u >= 0 ? "+" : "") + u.toFixed(2);
  function reportTable(rows, minN) {
    if (!rows.length) return '<div class="empty sm">No reasons recorded yet.</div>';
    return `<div class="scroll"><table class="grid rc"><thead><tr><th>Reason listed on the pick</th><th class="num">Picks</th><th class="num c-wlp">W-L-P</th><th>Win rate</th><th class="num">Units</th></tr></thead><tbody>${rows.map((r) => { const pc = r.pct == null ? null : r.pct * 100; return `<tr class="${r.n < minN ? "thin" : ""}"><td>${esc(r.label)}${r.n < minN ? ' <span class="muted">(small sample)</span>' : ""}</td><td class="num">${r.n}</td><td class="num c-wlp">${r.w}-${r.l}${r.p ? "-" + r.p : ""}</td><td><div class="wr"><div class="wr-bar"><i class="${pc != null && pc >= BE110 * 100 ? "up" : "dn"}" style="width:${pc == null ? 0 : pc.toFixed(1)}%"></i><em style="left:${(BE110 * 100).toFixed(1)}%"></em></div><span>${pc == null ? "—" : pc.toFixed(1) + "%"}</span></div></td><td class="num ${r.units >= 0 ? "up" : "down"}">${unitsTxt(r.units)}</td></tr>`; }).join("")}</tbody></table></div><p class="note">The line in each bar marks 52.4%, what a −110 bet needs to break even. A reason can appear on many picks, so rows overlap.</p>`;
  }
  function clvCell(r) {
    const c = window.Tracker.clv(r);
    if (c) { const from = r.market === "moneyline" || c.kind === "price" ? odds(c.from.odds) + " to " + odds(r.close.odds) : ln(c.from.line) + " to " + ln(r.close.line); return `<span class="${c.beat ? "up" : c.same ? "" : "down"}">${c.same ? "Same as close" : c.beat ? "Beat close" : "Worse than close"}</span><div class="note">${from}${c.same ? "" : " · " + (c.pts > 0 ? "+" : "") + c.pts + (c.kind === "price" ? " price pts" : " pts")}</div>`; }
    if (r.closeChecked) return '<span class="muted">Close not available</span>';
    return '<span class="muted">' + (r.result ? "Checking close…" : "After the game") + "</span>";
  }
  function liveProof(L) {
    const T = window.Tracker; if (!T) return "";
    const s = T.summary(null), n = s.graded.length, c = s.clv;
    const pctW = (x) => x.w + x.l ? (x.w / (x.w + x.l) * 100).toFixed(1) + "%" : "—";
    const tiles = [["Record · all sports", n ? wl(s) : "0-0", n ? n + " graded · " + pctW(s) + " won" : "No graded picks yet"], ["Units", n ? unitsTxt(s.units) : "—", "1 unit per pick, at the saved price"], ["Beat the closing line", c.n ? c.beat + " of " + c.n : "—", c.n ? Math.round(c.beat / c.n * 100) + "% of picks with a known close" : "Shown once games finish"], ["Waiting", String(s.pending.length), "Saved, game not final"]];
    const verdict = !n ? "No saved pick has been graded yet. Picks are saved automatically before each game starts, then graded from the real final score." : n < T.MIN_SAMPLE ? n + " graded pick" + (n === 1 ? "" : "s") + " is too few to judge the model. It becomes meaningful at " + T.MIN_SAMPLE + "+." : (s.units >= 0 ? "Up " : "Down ") + Math.abs(s.units).toFixed(2) + " units over " + n + " graded picks.";
    const lrow = (LL) => { const x = T.summary(LL), cc = x.clv; return '<tr class="' + (LL === L ? "on" : "") + '"><td><b>' + LL + '</b></td><td class="num">' + (x.graded.length ? wl(x) : "0-0") + '</td><td class="num">' + pctW(x) + '</td><td class="num ' + (x.units > 0 ? "up" : x.units < 0 ? "down" : "") + '">' + (x.graded.length ? unitsTxt(x.units) : "—") + '</td><td class="num">' + (cc.n ? cc.beat + "/" + cc.n : "—") + '</td><td class="num">' + x.pending.length + "</td></tr>"; };
    const row = (r) => '<tr><td class="nowrap">' + dshort(r.date) + '</td><td><span class="lg-tag">' + r.L + "</span> " + esc(r.away) + " @ " + esc(r.home) + '</td><td><b>' + esc(r.label) + "</b> " + odds(r.odds) + ' <span class="note">' + "★".repeat(r.stars) + "</span></td><td>" + clvCell(r) + "</td><td>" + (r.result ? '<span class="res ' + r.result + '">' + r.result + '</span> <span class="note">' + esc(r.final) + "</span>" : '<span class="muted">Waiting for final</span>') + '</td><td class="num">' + (r.result ? unitsTxt(r.units) : "") + "</td></tr>";
    return '<section class="proof"><div class="pf-head"><div><div class="pf-k">This browser only · NFL, NBA, NHL, MLB</div><h2>Every pick saved before the game, graded from the real final</h2></div><span class="pf-tag live">Live</span></div>' +
      '<div class="pf-tiles">' + tiles.map(([k, v, sub]) => '<div class="pf-tile"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + sub + "</div></div>").join("") + "</div>" +
      '<p class="pf-say">' + esc(verdict) + "</p>" +
      '<div class="scroll"><table class="grid pf-lg"><thead><tr><th>League</th><th class="num">Record</th><th class="num">Won</th><th class="num">Units</th><th class="num" data-tip="Picks where the closing line moved toward our pick, out of picks with a known close." tabindex="0">Beat close</th><th class="num">Waiting</th></tr></thead><tbody>' + LEAGUES.map(lrow).join("") + "</tbody></table></div>" +
      (s.voided.length ? '<p class="note">' + s.voided.length + " older puck line or run line pick" + (s.voided.length === 1 ? " was" : "s were") + " voided and not counted: an earlier version read the moneyline price as the line (for example \"+142\"), so those were not real bets.</p>" : "") +
      '<div class="pf-actions"><button class="btn sm" data-export="csv">Download record (CSV)</button><button class="btn sm" data-export="json">Download (JSON)</button></div>' +
      '<details class="more"' + (s.all.length && s.all.length <= 12 ? " open" : "") + '><summary>All saved picks (' + s.all.length + ")</summary><div class=\"inner\">" + (s.all.length ? '<div class="scroll"><table class="grid"><thead><tr><th>Date</th><th>Game</th><th>Pick</th><th>Closing line</th><th>Result</th><th class="num">Units</th></tr></thead><tbody>' + s.all.slice(0, 120).map(row).join("") + "</tbody></table></div>" : '<div class="empty sm">No picks saved yet.</div>') + "</div></details>" +
      '<details class="more"><summary>How this record works</summary><div class="inner note"><p><b>Saved in this browser only.</b> It is not online and not shared between devices. Clearing browser data erases it, so use Download to keep a copy.' + (s.first ? " First pick saved " + new Date(s.first).toLocaleDateString() + "." : "") + "</p><p>For every league, EdgeLine saves its Solid and Strong picks (3+ stars, value at the price) while a game is upcoming. The last version before the start is the one graded, from the real final score. Nothing is added after the fact. The app checks all four leagues whenever it is open.</p><p><b>Closing line:</b> after the game, EdgeLine reads the real closing line (from the sportsbook line at the start) and compares it with the line when we first made the pick. \"Beat close\" means the market moved toward our pick, a common sign a pick was good, win or lose.</p></div></details></section>";
  }
  function backtestProof(L) {
    const B = window.Backtest ? window.Backtest.run() : null;
    if (!B || !B.available) return '<section class="proof"><p class="pf-say">Backtest data file is missing (data/real/nfl-backtest-games.js).</p></section>';
    const q = B.picks.filter((p) => p.qualifies), t = window.Backtest.tally(q);
    const by = (f, keys, name) => `<table class="grid"><thead><tr><th>${name}</th><th class="num">Picks</th><th class="num">W-L-P</th><th class="num">Win rate</th><th class="num">Units</th></tr></thead><tbody>${keys.map(([k, lab]) => { const x = window.Backtest.tally(q.filter((p) => f(p) === k)); return x.n ? `<tr><td>${lab}</td><td class="num">${x.n}</td><td class="num">${wl(x)}</td><td class="num">${x.pct == null ? "—" : (x.pct * 100).toFixed(1) + "%"}</td><td class="num ${x.units >= 0 ? "up" : "down"}">${unitsTxt(x.units)}</td></tr>` : ""; }).join("")}</tbody></table>`;
    const verdict = t.units >= 0 ? "In this test the current model finished up " + t.units.toFixed(2) + " units. One test is not proof; the live record has to confirm it." : "In this test the current model did not beat the market at closing prices: it won " + (t.pct * 100).toFixed(1) + "% (a −110 bet needs 52.4%) and finished " + t.units.toFixed(2) + " units. That is the honest starting point, and the report card below shows where it is weakest.";
    const seasons = B.seasons;
    return `<details class="proof pf-past"><summary class="pf-head"><div><div class="pf-k">Past-games test (our model) · NFL ${seasons[0]}–${seasons[seasons.length - 1]}</div><h2>${wl(t)} · <span class="${t.units >= 0 ? "up" : "down"}">${unitsTxt(t.units)} units</span></h2><p class="pf-src">EdgeLine ran its own model on past NFL games, using only what was known before each game. Scores and closing lines come from a free public NFL data set. That data set makes no picks. NBA, NHL and MLB have no fair past-games test yet, so for them only the live record counts.</p></div><span class="pf-tag">Show ▾</span></summary>
      <div class="pf-tiles"><div class="pf-tile"><div class="k">Solid & Strong picks</div><div class="v">${wl(t)}</div><div class="s">${(t.pct * 100).toFixed(1)}% won · ${t.n} picks</div></div><div class="pf-tile"><div class="k">Units</div><div class="v ${t.units >= 0 ? "up" : "down"}">${unitsTxt(t.units)}</div><div class="s">At the real closing price</div></div><div class="pf-tile"><div class="k">Games tested</div><div class="v">${B.gamesTested}</div><div class="s">Each team had 4+ games first</div></div></div>
      <p class="pf-say">${esc(verdict)}</p>
      <details class="more"><summary>By bet type, season and stars</summary><div class="inner"><div class="three">${by((p) => p.market, [["spread", "Spread"], ["moneyline", "Moneyline"], ["total", "Total"]], "Bet type")}${by((p) => p.season, seasons.map((s) => [s, String(s) + (s === seasons[seasons.length - 1] ? " (so far)" : "")]), "Season")}${by((p) => p.stars, [[3, "★★★ Solid"], [4, "★★★★ Strong"], [5, "★★★★★ Strong"]], "Rating")}</div></div></details>
      <details class="more"><summary>How the backtest works</summary><div class="inner note"><p>This is a <b>past-games test</b>, not the live record. Nobody else's picks are used: EdgeLine's current model was run on ${B.gamesTested} completed NFL games (${seasons[0]}–${seasons[seasons.length - 1]} seasons, real final scores and real closing lines, through ${esc(B.meta.lastGameDate)}). It counts only Solid and Strong picks with value, the same rule as the live record.</p><p><b>No future information:</b> each game uses only that team's earlier games that season (points per game, home/road and recent results, ATS and over/under records). Games are skipped until both teams have played 4 games (${B.skipped} skipped). Rest days and indoor/outdoor are known before kickoff. Injuries and opening lines are not in the historical file, so those factors count as 0. Game-day weather is not used, because it is measured during the game.</p><p><b>Limits:</b> the price is the closing line, so closing-line value can't be measured here. The model's weights were set by hand, not fitted to these games, but they were not set before these seasons either, so treat this as a check, not a guarantee.</p></div></details><h3 class="pf-sub">Which reasons held up in this test</h3>${reportTable(window.Tracker.reasonCard(q), 30)}</details>`;
  }
  function reportCard(L) {
    const T = window.Tracker; const live = T ? T.summary(null).graded.filter((r) => r.reasons) : [];
    let h = '<section class="proof"><div class="pf-head"><div><div class="pf-k">Report card · live picks, all sports</div><h2>Which reasons actually predicted results</h2></div></div>';
    if (live.length >= (T ? T.MIN_REPORT : 20)) h += reportTable(T.reasonCard(live), 10);
    else h += '<p class="pf-say">Not enough yet: ' + live.length + " graded pick" + (live.length === 1 ? "" : "s") + " with reasons saved. The report card fills in at " + (T ? T.MIN_REPORT : 20) + ". This is how we will tune the model from real results.</p>";
    return h + "</section>";
  }
  function viewProof() {
    return window.ProofUI ? window.ProofUI.renderView(ui) : "";
  }
  function downloadRecord(kind) {
    const rows = window.Tracker.exportRows(null), day = new Date().toISOString().slice(0, 10);
    let body, type;
    if (kind === "json") { body = JSON.stringify({ exportedAt: new Date().toISOString(), note: "EdgeLine live track record, saved in this browser. Picks saved before kickoff, graded from real final scores.", picks: rows }, null, 2); type = "application/json"; }
    else { const cols = rows.length ? Object.keys(rows[0]) : ["date", "league", "game", "pick", "result"]; const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"'; body = [cols.join(",")].concat(rows.map((r) => cols.map((c) => q(r[c])).join(","))).join("\r\n"); type = "text/csv"; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = "edgeline-track-record-" + day + "." + kind; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- PROPS ----------
  const PROPMAP = {
    NFL: { passingYards: ["Passing Yards", "total"], rushingYards: ["Rushing Yards", "total"], receivingYards: ["Receiving Yards", "total"], sacks: ["Sacks", "total"], totalTackles: ["Tackles", "total"] },
    NBA: { pointsPerGame: ["Points", "pg"], reboundsPerGame: ["Rebounds", "pg"], assistsPerGame: ["Assists", "pg"] },
    NHL: { goals: ["Goals", "total"], assists: ["Assists", "total"], points: ["Points", "total"] },
    MLB: {},
  };
  function buildProps(L, onlyGame) {
    const out = [];
    for (const g of D.getLeague(L).games) {
      if (g.state !== "pre" || isPast(L, g) || !g.leaders || (onlyGame && g.id !== onlyGame)) continue;
      const a = analyze(L, g); if (!a) continue;
      for (const side of ["home", "away"]) {
        const tm = side === "home" ? a.th : a.ta, opp = side === "home" ? a.ta : a.th;
        for (const ld of g.leaders[side]) {
          const m = PROPMAP[L][ld.cat]; if (!m || ld.value == null) continue;
          const proj = m[1] === "pg" ? ld.value : (tm.rec.gp ? ld.value / tm.rec.gp : null);
          if (proj == null) continue;
          let pl = D.getPropLine(ld.playerId + "|" + g.id, proj, ld.cat); if (!pl) continue;
          const pkey = PKEY[L] && PKEY[L][ld.cat], plog = pkey ? D.getPlayerLog(L, ld.playerId) : null;
          const realLn = pkey ? D.getRealPropLines(L, g.id).find((x) => x.pid === ld.playerId && x.key === pkey) : null;
          if (!realLn) continue; // v23.2: no sample prop lines; show only props with a real sportsbook line
          if (realLn) pl = Object.assign({}, pl, { src: "real", line: realLn.line, overOdds: realLn.prices ? realLn.prices[0] : -110, underOdds: realLn.prices ? realLn.prices[1] : -110, priceSrc: realLn.prices ? "real" : "assumed" });
          if (plog) { const h = hitStats(plog, pkey, pl.line, opp.abbr, g.date.slice(0, 10)); if (h.season.n) pl = Object.assign({}, pl, { hitSrc: "real", hitL5: [h.l5.hits, h.l5.n], hitL10: [h.l10.hits, h.l10.n], hitSeason: [h.season.hits, h.season.n], homeHit: h.home.n ? Math.round(h.home.hits / h.home.n * 100) : "—", awayHit: h.away.n ? Math.round(h.away.hits / h.away.n * 100) : "—", vsOpp: [h.opp.hits, h.opp.n] }); }
          const sd = L === "NHL" || ld.cat === "sacks" ? Math.max(0.35, Math.sqrt(proj)) : proj * (L === "NBA" ? 0.28 : 0.42);
          const pOver = 0.5 + (M.phi((proj - pl.line) / sd) - 0.5) * 0.4; // shrunk 60% toward 50/50 (season average is a noisy projection)
          const side2 = pOver >= 0.5 ? "Over" : "Under", prob = Math.max(pOver, 1 - pOver), o = side2 === "Over" ? pl.overOdds : pl.underOdds;
          const e = M.ev(prob, o), conf = Math.round(50 + Math.min(50, Math.abs(prob - 0.5) * 100 + (e > 0 ? e * 50 : 0)));
          out.push({ g, a, tm, opp, side, ld, type: m[0], proj, pl, pick: side2, prob, odds: o, ev: e, stars: M.starsFor(conf), conf });
        }
      }
    }
    return out;
  }
  function propCard(L, r, showMatchup) {
    const lineTxt = (r.pick === "Over" ? "o" : "u") + r.pl.line + " " + odds(r.odds);
    return `<article class="prop"><div class="pp-main"><div class="pp-who"><b>${esc(r.ld.player)}</b><div class="muted">${POS(r.ld.pos)} · ${esc(r.tm.abbr)} · ${esc(r.type)}${showMatchup ? ` · <a href="#/${L}/game/${r.g.id}/props">${esc(r.a.ta.abbr)} @ ${esc(r.a.th.abbr)}</a> · ${dlabel(dkey(r.g.date))}` : ""}</div></div>
      <div class="pp-line"><div class="pp-k">Line</div><div class="pp-v">${r.pl.line}</div></div>
      <div class="pp-pick"><span class="side ${r.pick}">${r.pick}</span><div class="muted">${pct(r.prob)} chance</div></div>
      <div class="pp-rate">${stars(r.stars)}</div></div>
      <details class="more"><summary>Hit rates & price</summary><div class="inner"><div class="kv"><div>Season average / projection</div><div>${r.proj.toFixed(r.proj < 5 ? 2 : 1)} <span class="muted">(${esc(r.ld.display)})</span> ${B("derived")}</div>${r.pl.priceSrc === "real" ? `<div>Expected value</div><div>${evFmt(r.ev)} ${B("model")}</div><div>Line & price</div><div>${lineTxt} <span class='muted'>sportsbook line</span></div>` : `<div>Line</div><div>${(r.pick === "Over" ? "o" : "u") + r.pl.line} <span class='muted'>sportsbook line</span></div>`}${r.pl.hitSrc === "real" ? `<div>Hit last 5 / last 10</div><div>${HX(r, r.pl.hitL5.join("/"))} · ${HX(r, r.pl.hitL10.join("/"))}</div><div>Hit this season</div><div>${HX(r, r.pl.hitSeason.join("/"))}</div><div>Home / away hit rate</div><div>${HX(r, r.pl.homeHit + "% / " + r.pl.awayHit + "%")}</div><div>Versus this opponent</div><div>${HX(r, r.pl.vsOpp.join("/"))}</div><div></div><div class="muted">Hit rates: real game logs vs the line shown</div>` : ""}${showMatchup && r.g.venue ? `<div>Venue</div><div>${esc(r.g.venue.name)}</div>` : ""}</div></div></details></article>`;
  }
  function propsTable(L, rows, showMatchup = true) {
    return `<div class="props">${rows.map((r) => propCard(L, r, showMatchup)).join("")}</div>`;
  }

  // ---------- PROP PICKS (real game logs + real DraftKings lines; same model system as team picks) ----------
  const PKEY = { NFL: { passingYards: "passYds", rushingYards: "rushYds", receivingYards: "recYds" }, NBA: { pointsPerGame: "pts", reboundsPerGame: "reb", assistsPerGame: "ast" }, NHL: { goals: "g", assists: "ast", points: "pts" }, MLB: {} };
  const UNIT = PropsCore.UNIT, hitStats = PropsCore.hitStats; // v25.1: shared with the tracker (js/props-core.js)
  const HX = (r, txt) => r.pl.hitSrc === "real" ? txt : "—";
  let propMemo = {};
  function buildPropPicks(L) { // short memo: one page asks for this list several times
    const m = propMemo[L]; if (m && Date.now() - m.at < 4000) return m.list.slice();
    const list = PropsCore.build(L, { D, M, analyze, skip: isPast });
    const R = window.EDGELINE_LIVE_RECORD, PU = (R && R.props && R.props.pulled) || [];
    for (const s of PU) { if (s.L !== L) continue; const r = list.find((x) => String(x.g.id) === String(s.gid) && String(x.x.pid) === String(s.pid) && x.x.key === s.key); if (r && r.p.side === s.side) r.p.pulled = { reason: s.pulledReason || "", at: s.pulledAt, recommended: true, inj: !!s.pulledByInjury }; }
    propMemo[L] = { at: Date.now(), list }; return list.slice();
  }
  const sortPropPicks = (list) => list.sort((x, y) => y.p.stars - x.p.stars || y.p.score - x.p.score);
  function last10Strip(r) {
    const pts = r.h.last10; if (!pts.length) return "";
    const max = Math.max(r.p.line * 1.6, ...pts.map((q) => q.v), 1);
    const hits = pts.filter((q) => q.v > r.p.line).length;
    return '<div class="l10wrap"><div class="l10k"><span>Last ' + pts.length + ' games vs ' + r.p.line + '</span><b>' + hits + ' of ' + pts.length + ' over</b></div><div class="l10">' +
      pts.map((q) => '<i class="' + (q.v > r.p.line ? "hit" : "") + '" style="height:' + Math.max(4, q.v / max * 100) + '%" title="' + esc(q.d + " " + (q.ha === "A" ? "@ " : "vs ") + q.opp + ": " + q.v) + '"><span>' + (Math.round(q.v * 10) / 10) + '</span></i>').join("") +
      '<em class="ln" style="bottom:' + (r.p.line / max * 100) + '%"></em></div></div>';
  }
  // v24.4: player names link to that player's props (one rating system: Prop picks)
  const plink = (L, name) => '<a class="plink" href="' + playerHref(L, name) + '">' + esc(name) + '</a>';
  function propPickCard(L, r, expanded) {
    const p = r.p, x = r.x, real = p.priceSrc === "real";
    const pickTxt = (p.side === "over" ? "Over " : "Under ") + p.line;
    const edge = (p.prob - p.implied) * 100;
    const item = (f, i, neg) => '<li class="rs' + (neg ? " neg" : "") + '"><span class="rn">' + (neg ? "!" : i + 1) + '</span><div class="rb"><div class="rh"><b>' + esc(f.label) + '</b>' + (f.src === "sample" ? "" : f.src === "real" ? '<span class="badge real">real</span>' : B(f.src)) + '</div><div class="rt">' + esc(f.note) + '</div></div></li>';
    const priceLbl = real ? odds(p.odds) : "";
    const priceNote = real ? "Line and price: real sportsbook line (Over/Under order inferred from the feed). Updated " + esc((x.updated || "").replace("T", " ").replace("Z", " UTC")) + "."
      : "The line is a real betting line. The price for this prop is not posted.";
    return '<article class="pick prop-pick' + (expanded ? " wide" : "") + '"><div class="pk-top"><span>' + esc(r.a.ta.abbr) + ' @ ' + esc(r.a.th.abbr) + ' · ' + dlabel(dkey(r.g.date)) + ' ' + tlabel(r.g.date) + '</span><a href="#/' + L + '/game/' + r.g.id + '/props">Matchup ›</a></div>' +
      '<div class="pk-main"><div><div class="pk-market">' + esc(x.label) + ' · ' + esc(r.tm.abbr) + (r.log.pos ? ' · ' + POS(r.log.pos) : '') + '</div><div class="pk-player">' + plink(L, r.log.name) + '</div><div class="pk-label">' + pickTxt + ' <span class="pk-odds">' + priceLbl + '</span></div>' +
      '<div class="pk-sub">' + stars(p.stars) + ' <b>' + RATING(p) + '</b></div></div>' + (real ? valueBox(p) : "") + '</div>' +
      ffHeadHtml(ffHeadline(ffPropFacts(r))) +
      ((real || !(p.leanStars != null && p.leanStars > (p.baseStars != null ? p.baseStars : p.stars))) && ratingWhy(p, pickTxt) ? '<p class="rwhy">' + esc(ratingWhy(p, pickTxt)) + '</p>' : "") +
      '<div class="pv-note ff-proj">We project <b>' + f1(p.proj) + '</b> ' + esc(UNIT[x.key] || "") + '</div>' +
      last10Strip(r) +
      ffWhyHtml(pickTxt, ffPropWhy(r, ffPropFacts(r)), p.cons || [], false) +
      (real ? '<div class="pvp ff-pvp"><div class="pv"><div class="pv-k">Our chance</div><div class="pv-v">' + pct(p.prob) + '</div></div><div class="pv-bar" title="Our chance compared with the chance the betting odds imply"><i style="width:' + (p.prob * 100).toFixed(1) + '%"></i><em style="left:' + (p.implied * 100).toFixed(1) + '%"></em></div><div class="pv right"><div class="pv-k">Needed to break even' + "" + '</div><div class="pv-v">' + pct(p.implied) + '</div></div></div>' : '') +
      (x.lastConfirmed && !isNaN(new Date(x.lastConfirmed)) ? '<p class="note muted line-checked">Line checked ' + pbTime(x.lastConfirmed) + '</p>' : '') +
      '<details class="more"><summary>Full factor breakdown</summary><div class="scroll">' + factorTable(p, "Same system as team picks: each factor has a weight and a signal, and together they set the stars. The price can then cap the stars. Data coverage " + pct(p.coverage) + ".") + '</div></details></article>';
  }
  // ---------- PLAYER PAGES + PROPS BOARD (v25.1) ----------
  const KNAME = { passYds: "Passing Yards", passTD: "Passing TDs", carries: "Rush Attempts", rushYds: "Rushing Yards", recYds: "Receiving Yards", rec: "Receptions", pts: "Points", reb: "Rebounds", ast: "Assists", threes: "3-Pointers Made", pra: "Pts + Reb + Ast", sog: "Shots on Goal", g: "Goals" };
  const KWORD = { passYds: "passing yards", passTD: "passing touchdowns", carries: "rush attempts", rushYds: "rushing yards", recYds: "receiving yards", rec: "catches", pts: "points", reb: "rebounds", ast: "assists", threes: "made threes", pra: "points, rebounds and assists", sog: "shots on goal", g: "goals" };
  const PGW = { G: "guards", F: "forwards", C: "centers", D: "defensemen", QB: "quarterbacks", RB: "running backs", WR: "wide receivers", TE: "tight ends" };
  const ordN = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th");
  const shortNm = (n) => String(n || "").replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, "").trim().split(" ").slice(-1)[0];
  const mdOf = (d) => { const m = String(d).split("-"); return +m[1] + "/" + +m[2]; };
  const stCls = (st) => /out|injured|doubtful|suspend/i.test(st) ? "o" : /questionable|day-to-day|probable|game time/i.test(st) && !/^active$/i.test(st) ? "q" : "a";
  const ppLogs = (L) => {
    const base = (window.PLAYER_PROPS && window.PLAYER_PROPS.leagues && window.PLAYER_PROPS.leagues[L] && window.PLAYER_PROPS.leagues[L].players) || {};
    const F = window.EDGELINE_FINALS; const extra = F && F.logs && F.logs[L];
    if (!extra) return base;
    const out = Object.assign({}, base);
    for (const [pid, games] of Object.entries(extra)) if (!out[pid] && games && games.length) { const box = finalBoxFor(L, pid); out[pid] = { name: box ? box.name : "", pos: box ? box.pos : null, team: box ? box.team : null, games }; }
    return out;
  };
  function finalBoxFor(L, pid) {
    const F = window.EDGELINE_FINALS; if (!F || !F.games) return null;
    let best = null;
    for (const g of Object.values(F.games)) { if (g.L !== L || !g.players || !g.players[pid]) continue; if (!best || g.date > best.g.date) best = { g, p: g.players[pid] }; }
    return best ? Object.assign({ gid: best.g.id, date: best.g.date, away: best.g.away, home: best.g.home }, best.p) : null;
  }
  const pSlug = (n) => "n-" + ppNorm(n).replace(/ /g, "-");
  let pidMemo = {};
  function pidMap(L) { // player name -> id, from logs, leaders, injuries, goalies and pitchers
    const m = pidMemo[L]; if (m && Date.now() - m.at < 15000) return m.map;
    const map = {}; const add = (id, name) => { const k = ppNorm(name); if (id && k && !map[k]) map[k] = String(id); };
    for (const [id, p] of Object.entries(ppLogs(L))) add(id, p.name);
    for (const g of (D.getLeague(L) || {}).games || []) for (const sd of ["away", "home"]) {
      for (const l of (g.leaders && g.leaders[sd]) || []) add(l.playerId, l.player);
      for (const f of ["injuries", "goalies", "probables"]) for (const i of (g[f] && g[f][sd]) || []) add(i.id, i.name);
    }
    pidMemo[L] = { at: Date.now(), map }; return map;
  }
  const playerHref = (L, name, pid, key) => "#/" + L + "/player/" + (pid || pidMap(L)[ppNorm(name)] || pSlug(name)) + (key ? "/" + key : "");
  // Everything we know about one player: name, position, team, next game, injury report entry, game log.
  function playerInfo(L, id) {
    const log = ppLogs(L)[id] || null, isSlug = /^n-/.test(String(id));
    const same = (pid, name) => (!isSlug && String(pid) === String(id)) || (isSlug && pSlug(name) === id);
    const games = ((D.getLeague(L) || {}).games || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    let hit = log ? { name: log.name, pos: log.pos, abbr: log.team } : null;
    if (!hit) for (const g of games) { for (const sd of ["away", "home"]) {
      const l = ((g.leaders && g.leaders[sd]) || []).find((x) => same(x.playerId, x.player)); if (l) hit = { name: l.player, pos: l.pos, abbr: g[sd].abbr };
      for (const f of ["injuries", "goalies", "probables"]) { const i = !hit && ((g[f] && g[f][sd]) || []).find((x) => same(x.id, x.name)); if (i) hit = { name: i.name, pos: i.pos || (f === "goalies" ? "G" : null), abbr: g[sd].abbr }; }
      const dp = (D.getLeague(L).games && g.mlbDepth && g.mlbDepth[sd]) || null; const lm = !hit && dp && (dp.lineup || []).concat(dp.pitcher ? [dp.pitcher] : []).find((x) => same(x.id, x.name)); if (lm) hit = { name: lm.name, pos: lm.pos || "P", abbr: g[sd].abbr };
      if (hit) break; } if (hit) break; }
    if (!hit && !isSlug && window.__tpPlayers && window.__tpPlayers[L + "|" + id]) hit = { ...window.__tpPlayers[L + "|" + id] }; // v25.2: players seen in a live box score
    if (!hit) return null;
    const mine = games.filter((g) => g.home.abbr === hit.abbr || g.away.abbr === hit.abbr);
    const g = mine.find((x) => x.state !== "post" && !isPast(L, x)) || mine[mine.length - 1] || null;
    const side = g ? (g.home.abbr === hit.abbr ? "home" : "away") : null, t = teamsOf(L).find((x) => x.abbr === hit.abbr) || null;
    return { id: String(id), L, ...hit, log, g, side, t, opp: g ? g[side === "home" ? "away" : "home"].abbr : null, inj: g ? PropsCore.statusIn(g, hit.name, isSlug ? null : id) : null };
  }
  const bigFace = (L, id, name, cls) => '<span class="ppf ' + cls + ' plface"><span class="ppf-ph"><span class="ppf-in">' + esc(ppInitials(name)) + '</span>' + (/^n-/.test(id) || !HS_SPORT[L] ? "" : '<img src="https://a.espncdn.com/i/headshots/' + HS_SPORT[L] + '/players/full/' + esc(id) + '.png" alt="" onerror="this.remove()">') + '</span></span>';
  // Hit rates. Each split shows only when the sample is big enough to mean something.
  function plSplits(pi, key, line) {
    const rows = ((pi.log && pi.log.games) || []).filter((x) => x.s[key] != null), out = [], used = new Set();
    const add = (k, rs, min, sub) => { if (rs.length >= min) out.push({ k, n: rs.length, over: line == null ? null : rs.filter((x) => x.s[key] > line).length, avg: rs.reduce((s, x) => s + x.s[key], 0) / rs.length, sub }); };
    const last = (n, min) => { const rs = rows.slice(0, n); if (rs.length >= min && !used.has(rs.length)) { used.add(rs.length); add("Last " + rs.length, rs, min); } };
    last(5, 5); last(10, 8); last(20, 15);
    if (!used.has(rows.length)) add("Season", rows, 5);
    if (pi.g && pi.g.state !== "post") {
      const h = rows.filter((x) => x.ha === "H"), a = rows.filter((x) => x.ha === "A");
      add("At home", h, 4); add("On the road", a, 4);
      const vs = rows.filter((x) => x.opp === pi.opp).concat(pi.log && pi.log.vs && pi.log.vs.opp === pi.opp ? pi.log.vs.games.filter((x) => x.s[key] != null) : []);
      add("vs " + pi.opp, vs, 3, pi.log && pi.log.vs && pi.log.vs.opp === pi.opp && pi.log.vs.games.length ? "since last season" : "this season");
    } else { add("At home", rows.filter((x) => x.ha === "H"), 4); add("On the road", rows.filter((x) => x.ha === "A"), 4); }
    return out;
  }
  function plBars(pi, key, line, side) {
    const pts = ((pi.log && pi.log.games) || []).filter((x) => x.s[key] != null).slice(0, 10).reverse(); if (pts.length < 3) return "";
    const max = Math.max(line != null ? line * 1.5 : 0, ...pts.map((q) => q.s[key]), 1), good = (v) => line == null ? true : side === "under" ? v < line : v > line;
    const hits = pts.filter((q) => good(q.s[key])).length;
    return '<section class="panel plp"><div class="ppg-h"><h3>Last ' + pts.length + ' games</h3>' + (line != null ? '<span><b>' + hits + " of " + pts.length + "</b> " + side + " " + line + "</span>" : "") + '</div><div class="plc">' +
      pts.map((q) => { const v = q.s[key]; return '<div class="plb' + (good(v) ? " hit" : "") + '"><div class="pla"><i style="height:' + Math.max(3, v / max * 100).toFixed(1) + '%"></i></div><b>' + (Math.round(v * 10) / 10) + '</b><span>' + (q.ha === "A" ? "@" : "") + esc(q.opp || "") + '</span><span>' + mdOf(q.d) + '</span></div>'; }).join("") +
      (line != null ? '<div class="plln"><em style="bottom:' + (line / max * 100).toFixed(1) + '%"></em></div>' : "") + '</div></section>';
  }
  function plRole(pi) {
    const L = pi.L, gs = (pi.log && pi.log.games) || [], out = [], pos = String(pi.pos || "").toUpperCase();
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const add = (label, vals, unit, min) => { vals = vals.filter((v) => v != null); if (vals.length < 5) return; const s = mean(vals), l5 = mean(vals.slice(0, 5)); if (s < (min || 0)) return; out.push({ label, s, l5, unit: unit || "", d: s ? (l5 - s) / s : 0 }); };
    const col = (k) => gs.map((x) => x.s[k]);
    if (L === "NBA") { add("Minutes", col("min")); add("Shots taken", col("fga")); }
    if (L === "NHL") { add("Ice time", col("toi"), " min"); add("Shots on goal", col("sog")); }
    if (L === "NFL") {
      const ro = window.PLAYER_CONTEXT && window.PLAYER_CONTEXT.roles && window.PLAYER_CONTEXT.roles.NFL && window.PLAYER_CONTEXT.roles.NFL[pi.id];
      if (ro) add("Snaps played", ro.map((x) => x[1]), "%");
      if (pos !== "QB") { if (ro) add("Target share", ro.map((x) => x[2]), "%", 5); add("Targets", col("tgt"), "", 1); }
      add("Carries", col("carries"), "", 1);
    }
    if (!out.length) return "";
    return '<section class="panel plp"><div class="ppg-h"><h3>' + (L === "NFL" ? "Snaps &amp; usage" : L === "NHL" ? "Ice time &amp; usage" : "Minutes &amp; usage") + '</h3><span>per game, last 5 vs season</span></div><div class="plro">' + out.map((x) => '<div class="plr"><span>' + esc(x.label) + '</span><b>' + f1(x.l5) + x.unit + (Math.abs(x.d) >= 0.08 ? ' <i class="' + (x.d > 0 ? "up" : "down") + '">' + (x.d > 0 ? "▲" : "▼") + '</i>' : "") + '</b><small>season ' + f1(x.s) + x.unit + "</small></div>").join("") + "</div></section>";
  }
  const DVK_ORDER = ["passYds", "passTD", "rushYds", "carries", "recYds", "rec", "pts", "reb", "ast", "threes", "g", "sog"];
  function plDvp(pi, key) { // only when the defense stands out: top 10 or bottom 10 in the league
    if (!pi.g || pi.g.state === "post") return "";
    const rows = [];
    for (const k of DVK_ORDER) { const c = PropsCore.dvp(window.PLAYER_CONTEXT, pi.L, pi.opp, pi.pos, k); if (!c || c.avg < (k === "threes" ? 3 : 1.5)) continue; const few = c.rank <= 10, many = c.rank > c.n - 10; if (!few && !many) continue; const r = many ? c.n - c.rank + 1 : c.rank;
      rows.push({ k, few, txt: pi.opp + " give up <b>" + c.avg + "</b> " + KWORD[k] + " a game to " + PGW[c.pos], rk: (r === 1 ? "" : ordN(r) + " ") + (few ? "fewest" : "most") + " in the " + pi.L }); }
    if (!rows.length) return "";
    rows.sort((a, b) => (b.k === key) - (a.k === key));
    return '<section class="panel plp"><div class="ppg-h"><h3>' + esc(pi.opp) + ' defense vs ' + PGW[PropsCore.dvp(window.PLAYER_CONTEXT, pi.L, pi.opp, pi.pos, rows[0].k).pos] + '</h3></div>' + rows.slice(0, 4).map((r) => '<div class="plf"><span>' + r.txt + '</span><em class="' + (r.few ? "tough" : "soft") + '">' + r.rk + "</em></div>").join("") + "</section>";
  }
  function plMates(pi, key) {
    if (!pi.g || pi.g.state === "post") return "";
    const L = pi.L, mine = ((pi.log && pi.log.games) || []).filter((x) => x.s[key] != null), rows = [];
    const leads = new Set(((pi.g.leaders && pi.g.leaders[pi.side]) || []).map((x) => ppNorm(x.player)));
    for (const i of (pi.g.injuries && pi.g.injuries[pi.side]) || []) {
      if (!i.name || ppNorm(i.name) === ppNorm(pi.name) || stCls(i.status || "") === "a") continue;
      const ip = String(i.pos || "").toUpperCase(); if ((L === "NFL" && !/^(QB|RB|FB|WR|TE|OT|OG|G|C|T|OL)$/.test(ip)) || (L === "NHL" && ip === "G")) continue;
      const gs = ((ppLogs(L)[i.id] || {}).games) || [], role = L === "NBA" ? gs.reduce((s, x) => s + (x.s.min || 0), 0) / (gs.length || 1) >= 18 : L === "NHL" ? gs.reduce((s, x) => s + (x.s.toi || 0), 0) / (gs.length || 1) >= 13 : gs.length >= 4;
      const lead = leads.has(ppNorm(i.name)); if (!lead && !(gs.length >= 5 && role)) continue;
      let split = "";
      const by = new Map(gs.map((x) => [x.d, x])), otherTeam = mine.some((x) => by.has(x.d) && by.get(x.d).opp !== x.opp);
      if (gs.length >= 5 && !otherTeam && mine.length) {
        const w = mine.filter((x) => by.has(x.d)), wo = mine.filter((x) => !by.has(x.d)), av = (a) => a.reduce((s, x) => s + x.s[key], 0) / a.length;
        if (w.length >= 5 && wo.length >= 5 && Math.abs(av(wo) - av(w)) >= 0.1 * av(w)) split = shortNm(pi.name) + " averages <b>" + f1(av(wo)) + "</b> " + KWORD[key] + " in " + wo.length + " games without him, " + f1(av(w)) + " with him";
      }
      rows.push({ i, lead, split, w: (split ? 2 : 0) + (stCls(i.status) === "o" ? 1 : 0) + (lead ? 1 : 0) });
    }
    if (!rows.length) return "";
    rows.sort((a, b) => b.w - a.w);
    return '<section class="panel plp"><div class="ppg-h"><h3>Teammate injuries</h3></div>' + rows.slice(0, 5).map((r) => '<div class="plm"><div><a class="plink" href="' + playerHref(L, r.i.name, r.i.id) + '">' + esc(r.i.name) + "</a>" + (r.i.pos ? " " + POS(r.i.pos) : "") + '<em class="plst ' + stCls(r.i.status) + '">' + esc(r.i.status) + "</em></div>" + (r.split ? "<p>" + r.split + "</p>" : "") + "</div>").join("") + "</section>";
  }

  // v25.2.3: finished-game box line and prop results on the player page (data from the finals snapshot).
  function plFinalGame(pi) {
    const F = window.EDGELINE_FINALS; if (!F || !F.games) return null;
    let best = null;
    for (const fg of Object.values(F.games)) {
      if (fg.L !== pi.L || !fg.players) continue;
      let p = fg.players[pi.id];
      if (!p && /^n-/.test(pi.id)) p = Object.values(fg.players).find((x) => ppNorm(x.name) === ppNorm(pi.name));
      if (!p) continue;
      if (p.team !== fg.home && p.team !== fg.away) continue;
      if (!best || fg.date > best.date) best = fg;
    }
    if (!best) return null;
    const p = best.players[pi.id] || Object.values(best.players).find((x) => ppNorm(x.name) === ppNorm(pi.name));
    return { fg: best, p };
  }
  function plBoxHtml(pi) {
    const hit = plFinalGame(pi); if (!hit) return "";
    const { fg, p } = hit, L = pi.L, s = p.s || {};
    const cells = [];
    const add = (lab, v) => { if (v != null && v !== "") cells.push([lab, String(v)]); };
    if (L === "NBA") { add("MIN", s.min); add("PTS", s.pts); add("REB", s.reb); add("AST", s.ast); add("FG", s.fg); add("3PT", s.tp); add("+/-", s.pm); }
    else if (L === "NFL") {
      if (p.roles && p.roles.pass) { add("C/ATT", s.ca); add("PASS YDS", s.passYds); add("PASS TD", s.passTD); add("INT", s.int); }
      if (p.roles && p.roles.rush) { add("CAR", s.carries); add("RUSH YDS", s.rushYds); add("RUSH TD", s.rushTD); }
      if (p.roles && p.roles.rec) { add("REC", s.rec); add("TGT", s.tgt); add("REC YDS", s.recYds); add("REC TD", s.recTD); }
    } else if (L === "NHL") {
      if (p.roles && p.roles.goalie) { add("SV", s.sv); add("SA", s.sa); add("SV%", s.svPct); add("GA", s.ga); add("TOI", s.toi); }
      else { add("G", s.g); add("A", s.ast); add("PTS", s.g != null || s.ast != null ? (s.g || 0) + (s.ast || 0) : null); add("SOG", s.sog); add("TOI", s.toi); add("+/-", s.pm); }
    } else if (L === "MLB") { add("H-AB", s.hab); add("HR", s.hr); add("RBI", s.rbi); add("IP", s.ip); add("K", s.k); add("ER", s.er); }
    let h = "";
    const when = ptDay(fg.date);
    if (cells.length) h += '<section class="panel plp plbox"><div class="ppg-h"><h3>Box line · ' + esc(fg.away) + " @ " + esc(fg.home) + '</h3><span>Final · ' + when + '</span></div><div class="plbx">' + cells.map(([k, v]) => '<div><span>' + esc(k) + "</span><b>" + esc(v) + "</b></div>").join("") + "</div></section>";
    // every prop line we had for this player in that game vs what he did
    const val = (k) => {
      if (k === "pra") return s.pts != null && s.reb != null && s.ast != null ? s.pts + s.reb + s.ast : null;
      if (k === "threes") { const m = String(s.tp || "").match(/^(\d+)/); return m ? +m[1] : null; }
      if (k === "pts" && L === "NHL") return s.g != null || s.ast != null ? (s.g || 0) + (s.ast || 0) : null;
      return s[k] != null ? Number(s[k]) : null;
    };
    const KN = { pts: "Points", reb: "Rebounds", ast: "Assists", threes: "Threes", pra: "Pts + Reb + Ast", passYds: "Passing yards", passTD: "Passing TDs", rushYds: "Rushing yards", recYds: "Receiving yards", rec: "Receptions", carries: "Carries", sog: "Shots on goal", g: "Goals" };
    const lines = (fg.props && fg.props[pi.id]) || {};
    const R = window.EDGELINE_LIVE_RECORD || {};
    const ours = ((R.props && R.props.picks) || []).filter((x) => x.L === L && String(x.gid) === String(fg.id) && (String(x.pid) === String(pi.id) || ppNorm(x.player) === ppNorm(pi.name)));
    const keys = [...new Set(Object.keys(lines).concat(ours.map((x) => x.key)))];
    const rows = [];
    for (const k of keys) {
      const line = lines[k] != null ? lines[k] : (ours.find((x) => x.key === k) || {}).line;
      const v = val(k); if (line == null || v == null) continue;
      const mine = ours.find((x) => x.key === k);
      let res = "";
      if (mine) { const hit = mine.pulled ? null : mine.side === "under" ? v < line : v > line; res = mine.pulled ? "Pulled" : v === line ? "Push" : hit ? "Hit" : "Miss"; }
      rows.push({ k, line, v, mine, res });
    }
    if (rows.length) {
      h += '<section class="panel plp plprops"><div class="ppg-h"><h3>Prop lines vs result</h3><span>' + esc(fg.away) + " @ " + esc(fg.home) + '</span></div><div class="plpr-h"><span>Prop</span><span>Line</span><span>Result</span><span>Our pick</span></div>' + rows.map((r) => '<div class="plpr-r' + (r.mine ? " ours" : "") + '"><span>' + esc(KN[r.k] || r.k) + "</span><span>" + esc(String(r.line)) + "</span><span>" + esc(String(r.v)) + "</span><span>" + (r.mine ? (r.mine.side === "under" ? "Under" : "Over") + ' <em class="' + (r.res === "Hit" ? "W" : r.res === "Miss" ? "L" : "V") + '">' + r.res + "</em>" : "") + "</span></div>").join("") + "</section>";
    }
    return h;
  }

  function viewPlayer() {
    const L = route.L, pi = playerInfo(L, route.id);
    if (!pi) return '<div class="empty">We don\'t have data on this player right now. <a href="#/' + L + '/proppicks">See the props board ›</a></div>';
    const g = pi.g, up = g && g.state !== "post" && !isPast(L, g), st = (pi.inj && pi.inj.status) || (up ? "Active" : ""), cls = stCls(st || "Active");
    const props = sortPropPicks(buildPropPicks(L).filter((r) => String(r.x.pid) === pi.id && (!g || String(r.g.id) === String(g.id))));
    const pos = String(pi.pos || "").toUpperCase(), has = (k) => ((pi.log && pi.log.games) || []).filter((x) => x.s[k] != null).length >= 3;
    const base = (L === "NFL" ? (pos === "QB" ? ["passYds", "passTD", "rushYds"] : pos === "RB" || pos === "FB" ? ["rushYds", "carries", "recYds", "rec"] : ["recYds", "rec"]) : L === "NBA" ? ["pts", "reb", "ast", "threes", "pra"] : L === "NHL" ? ["pts", "g", "ast", "sog"] : []).filter(has);
    const keys = props.map((r) => r.x.key).concat(base.filter((k) => !props.some((r) => r.x.key === k)));
    const key = keys.includes(route.tab) ? route.tab : keys[0], r = props.find((x) => x.x.key === key) || null;
    const line = r ? r.x.line : null, side = r ? r.p.side : null, rows = ((pi.log && pi.log.games) || []);
    let h = '<div class="pl">';
    h += '<div class="plcr">' + (g ? '<a href="#/' + L + "/game/" + g.id + '/matchup">‹ ' + esc(g.away.abbr) + " @ " + esc(g.home.abbr) + "</a>" : "") + (pi.t ? '<a href="#/' + L + "/team/" + pi.t.id + '">' + esc(pi.t.name) + "</a>" : "") + '<a href="#/' + L + '/proppicks">Props board</a></div>';
    h += '<section class="panel plhero"' + (pi.t ? tcStyle(L, pi.t) : "") + ">" + bigFace(L, pi.id, pi.name, cls) + '<div class="plh"><h1>' + esc(pi.name) + '</h1><div class="plhm">' + (pi.t ? logo(pi.t) : "") + "<span>" + esc(pi.abbr) + (pi.pos ? " · " + POS(pi.pos) : "") + "</span>" + (st ? '<em class="plst ' + cls + '">' + esc(st) + "</em>" : "") + "</div>" +
      (pi.inj && (pi.inj.detail || pi.inj.date) ? '<div class="plhi">' + [pi.inj.detail ? esc(pi.inj.detail) : "", injUpd(pi.inj.date)].filter(Boolean).join(" · ") + "</div>" : "") +
      (up ? '<div class="plhg">' + (g.state === "in" ? "Playing now" : "Next: " + ptDay(g.date) + " " + ptTime(g.date)) + " · " + (pi.side === "away" ? "@ " : "vs ") + esc(pi.opp) + "</div>" : "") + "</div></section>";
    if (cls === "o" && up && !props.length) h += '<p class="plnote">' + esc(shortNm(pi.name)) + " is listed " + esc(String(st).toLowerCase()) + ", so he has no prop picks for this game.</p>";
    h += plBoxHtml(pi);
    if (keys.length > 1) h += '<nav class="plk" aria-label="Stat">' + keys.map((k) => { const q = props.find((x) => x.x.key === k), av = ppAvg(pi.log, k); return '<a href="' + playerHref(L, pi.name, pi.id, k) + '" class="' + (k === key ? "on" : "") + '"><span>' + esc(KNAME[k]) + "</span><b>" + (q ? (q.p.side === "over" ? "Over " : "Under ") + q.x.line : av != null ? f1(av) + " avg" : "") + "</b>" + (q ? '<i class="stars">' + "★".repeat(q.p.stars) + '<span class="off">' + "★".repeat(5 - q.p.stars) + "</span></i>" : "<i>no line posted</i>") + "</a>"; }).join("") + "</nav>";
    if (r) {
      const p = r.p, real = p.priceSrc === "real", op = r.x.open, rec = PropsCore.isRecProp(r) && !p.pulled, pk = (side === "over" ? "Over " : "Under ") + line, head = ffHeadline(ffPropFacts(r));
      h += '<section class="panel plp plpick"><div class="plpt"><div><div class="pk-market">' + esc(r.x.label) + '</div><div class="plpv">' + pk + (real ? " <small>" + odds(p.odds) + "</small>" : "") + "</div></div><div class='plpr'>" + stars(p.stars) + "<b>" + RATING(p) + "</b>" + (rec ? '<em class="plrec">Recommended</em>' : "") + pulledTag(p) + "</div></div>" + pulledNote(p) + ffHeadHtml(head) +
        '<div class="plq"><div><span>We project</span><b>' + f1(p.proj) + "</b></div>" + (op != null ? "<div><span>Line opened</span><b>" + op + "</b></div><div><span>Line now</span><b>" + line + (line !== op ? ' <i class="mv">' + (line > op ? "▲" : "▼") + "</i>" : "") + "</b></div>" : "") + (real ? "<div><span>Our chance</span><b>" + pct(p.prob) + "</b></div><div><span>Needed at this price</span><b>" + pct(p.implied) + "</b></div>" : "") + "</div>" +
        ((real || !(p.leanStars != null && p.leanStars > (p.baseStars != null ? p.baseStars : p.stars))) && ratingWhy(p, pk) ? '<p class="rwhy">' + esc(ratingWhy(p, pk)) + "</p>" : "") + (real ? "" : '<p class="rwhy">No price is posted for this prop, so it can\'t be a recommended pick.</p>') +
        ffWhyHtml(pk, ffPropWhy(r, ffPropFacts(r)), p.cons || [], false) + (r.x.lastConfirmed ? '<p class="note muted line-checked">Line checked ' + pbTime(r.x.lastConfirmed) + "</p>" : "") + "</section>";
    }
    if (key) {
      const sp = plSplits(pi, key, line);
      if (sp.length) h += '<section class="panel plp"><div class="ppg-h"><h3>' + (line != null ? "How often the " + side + " hits" : esc(KNAME[key]) + " by split") + "</h3><span>" + (line != null ? (side === "over" ? "Over " : "Under ") + line + " " + KWORD[key] : "average per game") + '</span></div><div class="pls">' + sp.map((s) => { const k = line == null ? null : side === "over" ? s.over : s.n - s.over, q = k == null ? null : k / s.n; return '<div class="plt' + (q == null ? "" : q >= 0.6 ? " hot" : q <= 0.4 ? " cold" : "") + '"><span>' + esc(s.k) + "</span><b>" + (k == null ? f1(s.avg) : k + " of " + s.n) + "</b>" + (q == null ? "" : '<u><i style="width:' + Math.round(q * 100) + '%"></i></u>') + "<small>" + (k == null ? s.n + " games" : "avg " + f1(s.avg)) + (s.sub ? ", " + s.sub : "") + "</small></div>"; }).join("") + "</div></section>";
      h += '<div class="plcols">' + plBars(pi, key, line, side) + plRole(pi) + plDvp(pi, key) + plMates(pi, key) + "</div>";
    } else {
      const fs = g ? ppFaceStats(L, g, pi.side, { name: pi.name, pos: pi.pos, abbr: pi.abbr }) : [];
      if (fs.length) h += '<section class="panel plp"><div class="ppg-h"><h3>This season</h3></div><div class="plro">' + fs.map((s) => '<div class="plr"><span>' + esc(s.t) + "</span><b>" + esc(s.v) + "</b></div>").join("") + "</div></section>";
      else if (!plFinalGame(pi)) h += '<p class="plnote">No game-by-game stats are available for ' + esc(pi.name) + " in our free data yet.</p>";
      h += '<div class="plcols">' + (rows.length ? "" : plDvp(pi, null)) + "</div>";
    }
    return h + "</div>";
  }
  // One prop tile, used on the game page and the props board. Tapping it opens the player on that stat.
  function propTile(r, board) {
    const L = r.L, n = r.p.stars, l = r.h.l10, k = r.p.side === "over" ? l.hits : l.n - l.hits, st = r.status, rec = PropsCore.isRecProp(r) && !r.p.pulled;
    const img = HS_SPORT[L] ? '<img src="https://a.espncdn.com/i/headshots/' + HS_SPORT[L] + "/players/full/" + esc(r.x.pid) + '.png" alt="" loading="lazy" onerror="this.remove()">' : "";
    return '<a class="ppt' + (n >= 3 ? " s3" : "") + (rec ? " rec" : "") + '" href="' + playerHref(L, r.log.name, r.x.pid, r.x.key) + '"><span class="ppt-h"><span class="ppf-ph sm"><span class="ppf-in">' + esc(ppInitials(r.log.name)) + "</span>" + img + '</span><span class="ppt-n"><b>' + esc(r.log.name) + "</b><span>" + esc(r.tm.abbr) + (r.log.pos ? " · " + POS(r.log.pos) : "") + (st && !/^active$/i.test(st) ? ' · <span class="ppq">' + esc(st) + "</span>" : "") + "</span></span></span>" +
      (board ? '<span class="ppt-g">' + esc(r.a.ta.abbr) + " @ " + esc(r.a.th.abbr) + " · " + ptDay(r.g.date) + "</span>" : "") +
      '<span class="ppt-m">' + esc(r.x.label) + '</span><span class="ppt-l">' + (r.p.side === "over" ? "Over " : "Under ") + esc(r.p.line) + (r.p.priceSrc === "real" ? " <small>" + odds(r.p.odds) + "</small>" : "") + "</span>" +
      (l.n >= 5 ? '<span class="ppt-p"><b>' + k + " of " + l.n + "</b> last " + l.n + " " + r.p.side + "</span>" : "") + '<span class="ppt-p">We project <b>' + f1(r.p.proj) + "</b></span>" +
      '<span class="ppt-f"><span class="pstn' + (n >= 4 ? " hi" : n <= 2 ? " lo" : "") + '">' + n + '★</span><span>' + (r.p.pulled ? "Pulled" : rec ? '<b class="ppr">Recommended</b>' : n <= 2 ? "Pass" : esc(RATING(r.p))) + "</span></span></a>";
  }
  function viewPropPicks() {
    const L = route.L, f = ui.pb || (ui.pb = { all: false, game: "all", stat: "all", side: "all", stars: 1, rec: false });
    const withProps = LEAGUES.filter((x) => (D.getLeague(x) || {}).games && D.getLeague(x).games.length && buildPropPicks(x).length);
    if (!f.all && !withProps.includes(L)) return '<div class="pagehead"><div><h1>Props board</h1></div></div>' + (withProps.length ? '<div class="pbf"><label><span>League</span><select id="pbL"><option value="' + L + '" selected>' + L + '</option><option value="all">All leagues</option>' + withProps.map((x) => '<option value="' + x + '">' + x + "</option>").join("") + "</select></label></div>" : "") + '<div class="empty">No player prop lines are posted for ' + L + " right now. Sportsbooks usually post props a day or two before each game.</div>";
    const all = (f.all ? withProps : [L]).flatMap((x) => buildPropPicks(x));
    const gm = new Map(); for (const r of all) if (!gm.has(r.L + "|" + r.g.id)) gm.set(r.L + "|" + r.g.id, r);
    const games = [...gm.entries()].sort((a, b) => a[1].g.date.localeCompare(b[1].g.date)), stats = [...new Set(all.map((r) => r.x.label))];
    if (f.game !== "all" && !gm.has(f.game)) f.game = "all"; if (f.stat !== "all" && !stats.includes(f.stat)) f.stat = "all";
    const list = sortPropPicks(all.filter((r) => (f.game === "all" || r.L + "|" + r.g.id === f.game) && (f.stat === "all" || r.x.label === f.stat) && (f.side === "all" || r.p.side === f.side) && r.p.stars >= f.stars && (!f.rec || (PropsCore.isRecProp(r) && !r.p.pulled))));
    const lim = ui.pbLimit || 24, shown = list.slice(0, lim), nRec = all.filter((r) => PropsCore.isRecProp(r) && !r.p.pulled).length, meta = D.propsMeta();
    const sel = (id, lab, opts, v) => '<label><span>' + lab + '</span><select id="' + id + '">' + opts.map(([k, n]) => '<option value="' + esc(k) + '"' + (String(k) === String(v) ? " selected" : "") + ">" + esc(n) + "</option>").join("") + "</select></label>";
    let h = '<div class="pagehead"><div><h1>Props board</h1><p class="sub">' + all.length + " props, strongest first" + (nRec ? " · " + nRec + " recommended" : "") + (meta ? " · lines checked " + pbTime(meta.fetchedAt) : "") + "</p></div></div>";
    h += '<div class="pbf">' + sel("pbL", "League", [["all", "All leagues"]].concat(withProps.map((x) => [x, x])), f.all ? "all" : L) + sel("pbG", "Game", [["all", "All games"]].concat(games.map(([k, r]) => [k, r.a.ta.abbr + " @ " + r.a.th.abbr + " " + ptDay(r.g.date)])), f.game) + sel("pbS", "Stat", [["all", "All stats"]].concat(stats.map((s) => [s, s])), f.stat) + sel("pbO", "Side", [["all", "Over and under"], ["over", "Over"], ["under", "Under"]], f.side) + sel("pbR", "Stars", [[1, "All stars"], [2, "2★ and up"], [3, "3★ and up"], [4, "4★ and up"], [5, "5★ only"]], f.stars) +
      '<button type="button" id="pbRec" class="pbrec' + (f.rec ? " on" : "") + '" aria-pressed="' + f.rec + '">Recommended only</button></div>';
    if (!list.length) return h + '<div class="empty">' + (f.rec && !nRec ? "No recommended props right now. A prop needs 4+ stars and a good posted price." + (!f.all && L === "NFL" ? " NFL prop prices aren't posted in our free data, so NFL props can't be recommended." : "") : "No props match these filters.") + "</div>";
    h += '<div class="pbn">' + (list.length === all.length ? "" : list.length + " match" + (list.length === 1 ? "es" : "")) + '</div><div class="ppgrid">' + shown.map((r) => propTile(r, true)).join("") + "</div>";
    if (list.length > shown.length) h += '<div class="center"><button type="button" class="btn big" id="pbMore">Show more (' + (list.length - shown.length) + ")</button></div>";
    return h;
  }
  // #/L/props opens the same board.
  function viewProps() { return viewPropPicks(); }

  // ---------- STANDINGS (Spread / Moneyline / Totals) ----------
  const teamsOf = (L) => Object.values(D.getLeague(L).teams);
  const statOf = (t, name) => { const s = (t.seasonStats || []).find((x) => x.name === name); return s ? s.value : null; };
  function viewStandings() {
    const L = route.L, lg = D.getLeague(L), mode = ui.standMode;
    const confs = [...new Set(teamsOf(L).map((t) => t.conference))];
    const tb = (t) => D.getTeamBetting(L, t);
    const sg = (a) => (a > 0 ? "+" : "") + a;
    // [header, extra-column?, cell fn(t, b, r), align]
    const COLS = {
      spread: [["SU", 0, (t, b, r) => esc(r.overall || "—"), "c"], ["ATS", 0, (t, b) => V(b, rec(b.ats.overall)), "c"], ["ATS %", 0, (t, b) => V(b, pct(rpct(b.ats.overall), 1)), "num"], ["Last 5 ATS", 0, (t, b) => b.ats.last5 && b.ats.last5.length ? dots(b.ats.last5) : "", ""], ["Cover margin", 1, (t, b) => V(b, sg(b.atsDiff)), "num"], ["Home ATS", 1, (t, b) => V(b, rec(b.ats.home)), "c"], ["Away ATS", 1, (t, b) => V(b, rec(b.ats.road)), "c"], ["As fav", 1, (t, b) => V(b, rec(b.ats.fav)), "c"], ["As dog", 1, (t, b) => V(b, rec(b.ats.dog)), "c"], ["Units", 1, (t, b) => V(b, sg(b.atsUnits)), "num"]],
      moneyline: [["W-L", 0, (t, b, r) => esc(r.overall || "—"), "c"], ["Win %", 0, (t, b, r) => r.pct != null ? r.pct.toFixed(3) : "—", "num"], ["Home", 0, (t, b, r) => esc(r.home || "—"), "c"], ["Road", 0, (t, b, r) => esc(r.road || "—"), "c"], ["Streak", 0, (t, b, r) => esc(r.streak || "—"), "c"], ["Last 5", 0, (t) => dots(t.last5 ? t.last5.map((x) => x.result) : null), ""], ["Last 10", 1, (t, b, r) => esc(r.l10 || "—"), "c"], ["Pythagorean", 1, (t, b, r) => '<span class="drv">' + pct(r.pyth, 1) + "</span>", "num"], ["ML units", 1, (t, b) => V(b, sg(b.mlUnits)), "num"]],
      totals: [["O-U-P", 0, (t, b) => V(b, rec(b.ou.overall)), "c"], ["Over %", 0, (t, b) => V(b, pct(rpct(b.ou.overall), 1)), "num"], ["Points for / G", 0, (t, b, r) => '<span class="drv">' + f1(r.pfpg) + "</span>", "num"], ["Points against / G", 0, (t, b, r) => '<span class="drv">' + f1(r.papg) + "</span>", "num"], ["Home O/U", 1, (t, b) => V(b, rec(b.ou.home)), "c"], ["Road O/U", 1, (t, b) => V(b, rec(b.ou.road)), "c"], ["Avg vs close", 1, (t, b) => V(b, sg(b.avgTotalVsClose)), "num"], ["O/U units", 1, (t, b) => V(b, sg(b.ouUnits)), "num"]],
    }[mode];
    const real = D.betSrc(L) === "real";
    const betGamesTxt = (LL) => LL === "NFL" ? window.NFLVERSE_DATA.seasonGames + " games through " + window.NFLVERSE_DATA.lastGameDate : (window.TEAM_BETTING.leagues[LL].gamesWithClosingLine + " finished games through " + window.TEAM_BETTING.leagues[LL].lastGameDate);
    let h = `<div class="pagehead"><div><h1>${L} standings</h1><p class="sub">${lg.seasonYear} season</p></div></div>
      <div class="toolbar"><div class="seg" id="stSeg">${[["spread", spreadName(L) + " (ATS)"], ["moneyline", "Win-loss"], ["totals", "Over / Under"]].map(([k, n]) => `<button data-k="${k}" class="${mode === k ? "on" : ""}">${n}</button>`).join("")}</div><button class="btn" id="stAll">${ui.standAll ? "Fewer columns" : "More columns"}</button></div>
      <p class="datanote">${real ? "Records are real. ATS, over/under and units are real too, computed from closing lines (" + betGamesTxt(L) + ")." : "Win-loss records are real."}</p>`;
    for (const c of confs) {
      let ts = teamsOf(L).filter((t) => t.conference === c);
      if (mode === "spread") ts.sort((a, b) => (rpct(tb(b).ats.overall) - rpct(tb(a).ats.overall)));
      else if (mode === "moneyline") ts.sort((a, b) => (b.rec.pct ?? 0) - (a.rec.pct ?? 0));
      else ts.sort((a, b) => (rpct(tb(b).ou.overall) - rpct(tb(a).ou.overall)));
      h += `<div class="panel"><h3>${esc(c)}</h3><div class="scroll"><table class="grid${ui.standAll ? " showx" : ""}"><thead><tr><th>#</th><th>Team</th>${COLS.map((c2) => `<th class="${c2[3]}${c2[1] ? " x" : ""}">${c2[0]}</th>`).join("")}</tr></thead><tbody>`;
      ts.forEach((t, i) => { const b = tb(t), r = t.rec; h += `<tr><td>${i + 1}</td><td>${teamLink(L, t)}</td>${COLS.map((c2) => `<td class="${c2[3]}${c2[1] ? " x" : ""}">${c2[2](t, b, r)}</td>`).join("")}</tr>`; });
      h += "</tbody></table></div></div>";
    }
    return h;
  }

  // ---------- RANKINGS ----------
  function power(L, t) { const r = t.rec; const scale = { NFL: 10, NBA: 10, NHL: 1, MLB: 1 }[L]; return (r.pct ?? 0.5) * 0.5 + (0.5 + (r.diffpg ?? 0) / scale / 2) * 0.35 + (r.l10Pct ?? r.pct ?? 0.5) * 0.15; }
  function viewRankings() {
    const L = route.L; const ts = teamsOf(L); const tbf = (t) => D.getTeamBetting(L, t);
    const mode = ui.rankMode;
    const MODES = [["power", "Power ranking"], ["ats", "Against the spread"], ["over", "Over / Under"], ["home", "Best at home"], ["road", "Best on the road"]];
    const defs = {
      power: [ts.slice().sort((a, b) => power(L, b) - power(L, a)), [["Record", (t) => esc(t.rec.overall || "—")], ["Margin / game", (t) => f1(t.rec.diffpg)], ["Score", (t) => (power(L, t) * 100).toFixed(1)]], "Power ranking = 50% win rate + 35% scoring margin per game + 15% recent form (" + (L === "NFL" ? "season win rate, since the NFL standings have no last-10 record" : "last 10 games") + "), all from real records."],
      ats: [ts.slice().sort((a, b) => rpct(tbf(b).ats.overall) - rpct(tbf(a).ats.overall)), [["ATS record", (t) => V(tbf(t), rec(tbf(t).ats.overall))], ["Cover %", (t) => V(tbf(t), pct(rpct(tbf(t).ats.overall)))], ["Cover margin", (t) => V(tbf(t), tbf(t).atsDiff)]], "ATS ranking is real (closing lines)."],
      over: [ts.slice().sort((a, b) => rpct(tbf(b).ou.overall) - rpct(tbf(a).ou.overall)), [["Over-Under-Push", (t) => V(tbf(t), rec(tbf(t).ou.overall))], ["Over %", (t) => V(tbf(t), pct(rpct(tbf(t).ou.overall)))]], "Over ranking is real (closing lines)."],
      home: [ts.slice().sort((a, b) => (b.rec.homePct ?? 0) - (a.rec.homePct ?? 0)).slice(0, 10), [["Home", (t) => esc(t.rec.home || "—")], ["Road", (t) => esc(t.rec.road || "—")]], "Top 10 by home win rate (real)."],
      road: [ts.slice().sort((a, b) => (b.rec.roadPct ?? 0) - (a.rec.roadPct ?? 0)).slice(0, 10), [["Road", (t) => esc(t.rec.road || "—")], ["Home", (t) => esc(t.rec.home || "—")]], "Top 10 by road win rate (real)."],
    }[mode];
    const [arr, cols, note] = defs;
    return `<div class="pagehead"><div><h1>${L} rankings</h1><p class="sub">${D.getLeague(L).seasonYear} season</p></div></div>
      <div class="toolbar"><div class="seg wrap" id="rkSeg">${MODES.map(([k, n]) => `<button data-k="${k}" class="${mode === k ? "on" : ""}">${n}</button>`).join("")}</div></div>
      <p class="datanote">${note}</p>
      <div class="panel"><div class="scroll"><table class="grid"><thead><tr><th>#</th><th>Team</th>${cols.map((c) => `<th class="num">${c[0]}</th>`).join("")}</tr></thead><tbody>${arr.map((t, i) => `<tr><td>${i + 1}</td><td>${teamLink(L, t)}</td>${cols.map((c) => `<td class="num">${c[1](t)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`;
  }

  // ---------- ADVANCED METRICS ----------
  const ADV = {
    NFL: { real: [["PF/G", (t) => f1(t.rec.pfpg), "derived"], ["PA/G", (t) => f1(t.rec.papg), "derived"], ["Yds/G", (t) => statOf(t, "yardsPerGame")], ["Yds allowed/G", (t) => statOf(t, "yardsPerGameAllowed")], ["Pass Y/G", (t) => statOf(t, "passingYardsPerGame")], ["Rush Y/G", (t) => statOf(t, "rushingYardsPerGame")], ["Pyth %", (t) => pct(t.rec.pyth, 1), "derived"]],
      smp: [], _smpOld: [["Off EPA/play", (e) => e.offEPA], ["Def EPA/play", (e) => e.defEPA], ["Success %", (e) => e.successRate], ["Yds/play", (e) => e.yardsPerPlay], ["Plays/G (pace)", (e) => e.playsPerGame], ["Sec/play", (e) => e.secPerPlay]],
      sit: [["Primetime ATS", (b) => rec(b.situational.primetime)], ["After bye ATS", (b) => rec(b.situational.afterBye)], ["After loss ATS", (b) => rec(b.situational.afterLoss)], ["Division ATS", (b) => rec(b.situational.division)], ["Short rest ATS", (b) => rec(b.situational.shortRest)], ["Cold outdoor ATS", (b) => rec(b.situational.outdoorsCold)]] },
    NBA: { real: [["PPG", (t) => statOf(t, "avgPoints") ?? f1(t.rec.pfpg)], ["Opp PPG", (t) => statOf(t, "avgPointsAgainst") ?? f1(t.rec.papg)], ["FG%", (t) => statOf(t, "fieldGoalPct")], ["3P%", (t) => statOf(t, "threePointFieldGoalPct")], ["REB", (t) => statOf(t, "avgRebounds")], ["AST", (t) => statOf(t, "avgAssists")], ["TOV", (t) => statOf(t, "avgTotalTurnovers")], ["Pyth %", (t) => pct(t.rec.pyth, 1), "derived"]],
      smp: [], _smpOld: [["ORtg", (e) => e.offRtg], ["DRtg", (e) => e.defRtg], ["Net Rtg", (e) => e.netRtg], ["Pace", (e) => e.pace], ["eFG%", (e) => e.efgPct]],
      sit: [["B2B ATS", (b) => rec(b.situational.backToBack)], ["3-in-4 ATS", (b) => rec(b.situational.threeInFour)], ["Rest adv ATS", (b) => rec(b.situational.restAdv)], ["After loss ATS", (b) => rec(b.situational.afterLoss)]] },
    NHL: { real: [["GF/G", (t) => statOf(t, "avgGoals") ?? f1(t.rec.pfpg)], ["GA/G", (t) => statOf(t, "avgGoalsAgainst") ?? f1(t.rec.papg)], ["Shots/G", (t) => statOf(t, "avgShots")], ["Shots agst/G", (t) => statOf(t, "avgShotsAgainst")], ["Shot share", (t) => { const a = parseFloat(statOf(t, "avgShots")), b = parseFloat(statOf(t, "avgShotsAgainst")); return a && b ? (a / (a + b) * 100).toFixed(1) + "%" : null; }, "derived"], ["PP%", (t) => statOf(t, "powerPlayPct")], ["PK%", (t) => statOf(t, "penaltyKillPct")], ["Pyth %", (t) => pct(t.rec.pyth, 1), "derived"]],
      smp: [], _smpOld: [["Corsi %", (e) => e.corsiPct], ["xGF/60", (e) => e.xGF60], ["xGA/60", (e) => e.xGA60], ["PDO", (e) => e.pdo]],
      sit: [["B2B ATS", (b) => rec(b.situational.backToBack)], ["3-in-4 ATS", (b) => rec(b.situational.threeInFour)], ["Rest adv", (b) => rec(b.situational.restAdv)], ["After loss", (b) => rec(b.situational.afterLoss)]] },
    MLB: { real: [["RS/G", (t) => f1(t.rec.pfpg), "derived"], ["RA/G", (t) => f1(t.rec.papg), "derived"], ["Home", (t) => t.rec.home], ["Road", (t) => t.rec.road], ["L10", (t) => t.rec.l10], ["Pyth %", (t) => pct(t.rec.pyth, 1), "derived"]],
      smp: [["Team ERA", (e) => e.teamERA], ["Team OPS", (e) => e.teamOPS], ["WHIP", (e) => e.whip ?? "—"], ["K/9", (e) => e.k9 ?? "—"], ["Pitches/G", (e) => e.pitchesPerGame]],
      sit: [["After loss", (b) => rec(b.situational.afterLoss)]] },
  };
  function viewAdvanced() {
    let L = route.L, cfg = ADV[L], lg = D.getLeague(L);
    const ts = teamsOf(L).sort((a, b) => (b.rec.diffpg ?? 0) - (a.rec.diffpg ?? 0));
    cfg = Object.assign({}, cfg, { real: cfg.real.filter((c) => ts.some((t) => { const v = c[1](t); return v != null && v !== "—" && v !== ""; })) }); // v9: hide columns the free feed has for no team
    let h = "";
    h += `<div class="panel"><h3>Team efficiency & pace — ${L} ${lg.seasonYear}</h3><div style="overflow-x:auto"><table class="grid"><thead><tr><th>Team</th>${cfg.real.map((c) => `<th class="num">${c[0]} ${c[2] ? B(c[2]) : ""}</th>`).join("")}${cfg.smp.map((c) => `<th class="num">${c[0]}</th>`).join("")}</tr></thead><tbody>${ts.map((t) => { const e = D.getTeamEfficiency(L, t); return `<tr><td>${teamLink(L, t)}</td>${cfg.real.map((c) => { const v = c[1](t); return `<td class="num">${v == null || v === "—" ? NA() : esc(v)}</td>`; }).join("")}${cfg.smp.map((c) => `<td class="num">${V(e, c[1](e))}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div></div>`;
    h += `<div class="panel"><h3>Situational ATS & totals splits ${SB(L)}</h3><div style="overflow-x:auto"><table class="grid"><thead><tr><th>Team</th>${cfg.sit.map((c) => `<th class="c">${c[0]}</th>`).join("")}<th class="c">ATS fav</th><th class="c">ATS dog</th><th class="c">O/U home</th><th class="c">O/U road</th><th class="c">O/U fav</th><th class="c">O/U dog</th><th class="num">Avg total vs close</th></tr></thead><tbody>${ts.map((t) => { const b = D.getTeamBetting(L, t); return `<tr><td>${teamLink(L, t)}</td>${cfg.sit.map((c) => `<td class="c">${V(b, c[1](b))}</td>`).join("")}<td class="c">${V(b, rec(b.ats.fav))}</td><td class="c">${V(b, rec(b.ats.dog))}</td><td class="c">${V(b, rec(b.ou.home))}</td><td class="c">${V(b, rec(b.ou.road))}</td><td class="c">${V(b, rec(b.ou.fav))}</td><td class="c">${V(b, rec(b.ou.dog))}</td><td class="num">${V(b, b.avgTotalVsClose)}</td></tr>`; }).join("")}</tbody></table></div></div>`;
    // Market panel: public / sharp / RLM / line movement / key numbers / rest / weather
    const up = lg.games.filter((g) => g.state === "pre");
    if (up.length) {
      const kn = D.getKeyNumbers();
      h += `<div class="panel"><h3>Market, rest & weather board — upcoming games</h3><div style="overflow-x:auto"><table class="grid"><thead><tr><th>Game</th><th>Line move</th><th class="c">Spread bets / money (${esc(a0Home(L))})</th><th class="c">Total bets / money (over)</th><th class="c">ML bets / money (${esc(a0Home(L))})</th>${L === "NFL" && D.getKeyNumbers().src === "real" ? "<th>Key #</th>" : ""}<th class="c">Rest A / H ${B("derived")}</th><th>Weather</th></tr></thead><tbody>${up.map((g) => { const a = analyze(L, g); if (!a) return ""; const o = g.odds || {}; const pb = a.pb;
        const pc = (mk, sd) => { const m = pb && pb.markets[mk]; return m && m[sd] && m[sd].bets != null ? m[sd].bets + "% / " + m[sd].money + "%" : ""; };
        const rA = D.getRest(L, g, "away"), rH = D.getRest(L, g, "home");
        const key = L === "NFL" && o.spreadHome != null ? M.CFG.NFL.keyNums.filter((k) => Math.abs(Math.abs(o.spreadHome) - k) <= 0.5).map((k) => k + " (push " + kn.NFL[k] + "%" + (kn.NFLmargin ? ", " + kn.NFLmargin[k] + "% of games land on " + k : "") + ")").join(", ") : "";
        const mv = (x, y) => x == null || y == null ? "—" : x === y ? ln(y) + " =" : ln(x) + " to " + ln(y) + (y < x ? ' <span class="up">▼</span>' : ' <span class="down">▲</span>');
        return `<tr><td><a href="#/${L}/game/${g.id}/movement">${esc(a.ta.abbr)} @ ${esc(a.th.abbr)}</a><div class="note">${dlabel(dkey(g.date))}</div></td><td>Sprd ${mv(o.open?.spreadHome, o.spreadHome)}<br>Tot ${o.open?.total == null ? "" : o.open.total + " to "}${o.total ?? "–"}</td>
        <td class="c">${pc("spread", "home")}</td><td class="c">${pc("total", "over")}</td><td class="c">${pc("moneyline", "home")}</td>${L === "NFL" ? `<td>${key && kn.src === "real" ? key : "—"}</td>` : ""}
        <td class="c">${rA ? rA.days + (rA.b2b ? " B2B" : "") : "—"} / ${rH ? rH.days + (rH.b2b ? " B2B" : "") : "—"}</td><td>${a.wx.indoor ? "Indoor" : a.wx.temp != null ? a.wx.temp + "°F, gust " + (a.wx.gust ?? "—") + ", precip " + (a.wx.precip ?? "—") + "%" : NA()}</td></tr>`; }).join("")}</tbody></table></div>
        <p class="note">Bets / money = share of bets vs share of dollars bet. Public betting columns show the share of bets and the share of money; a blank cell means no splits are posted for that game yet. ${L === "NHL" || L === "MLB" ? "Puck/run line is fixed at ±1.5; price moves instead of the number." : ""}${L === "NFL" && kn.src === "real" ? " Key numbers: real push rates when the closing line sat exactly on the number, and share of games decided by exactly that margin (" + window.NFLVERSE_DATA.histMeta.games + " games)." : ""}</p></div>`;
    }
    return h;
  }

  // ---------- TRENDS & INSIGHTS (rule-based; no AI API wired in) ----------
  function teamInsights(L) {
    const out = [];
    for (const t of teamsOf(L)) {
      const r = t.rec;
      const st = r.streak || ""; const n = parseInt(st.slice(1)) || 0;
      if (n >= 4) out.push({ t, txt: `${t.name} are on a ${n}-game ${st[0] === "W" ? "winning" : "losing"} streak.`, conf: Math.min(90, 55 + n * 4), src: "real" });
      if (r.homePct != null && r.roadPct != null && Math.abs(r.homePct - r.roadPct) >= 0.25) out.push({ t, txt: `${t.name}: big home/road split, ${r.home} at home vs ${r.road} on the road.`, conf: Math.round(55 + Math.abs(r.homePct - r.roadPct) * 60), src: "real" });
      if (r.pyth != null && r.pct != null && Math.abs(r.pyth - r.pct) >= 0.08) out.push({ t, txt: `${t.name} ${r.pct > r.pyth ? "are outperforming" : "are underperforming"} their scoring margin (record ${r.pct.toFixed(3)} vs Pythagorean ${r.pyth.toFixed(3)}), which often regresses.`, conf: Math.round(50 + Math.abs(r.pyth - r.pct) * 150), src: "derived" });
      if (r.l10Pct != null && (r.l10Pct >= 0.8 || r.l10Pct <= 0.2)) out.push({ t, txt: `${t.name} are ${r.l10} in their last 10.`, conf: 65, src: "real" });
      const b = D.getTeamBetting(L, t), ap = rpct(b.ats.overall);
      if (ap >= 0.62 || ap <= 0.38) out.push({ t, txt: `${t.name} are ${rec(b.ats.overall)} ATS this season (${pct(ap)}).`, conf: Math.round(50 + Math.abs(ap - 0.5) * 120), src: b.src });
      const dp = rpct(b.ats.dog); if (b.ats.dog[0] + b.ats.dog[1] >= 4 && dp >= 0.7) out.push({ t, txt: `${t.name} are ${rec(b.ats.dog)} ATS as an underdog.`, conf: 60, src: b.src });
      const op = rpct(b.ou.overall); if (op >= 0.64 || op <= 0.36) out.push({ t, txt: `${t.name} games have gone ${op > 0.5 ? "OVER" : "UNDER"} in ${op > 0.5 ? b.ou.overall[0] : b.ou.overall[1]} of ${b.ou.overall[0] + b.ou.overall[1]} decisions.`, conf: Math.round(50 + Math.abs(op - 0.5) * 110), src: b.src });
    }
    return out.sort((a, b) => b.conf - a.conf);
  }
  const insightHtml = (i) => `<div class="insight"><span class="cf" data-tip="How unusual the pattern is (not a win probability)">${i.conf >= 70 ? "Strong pattern" : i.conf >= 60 ? "Notable" : "Mild"}</span>${i.t ? teamLink(route.L, i.t) + " " : ""}${esc(i.txt)} ${B(i.src)}</div>`;
  function viewTrends() {
    const L = route.L;
    const teamLinkByAbbr = (LL, abbr) => { const t = teamsOf(LL).find((x) => x.abbr === abbr); return t ? '<a href="#/' + LL + '/team/' + t.id + '">' + esc(t.name) + ' ›</a>' : ""; };
    let h = window.TrendsUI ? window.TrendsUI.renderView(L, ui, { teamLinkByAbbr }) : '<div class="empty">Trends module not loaded.</div>';
    const props = buildProps(L).filter((r) => r.pl.src === "real" && r.pl.hitSrc === "real" && r.pl.hitL10[1] >= 5 && (r.pl.hitL10[0] / r.pl.hitL10[1] >= 0.7 || r.pl.hitL10[0] / r.pl.hitL10[1] <= 0.3)).slice(0, 20);
    if (props.length) h += `<details class="panel fold"><summary><h3>Player prop trends <span class="muted">· real sportsbook lines, real game logs</span></h3></summary><div class="body">${props.map((r) => { const over = r.pl.hitL10[0] / r.pl.hitL10[1] >= 0.7; return `<div class="insight"><span class="cf">${over ? "Over" : "Under"} trend</span><b>${esc(r.ld.player)}</b> (${esc(r.tm.abbr)}) went over ${r.pl.line} ${esc(r.type.toLowerCase())} in ${r.pl.hitL10[0]} of his last ${r.pl.hitL10[1]} games (${r.pl.hitL5[0]} of last ${r.pl.hitL5[1]}). <a href="#/${L}/game/${r.g.id}/props">${esc(r.a.ta.abbr)} @ ${esc(r.a.th.abbr)} ›</a></div>`; }).join("")}</div></details>`;
    return h;
  }

  // ---------- RECORDS ----------
  function viewRecords() {
    const L = route.L, ts = teamsOf(L);
    const best = (f, cmp) => ts.filter((t) => f(t) != null).sort((a, b) => cmp(f(a), f(b)))[0];
    const longest = ts.map((t) => ({ t, n: parseInt((t.rec.streak || "").slice(1)) || 0, w: (t.rec.streak || "")[0] })).filter((x) => x.w === "W").sort((a, b) => b.n - a.n)[0];
    const rows = [["Best record", best((t) => t.rec.pct, (a, b) => b - a), (t) => t.rec.overall], ["Best home record", best((t) => t.rec.homePct, (a, b) => b - a), (t) => t.rec.home], ["Best road record", best((t) => t.rec.roadPct, (a, b) => b - a), (t) => t.rec.road], ["Best scoring margin / game", best((t) => t.rec.diffpg, (a, b) => b - a), (t) => f1(t.rec.diffpg)], ["Most points scored / game", best((t) => t.rec.pfpg, (a, b) => b - a), (t) => f1(t.rec.pfpg)], ["Fewest allowed / game", best((t) => t.rec.papg, (a, b) => a - b), (t) => f1(t.rec.papg)]];
    const recs = (window.UNBROKEN_RECORDS || {})[L] || [];
    return `<div class="two"><div class="panel"><h3>Long-standing all-time records (never broken)</h3><table class="grid"><thead><tr><th>Record</th><th>Holder</th><th class="num">Mark</th><th class="num">Standing since</th></tr></thead><tbody>${recs.map((r) => `<tr><td>${esc(r.record)}</td><td>${esc(r.holder)}</td><td class="num"><b>${esc(r.value)}</b></td><td class="num">${r.since}</td></tr>`).join("")}</tbody></table><p class="note" style="padding:0 12px">Curated reference list (historical facts compiled Dec 2026, stored in data/reference/unbroken-records.js). Not live data — verify before relying on it.</p></div>
      <div class="panel"><h3>${D.getLeague(L).seasonYear} season leaders (real)</h3><table class="grid"><tbody>${rows.map(([n, t, f]) => `<tr><td>${n}</td><td>${t ? teamLink(L, t) : "—"}</td><td class="num"><b>${t ? esc(f(t)) : "—"}</b></td></tr>`).join("")}<tr><td>Longest active win streak</td><td>${longest ? teamLink(L, longest.t) : "—"}</td><td class="num"><b>${longest ? longest.n : "—"}</b></td></tr></tbody></table></div></div>`;
  }

  // ---------- TEAM PAGE ----------
  function viewTeam() {
    const L = route.L, t = D.getTeam(L, route.id); if (!t) return "<div class='empty'>Team not found.</div>";
    const r = t.rec, b = D.getTeamBetting(L, t), e = D.getTeamEfficiency(L, t);
    const cfg0 = ADV[L];
    const games = D.getLeague(L).games.filter((g) => g.home.id === t.id || g.away.id === t.id);
    return `<a class="back" href="#/${L}/standings">‹ All teams</a><div class="gamehead"><div class="side">${logo(t)}<div>${esc(t.name)}<div class="note">${esc(t.conference)} · ${esc(recWL(r.overall) || "—")}${r.seed ? " · #" + r.seed + " seed" : ""}</div></div></div><div class="mid">${L} ${D.getLeague(L).seasonYear}<div style="margin-top:6px">${followBtn(L, t)}</div></div></div>
      <div class="three"><div class="panel"><h3>Records & splits (real)</h3><div class="body kv"><div>Overall</div><div>${esc(recWL(r.overall) || "—")}</div>${L === "NHL" && r.points != null ? "<div>Standings points</div><div>" + r.points + "</div>" : ""}<div>Home</div><div>${esc(recWL(r.home) || "—")}</div><div>Road</div><div>${esc(recWL(r.road) || "—")}</div><div>Division</div><div>${esc(recWL(r.div) || "—")}</div><div>Conference</div><div>${esc(recWL(r.conf) || "—")}</div>${r.l10 ? "<div>Last 10</div><div>" + esc(recWL(r.l10)) + "</div>" : ""}<div>Streak</div><div>${esc(r.streak || "—")}</div><div>PF / PA per game</div><div>${f1(r.pfpg)} / ${f1(r.papg)} ${B("derived")}</div><div>Pythagorean</div><div>${pct(r.pyth, 1)} ${B("derived")}</div><div>Last 5</div><div>${dots(t.last5 ? t.last5.map((x) => x.result) : null)}</div></div></div>
      <div class="panel"><h3>ATS & totals ${SB(L)}</h3><div class="body kv">${b.src === "real" ? "" : "<!--"}<div>ATS overall</div><div>${V(b, rec(b.ats.overall) + " (" + pct(rpct(b.ats.overall)) + ")")}</div><div>ATS home / road</div><div>${V(b, rec(b.ats.home) + " / " + rec(b.ats.road))}</div><div>ATS as favorite / underdog</div><div>${V(b, rec(b.ats.fav) + " / " + rec(b.ats.dog))}</div><div>ATS last 10</div><div>${V(b, rec(b.ats.last10))}</div><div>Cover margin (Diff)</div><div>${V(b, b.atsDiff)}</div><div>Units ATS / ML / O-U</div><div>${V(b, b.atsUnits + " / " + b.mlUnits + " / " + b.ouUnits)}</div><div>O-U-P</div><div>${V(b, rec(b.ou.overall))}</div><div>O/U home / road</div><div>${V(b, rec(b.ou.home) + " / " + rec(b.ou.road))}</div><div>Avg total vs close</div><div>${V(b, b.avgTotalVsClose)}</div>${b.ats.last5 && b.ats.last5.length ? "<div>Last 5 ATS</div><div>" + dots(b.ats.last5) + "</div>" : ""}${b.src === "real" ? "" : "-->"}</div></div>
      <div class="panel"><h3>Season stats & efficiency</h3><div class="body kv">${statRows(L, t).map(([l, v]) => `<div>${esc(l)}</div><div>${esc(v)}</div>`).join("") || "<div>Season stats</div><div>" + NA("Not in snapshot") + "</div>"}${cfg0.smp.map((c) => `<div>${esc(c[0])}</div><div>${V(e, c[1](e))}</div>`).join("")}</div></div></div>
      <div class="panel"><h3>Situational ${SB(L)}</h3><div class="body kv">${cfg0.sit.map((c) => `<div>${esc(c[0])}</div><div>${V(b, c[1](b))}</div>`).join("")}</div></div>
      <div class="panel"><h3>Games in snapshot</h3><table class="grid"><thead><tr><th>Date</th><th>Game</th><th>Result</th><th></th></tr></thead><tbody>${games.map((g) => { const hm = g.home.id === t.id, us = g[hm ? "home" : "away"].score, them = g[hm ? "away" : "home"].score; const res = g.state === "pre" ? tlabel(g.date) : us == null ? esc(g.statusText) : (g.state === "in" ? "Live " : esc(g.statusText) + ": ") + (g.state === "post" ? (+us > +them ? "W " : +us < +them ? "L " : "T ") : "") + us + "–" + them; return `<tr><td>${dlabel(dkey(g.date))}</td><td>${hm ? "vs " + esc(g.away.abbr) : "@ " + esc(g.home.abbr)}</td><td>${res}</td><td><a href="#/${L}/game/${g.id}/matchup">Matchup ›</a></td></tr>`; }).join("") || "<tr><td class='empty'>None</td></tr>"}</tbody></table></div>`;
  }

  // ---------- GAME / MATCHUP DETAIL ----------
  // ---- stat labels: ESPN's labels hide that most values are per-game averages; rename them plainly ----
  const STATLBL = {
    NFL: { "Total Yards": "Yards per game", "Yards Passing": "Passing yards per game", "Yards Rushing": "Rushing yards per game", "Yards Allowed": "Yards allowed per game", "Pass Yards Allowed": "Passing yards allowed per game", "Rush Yards Allowed": "Rushing yards allowed per game" },
    NBA: { "Points Against": "Points allowed per game", "Total Turnovers Per Game": "Turnovers per game", "Streak": null, "Last Ten Games": null, "Team Turnovers Per Game": null },
    NHL: { "Goals Against Average": "Goals allowed per game", "Shots Against per Game": "Shots allowed per game", "Penalty Kill Percentage": "Penalty kill %", "Power Play Percentage": "Power play %", "Power Play Goals Against": "Power-play goals allowed (season)", "Short Handed Goals Against": "Shorthanded goals allowed (season)", "Power Play Goals": "Power-play goals (season)", "Short Handed Goals": "Shorthanded goals (season)", "Penalty Minutes": "Penalty minutes (season)" },
    MLB: { "Records": null },
  };
  function statRows(L, t) { const m = STATLBL[L] || {}; return (t.seasonStats || []).filter((s) => s.value != null && s.value !== "" && m[s.label] !== null).map((s) => [m[s.label] || s.label, s.value]); }
  const UNITW = (L) => L === "NHL" ? "goals" : L === "MLB" ? "runs" : "points";
  const scoreFor = (x) => { const p = String(x.score || "").split("-"); return p.length === 2 && x.result === "L" ? p[1] + "-" + p[0] : x.score; }; // ESPN lists winner first
  const nvLog = (L, t) => L === "NFL" && window.NFLVERSE_DATA && window.NFLVERSE_DATA.teams[t.abbr] ? window.NFLVERSE_DATA.teams[t.abbr].log || [] : null;
  // ===== v9 MATCHUP OVERVIEW: answer first, then form, trends and head-to-head (all real data) =====
  const H = () => window.GameHistory;
  const favLine = (fav, v) => fav ? fav + " " + (v === 0 ? "PK" : "-" + Math.abs(v)) : "Pick'em";
  const covTag = (c, us) => c == null ? '<span class="muted">—</span>' : c === "Push" ? '<span class="cov push">Push</span>' : '<span class="cov' + (us && c === us ? " us" : "") + '">' + esc(c) + "</span>";
  const ouTag = (tl, ou) => tl == null ? '<span class="muted">—</span>' : tl + ' <span class="ou ' + (ou || "")[0] + '">' + (ou || "") + "</span>";
  // A team's recent completed games with the real closing line, written with team names.
  // v24.1: NFL "Own last 5" shows each game's real date (viewer's local date) instead of the week number, matched from the team's real schedule by opponent and final score.
  function nflDateFor(g, t, x) {
    if (x.day && x.time) { const dt = new Date(x.day + "T" + x.time + ":00-05:00"); if (!isNaN(dt)) return ptDay(dt.toISOString()); }
    const sch = H() ? H().schedule("NFL", t.id) : null; if (!sch) return "";
    const opp = x.opp.replace("@", ""), sc = String(x.score || "");
    const hit = sch.filter((e) => e.done && e.date < g.date && (e.home === opp || e.away === opp) && ((e.home === t.abbr ? e.hs + "-" + e.as : e.as + "-" + e.hs) === sc || (e.hs + "-" + e.as) === sc || (e.as + "-" + e.hs) === sc));
    return hit.length ? ptDay(hit[hit.length - 1].date) : "";
  }
  function formRows(L, g, t) {
    const log = nvLog(L, t);
    if (log && log.length) return { src: "nflverse", rows: log.slice(-5).reverse().map((x) => { const opp = x.opp.replace("@", ""), us = t.abbr;
      return { when: nflDateFor(g, t, x), opp: (x.opp.startsWith("@") ? "@ " : "vs ") + opp, res: x.su, score: x.score, spread: x.line == null ? null : x.line < 0 ? favLine(us, x.line) : x.line > 0 ? favLine(opp, x.line) : "Pick'em", cover: x.ats ? (x.ats === "W" ? us : x.ats === "L" ? opp : "Push") : null, us, tl: x.tl, ou: x.ou ? (x.ou === "O" ? "Over" : x.ou === "U" ? "Under" : "Push") : null, lineState: x.line == null ? "none" : "ok" }; }) };
    const sch = H() ? H().schedule(L, t.id) : null;
    if (sch) {
      const done = sch.filter((x) => x.done && x.id !== g.id && x.date < g.date && x.hs != null).slice(-5).reverse();
      if (done.length) return { src: "espn", rows: done.map((x) => { const hm = x.hid === t.id, us = hm ? x.home : x.away, opp = hm ? x.away : x.home, ps = hm ? x.hs : x.as, os = hm ? x.as : x.hs;
        const ln0 = H().line(L, x), gr = ln0 ? H().grade(x, ln0) : null;
        return { when: new Date(x.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }), opp: (hm ? "vs " : "@ ") + opp, res: ps > os ? "W" : ps < os ? "L" : "T", score: ps + "-" + os, spread: gr ? gr.spread : null, cover: gr ? gr.cover : null, us, tl: gr ? gr.total : null, ou: gr ? gr.ou : null, lineState: ln0 === undefined ? "loading" : ln0 === null ? "none" : "ok" }; }) };
    }
    const l5 = g.last5 && g.last5[g.home.id === t.id ? "home" : "away"];
    if (l5 && l5.length) return { src: "espn", loading: !!H(), rows: l5.slice().reverse().map((x) => ({ when: x.date ? new Date(x.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "", opp: (x.atVs === "@" ? "@ " : "vs ") + (x.opp || ""), res: x.result, score: scoreFor(x), spread: null, cover: null, us: t.abbr, tl: null, ou: null, lineState: "loading" })) };
    return { src: null, rows: [], loading: !!H() };
  }
  function formPanel(L, g, t) {
    const fr = formRows(L, g, t), rows = fr.rows;
    const cv = rows.filter((r) => r.cover && r.cover !== "Push"), mine = cv.filter((r) => r.cover === r.us).length;
    const w = rows.filter((r) => r.res === "W").length;
    const pu = rows.filter((r) => r.cover === "Push").length, known = cv.length + pu === rows.length;
    const sum = rows.length ? "Won " + w + " of " + rows.length + (known ? " · covered " + mine + " of " + rows.length + (pu ? " (" + pu + " push" + (pu > 1 ? "es" : "") + ")" : "") : "") : "";
    const cell = (r, k) => r.lineState === "loading" ? '<span class="muted">…</span>' : k === "spread" ? (r.spread ? esc(r.spread) : '<span class="muted">—</span>') : k === "cover" ? covTag(r.cover, r.us) : ouTag(r.tl, r.ou);
    const body = rows.length ? '<table class="grid l5 mxl5"><thead><tr><th></th><th>Opp</th><th>Result</th><th>Spread</th><th>Covered</th><th>Total</th></tr></thead><tbody>' + rows.map((r) => '<tr><td class="muted nowrap">' + esc(r.when) + '</td><td class="nowrap">' + esc(r.opp) + '</td><td class="nowrap"><span class="res ' + r.res + '">' + r.res + "</span> " + esc(r.score || "") + "</td><td class=\"nowrap\">" + cell(r, "spread") + "</td><td>" + cell(r, "cover") + '</td><td class="nowrap">' + cell(r, "total") + "</td></tr>").join("") + "</tbody></table>"
      : '<div class="empty sm">' + (fr.loading ? "Loading recent games…" : "No recent games found.") + "</div>";
    return '<section class="panel mxp team-card"' + teamHeadStyle(L, t) + '><h3>' + logo(t) + esc(t.name) + ' <span class="h3s">Own last 5 games' + (sum ? " · " + sum : "") + "</span></h3>" + body + "</section>";
  }
  // Head-to-head: real completed meetings (NFL: nflverse; others: ESPN schedules + ESPN closing lines) and the next meeting.
  function h2hData(L, g, a) {
    const hh = D.getH2H(L, g);
    if (hh) return { src: "nflverse", rows: hh.games.slice(0, 6).map((x) => { const sh = x.spread == null ? null : -x.spread, fav = sh == null ? null : sh < 0 ? x.home : sh > 0 ? x.away : null;
      return { date: x.date + "T12:00:00", tag: x.type !== "REG" ? "Playoffs" : "", away: x.away, home: x.home, as: x.as, hs: x.hs, sh, spread: sh == null ? null : favLine(fav, sh), cover: x.homeAts ? (x.homeAts === "W" ? x.home : x.homeAts === "L" ? x.away : "Push") : null, tl: x.tl, ou: x.ou ? (x.ou === "O" ? "Over" : x.ou === "U" ? "Under" : "Push") : null, lineState: sh == null ? "none" : "ok" }; }), next: [] };
    const sch = H() ? H().schedule(L, a.th.id) : null;
    if (!sch) return { src: "espn", loading: !!H(), rows: [], next: [] };
    const vs = sch.filter((x) => x.hid === a.ta.id || x.aid === a.ta.id);
    const rows = vs.filter((x) => x.done && x.id !== g.id && x.hs != null).reverse().slice(0, 6).map((x) => { const ln0 = H().line(L, x), gr = ln0 ? H().grade(x, ln0) : null;
      return { date: x.date, tag: x.type && !/regular/i.test(x.type) ? x.type : "", away: x.away, home: x.home, as: x.as, hs: x.hs, sh: ln0 && ln0.sh != null ? ln0.sh : null, spread: gr ? gr.spread : null, cover: gr ? gr.cover : null, tl: gr ? gr.total : null, ou: gr ? gr.ou : null, lineState: ln0 === undefined ? "loading" : ln0 === null ? "none" : "ok" }; });
    const next = vs.filter((x) => !x.done && x.id !== g.id && new Date(x.date) > new Date(g.date)).slice(0, 2);
    return { src: "espn", rows, next };
  }
  function h2hPanel(L, g, a) {
    const d = h2hData(L, g, a), rows = d.rows;
    const winner = (r) => r.hs > r.as ? r.home : r.as > r.hs ? r.away : null;
    const wins = {}; rows.forEach((r) => { const w0 = winner(r); if (w0) wins[w0] = (wins[w0] || 0) + 1; });
    const covs = {}; let pushes = 0, graded = 0; rows.forEach((r) => { if (r.cover && r.sh != null) { graded++; if (r.cover === "Push") pushes++; else covs[r.cover] = (covs[r.cover] || 0) + 1; } });
    const ab = [a.ta.abbr, a.th.abbr];
    const ties = rows.filter((r) => !winner(r)).length;
    const record = (w, l, x) => w + "-" + l + (x ? "-" + x : "");
    let sum = "";
    if (rows.length) {
      const [A, Hm] = ab, wa = wins[A] || 0, wh = wins[Hm] || 0, ca = covs[A] || 0, ch = covs[Hm] || 0;
      const series = wa === wh ? "Series tied " + record(wa, wh, ties) : wa > wh ? A + " leads " + record(wa, wh, ties) : Hm + " leads " + record(wh, wa, ties);
      const ats = ca === ch ? "ATS tied " + record(ca, ch, pushes) : ca > ch ? A + " " + record(ca, ch, pushes) + " ATS" : Hm + " " + record(ch, ca, pushes) + " ATS";
      sum = '<p class="h2h-sum"><span class="muted">' + (rows.length === 1 ? "Last meeting" : "Last " + rows.length) + ' vs each other:</span> <b>' + esc(series) + "</b>" + (graded ? ' <span class="muted">·</span> <b>' + esc(ats) + "</b>" : "") + "</p>";
    }
    const num = (v) => String(Math.round(Math.abs(v) * 10) / 10);
    // v20: COVERED badge = the team that covered with its own closing line ("KC -10", "NE +3", "Push · KC -10"). Empty when there is no line.
    const covCell = (r) => {
      if (r.lineState === "loading") return '<span class="muted">…</span>';
      if (r.sh == null || !r.cover) return "";
      const fav = r.sh < 0 ? r.home : r.sh > 0 ? r.away : null;
      const favTxt = fav ? fav + " -" + num(r.sh) : "Pick'em";
      if (r.cover === "Push") return '<span class="cov push h2hcov">Push · ' + esc(favTxt) + "</span>";
      const line = r.cover === r.home ? r.sh : -r.sh;
      return '<span class="cov h2hcov">' + esc(r.cover + " " + (line === 0 ? "PK" : (line < 0 ? "-" : "+") + num(line))) + "</span>";
    };
    const wonCell = (r) => { const w0 = winner(r); return w0 ? '<span class="cov h2hcov">' + esc(w0) + "</span>" : '<span class="muted">Tie</span>'; };
    const totCell = (r) => r.lineState === "loading" ? '<span class="muted">…</span>' : r.tl == null ? "" : ouTag(r.tl, r.ou);
    const nextTxt = d.next.length ? '<p class="mx-next"><b>Next meeting after this one:</b> ' + d.next.map((x) => esc(new Date(x.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }) + " · " + tlabel(x.date)) + " (" + esc(x.away) + " @ " + esc(x.home) + ")").join("; ") + "</p>" : "";
    const body = rows.length ? '<table class="grid mxl5 h2h"><thead><tr><th>Date</th><th>Result</th><th>Covered</th><th>Won</th><th>Total</th></tr></thead><tbody>' + rows.map((r) => { const w0 = winner(r), ws = w0 === r.home ? r.hs : r.as, ls = w0 === r.home ? r.as : r.hs; return '<tr><td class="muted nowrap">' + mdy(r.date) + (r.tag ? " <small>" + esc(r.tag) + "</small>" : "") + '</td><td class="nowrap">' + (w0 ? "<b>" + esc(w0) + "</b> " + ws + "-" + ls + ' <span class="muted">' + (w0 === r.home ? "vs " + esc(r.away) : "@ " + esc(r.home)) + "</span>" : "Tie " + r.hs + "-" + r.as) + '</td><td class="nowrap">' + covCell(r) + '</td><td class="nowrap">' + wonCell(r) + '</td><td class="nowrap">' + totCell(r) + "</td></tr>"; }).join("") + "</tbody></table>"
      : '<div class="empty sm">' + (d.loading ? "Loading past meetings…" : "These teams have not met in the last two seasons.") + "</div>";
    const src = d.src === "nflverse" ? "Scores and closing lines: free public NFL data." : "Scores, spreads and totals: real results and closing lines.";
    return '<section class="panel mxp"><h3>Head-to-head</h3>' + sum + body + nextTxt + "</section>";
  }

  // ===== v25.2: Top performers (live/final games, Overview tab, under the result card) =====
  // Real box score from the free ESPN summary endpoint, fetched in the browser. Hidden until data arrives; hidden if there is none.
  const TP_PATH = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" };
  const tpCache = {}; // L|id -> { at, data, busy, fails }
  window.__tpPlayers = window.__tpPlayers || {};
  const tpNum = (v) => { if (v == null || v === "" || v === "-") return null; const n = Number(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : null; };
  const tpAb = (k, full) => '<abbr class="gl" title="' + full + '" data-tip="' + full + '">' + k + "</abbr>";
  const TPW = { PTS: "Points", REB: "Rebounds", AST: "Assists", "C/ATT": "Completions / attempts", YDS: "Yards", TD: "Touchdowns", CAR: "Carries", REC: "Receptions", G: "Goals", A: "Assists", S: "Shots", SV: "Saves", "SV%": "Save percentage", "H-AB": "Hits-at bats", HR: "Home runs", RBI: "Runs batted in", IP: "Innings pitched", K: "Strikeouts", ER: "Earned runs", PRA: "Points + rebounds + assists", "3PM": "Three-pointers made", SOG: "Shots on goal" };
  const tpStat = (v, k) => esc(String(v)) + " " + tpAb(k, TPW[k] || k);
  function tpPosOf(L, id, ath) {
    const p = ath && ath.position && ath.position.abbreviation; if (p) return p;
    const lg = ppLogs(L)[String(id)]; return lg && lg.pos ? String(lg.pos).toUpperCase() : "";
  }
  function tpParse(L, g, j) {
    const bp = j && j.boxscore && j.boxscore.players; if (!bp || !bp.length) return null;
    const out = {}, posById = {}; // NFL box scores carry no position: take it from this game's leaders and injury report when listed
    for (const t of j.leaders || []) for (const c of t.leaders || []) for (const l of c.leaders || []) { const ab = l.athlete && l.athlete.position && l.athlete.position.abbreviation; if (ab && l.athlete.id) posById[String(l.athlete.id)] = ab; }
    for (const t of j.injuries || []) for (const i of t.injuries || []) { const ab = i.athlete && i.athlete.position && i.athlete.position.abbreviation; if (ab && i.athlete.id && !posById[String(i.athlete.id)]) posById[String(i.athlete.id)] = ab; }
    for (const gm of ((D.getLeague(L) || {}).games || [])) for (const sd of ["away", "home"]) { for (const l of (gm.leaders && gm.leaders[sd]) || []) if (l.playerId && l.pos && !posById[String(l.playerId)]) posById[String(l.playerId)] = l.pos; for (const i of (gm.injuries && gm.injuries[sd]) || []) if (i.id && i.pos && !posById[String(i.id)]) posById[String(i.id)] = i.pos; }
    for (const side of ["away", "home"]) {
      const t = g[side], tb = bp.find((x) => x.team && (String(x.team.id) === String(t.id) || x.team.abbreviation === t.abbr));
      if (!tb) continue;
      const P = {}; // id -> player
      const get = (a, role) => { const id = String(a.athlete.id); const p = P[id] || (P[id] = { id, name: a.athlete.displayName || a.athlete.shortName || "", pos: tpPosOf(L, id, a.athlete) || posById[id] || "", roles: {}, stats: {} }); if (!p.pos) p.pos = tpPosOf(L, id, a.athlete) || posById[id] || ""; if (role) p.roles[role] = 1; return p; };
      const kv = (st, a) => { const m = {}; (st.keys || []).forEach((k, i) => { m[k] = a.stats ? a.stats[i] : undefined; }); (st.labels || []).forEach((k, i) => { if (!(k in m)) m["L:" + k] = a.stats ? a.stats[i] : undefined; }); return m; };
      for (const st of tb.statistics || []) {
        const cat = st.name || st.type || "";
        for (const a of st.athletes || []) {
          if (!a.athlete || a.didNotPlay) continue;
          const m = kv(st, a);
          if (L === "NBA") {
            if (a.stats == null || m.minutes === "-" || m.minutes == null) continue;
            const p = get(a); p.stats.pts = tpNum(m.points); p.stats.reb = tpNum(m.rebounds); p.stats.ast = tpNum(m.assists); p.stats.stl = tpNum(m.steals); p.stats.blk = tpNum(m.blocks); p.stats.to = tpNum(m.turnovers);
            const tp3 = String(m["threePointFieldGoalsMade-threePointFieldGoalsAttempted"] || "").split("-")[0]; p.stats.threes = tpNum(tp3);
          } else if (L === "NFL") {
            if (cat === "passing") { const p = get(a, "pass"); const ca = String(m["completions/passingAttempts"] || ""); p.stats.ca = /^\d+\/\d+$/.test(ca) ? ca : null; p.stats.passYds = tpNum(m.passingYards); p.stats.passTD = tpNum(m.passingTouchdowns); p.stats.int = tpNum(m.interceptions); }
            else if (cat === "rushing") { const p = get(a, "rush"); p.stats.carries = tpNum(m.rushingAttempts); p.stats.rushYds = tpNum(m.rushingYards); p.stats.rushTD = tpNum(m.rushingTouchdowns); }
            else if (cat === "receiving") { const p = get(a, "rec"); p.stats.rec = tpNum(m.receptions); p.stats.recYds = tpNum(m.receivingYards); p.stats.recTD = tpNum(m.receivingTouchdowns); }
          } else if (L === "NHL") {
            if (cat === "forwards" || cat === "defenses" || cat === "skaters") { const p = get(a, "skater"); p.stats.g = tpNum(m.goals); p.stats.ast = tpNum(m.assists); p.stats.sog = tpNum(m.shotsTotal != null ? m.shotsTotal : m["L:S"]); if (!p.pos && cat === "defenses") p.pos = "D"; }
            else if (cat === "goalies") { if (m.timeOnIce === "0:00" || m.timeOnIce == null) continue; const p = get(a, "goalie"); p.pos = p.pos || "G"; p.stats.sv = tpNum(m.saves); p.stats.sa = tpNum(m.shotsAgainst); p.stats.svPct = m.savePct != null && m.savePct !== "" && m.savePct !== "-" ? String(m.savePct) : null; }
          } else if (L === "MLB") {
            if (cat === "batting") { const p = get(a, "bat"); const hab = String(m["hits-atBats"] || ""); p.stats.hab = /^\d+-\d+$/.test(hab) ? hab : null; p.stats.h = tpNum(m.hits); p.stats.hr = tpNum(m.homeRuns); p.stats.rbi = tpNum(m.RBIs); p.stats.r = tpNum(m.runs); }
            else if (cat === "pitching") { const p = get(a, "pitch"); p.stats.ip = m["fullInnings.partInnings"] != null && m["fullInnings.partInnings"] !== "" ? String(m["fullInnings.partInnings"]) : null; p.stats.k = tpNum(m.strikeouts); p.stats.er = tpNum(m.earnedRuns); }
          }
        }
      }
      out[side] = tpRank(L, Object.values(P));
      const all = out.all || (out.all = {}); for (const p of Object.values(P)) all[p.id] = { id: p.id, name: p.name, team: t.abbr, stats: p.stats }; // v25.3.1: full box score for prop progress
    }
    return out.away || out.home ? out : null;
  }
  const z = (v) => (v == null ? 0 : v);
  function tpRank(L, list) {
    let rows = [];
    if (L === "NBA") {
      rows = list.filter((p) => p.stats.pts != null).map((p) => { const s = p.stats; p.score = z(s.pts) + 1.2 * z(s.reb) + 1.5 * z(s.ast) + 2 * z(s.stl) + 2 * z(s.blk) - z(s.to); p.line = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"]].filter(([k]) => s[k] != null).map(([k, l]) => tpStat(s[k], l)); return p; });
    } else if (L === "NFL") {
      const imp = (p) => { const s = p.stats; return z(s.passYds) + 25 * z(s.passTD) - 15 * z(s.int) + z(s.rushYds) + 6 * z(s.rushTD) + z(s.recYds) + 6 * z(s.recTD); };
      const cats = [["pass", (p) => p.roles.pass && p.stats.passYds != null, (p) => z(p.stats.passYds)], ["rush", (p) => p.roles.rush && p.stats.rushYds != null, (p) => z(p.stats.rushYds)], ["rec", (p) => p.roles.rec && p.stats.recYds != null, (p) => z(p.stats.recYds)]];
      const used = new Set();
      for (const [role, ok, val] of cats) {
        const c = list.filter((p) => ok(p) && !used.has(p.id)).sort((a, b) => val(b) - val(a) || imp(b) - imp(a))[0];
        if (!c) continue; used.add(c.id); c.role = role; rows.push(c);
      }
      if (rows.length < 3) for (const p of list.filter((p) => !used.has(p.id) && (p.roles.pass || p.roles.rush || p.roles.rec)).sort((a, b) => imp(b) - imp(a))) { if (rows.length >= 3) break; p.role = p.roles.rush && !p.roles.rec ? "rush" : p.roles.rec ? "rec" : "pass"; used.add(p.id); rows.push(p); }
      for (const p of rows) {
        const s = p.stats, parts = [];
        if (p.role === "pass") { if (s.ca) parts.push(esc(s.ca) + " " + tpAb("C/ATT", TPW["C/ATT"])); if (s.passYds != null) parts.push(tpStat(s.passYds, "YDS")); if (s.passTD) parts.push(tpStat(s.passTD, "TD")); }
        else if (p.role === "rush") { if (s.carries != null) parts.push(tpStat(s.carries, "CAR")); if (s.rushYds != null) parts.push(tpStat(s.rushYds, "YDS")); if (s.rushTD) parts.push(tpStat(s.rushTD, "TD")); }
        else { if (s.rec != null) parts.push(tpStat(s.rec, "REC")); if (s.recYds != null) parts.push(tpStat(s.recYds, "YDS")); if (s.recTD) parts.push(tpStat(s.recTD, "TD")); }
        p.line = parts; p.score = imp(p);
      }
      return rows.filter((p) => p.line.length); // keep passing, rushing, receiving order
    } else if (L === "NHL") {
      rows = list.filter((p) => (p.roles.skater && (p.stats.g != null || p.stats.ast != null)) || (p.roles.goalie && p.stats.sv != null)).map((p) => {
        const s = p.stats;
        if (p.roles.goalie) { const pct = tpNum(s.svPct); p.score = z(s.sv) * 0.3 + (pct != null ? (pct - 0.9) * 20 : 0); p.line = [tpStat(s.sv, "SV")].concat(s.svPct ? [esc(s.svPct) + " " + tpAb("SV%", TPW["SV%"])] : []); }
        else { p.score = z(s.g) * 4 + z(s.ast) * 2.5 + z(s.sog) * 0.35; p.line = [["g", "G"], ["ast", "A"], ["sog", "S"]].filter(([k]) => s[k] != null).map(([k, l]) => tpStat(s[k], l)); }
        return p;
      }).filter((p) => p.line.length);
    } else if (L === "MLB") {
      const ipOuts = (ip) => { if (ip == null) return 0; const [a, b] = String(ip).split("."); return z(tpNum(a)) * 3 + z(tpNum(b)); };
      rows = list.filter((p) => (p.roles.bat && p.stats.hab) || (p.roles.pitch && p.stats.ip != null)).map((p) => {
        const s = p.stats;
        if (p.roles.pitch && !(p.roles.bat && p.stats.hab)) { p.score = (ipOuts(s.ip) / 3) * 1.2 + z(s.k) * 0.7 - z(s.er) * 1.3; p.line = [esc(s.ip) + " " + tpAb("IP", TPW.IP)].concat(s.k != null ? [tpStat(s.k, "K")] : [], s.er != null ? [tpStat(s.er, "ER")] : []); p.pitch = true; }
        else { p.score = z(s.h) + 2 * z(s.hr) + 1.5 * z(s.rbi) + 0.5 * z(s.r); p.line = [esc(s.hab) + " " + tpAb("H-AB", TPW["H-AB"])].concat(s.hr ? [tpStat(s.hr, "HR")] : [], s.rbi ? [tpStat(s.rbi, "RBI")] : []); }
        return p;
      });
      rows.sort((a, b) => b.score - a.score);
      // keep the team's main pitcher in view when he pitched well: swap him in for the 3rd hitter if he ranks higher than that hitter
      const top = rows.slice(0, 3), pit = rows.find((p) => p.pitch);
      if (pit && !top.includes(pit) && top.length === 3 && pit.score > top[2].score) top[2] = pit;
      return top;
    }
    return rows.sort((a, b) => b.score - a.score).slice(0, 3);
  }
  // Saved recommended props for this game (live record export), progress from the real box score.
  // v25.3.1: prop market -> box-score stat, all four leagues. A prop whose stat is not in the box score shows no bar.
  const TP_PK = {
    NBA: { pts: ["pts", "PTS"], reb: ["reb", "REB"], ast: ["ast", "AST"], pra: ["pra", "PRA"], threes: ["threes", "3PM"] },
    NHL: { pts: ["pts", "PTS"], g: ["g", "G"], ast: ["ast", "A"], sog: ["sog", "SOG"], sv: ["sv", "SV"], saves: ["sv", "SV"] },
    NFL: { passYds: ["passYds", "YDS"], rushYds: ["rushYds", "YDS"], recYds: ["recYds", "YDS"], rec: ["rec", "REC"], carries: ["carries", "CAR"], passTD: ["passTD", "TD"] },
    MLB: { hits: ["h", "H"], h: ["h", "H"], hr: ["hr", "HR"], homeRuns: ["hr", "HR"], rbi: ["rbi", "RBI"], runs: ["r", "R"], strikeouts: ["k", "K"], k: ["k", "K"], pitcherStrikeouts: ["k", "K"] },
  };
  const tpPropsFor = (L, g) => { const R = window.EDGELINE_LIVE_RECORD; return ((R && R.props && R.props.picks) || []).filter((x) => x.L === L && String(x.gid) === String(g.id) && !x.pulled && x.recommended !== false && x.result !== "V"); };
  function tpFindPlayer(data, x) {
    const all = (data && data.all) || {}; if (all[String(x.pid)]) return all[String(x.pid)];
    return Object.values(all).find((p) => ppNorm(p.name) === ppNorm(x.player)) || null;
  }
  function tpPropValue(L, key, st) {
    const m = TP_PK[L] && TP_PK[L][key]; if (!m || !st) return null;
    if (m[0] === "pra") return st.pts != null && st.reb != null && st.ast != null ? st.pts + st.reb + st.ast : null;
    if (L === "NHL" && m[0] === "pts") return st.pts != null ? st.pts : st.g != null && st.ast != null ? st.g + st.ast : null;
    const v = st[m[0]]; return v == null || !isFinite(Number(v)) ? null : Number(v);
  }
  // Share of the game played so far, from the live clock. Null when it cannot be read.
  function tpGameFrac(L, g) {
    const t = String(g.srcStatusText || g.statusText || "");
    if (/half\s*time/i.test(t)) return 0.5;
    if (L === "MLB") { const m = t.match(/(\d+)(st|nd|rd|th)/i); return m ? Math.min(1, (Number(m[1]) - (/top/i.test(t) ? 0.5 : 0)) / 9) : null; }
    let per = null, left = null;
    const e = t.match(/end of\s+(?:the\s+)?(\d+|ot|overtime)/i);
    if (e) { per = /^\d+$/.test(e[1]) ? Number(e[1]) : 99; left = 0; }
    else { const m = t.match(/(\d+)(?:st|nd|rd|th)|(?:^|\s)(OT)\b/i); if (!m) return null; per = m[2] ? 99 : Number(m[1]); const c = t.match(/(\d+):(\d\d)/); if (!c) return null; left = Number(c[1]) + Number(c[2]) / 60; }
    const n = L === "NHL" ? 3 : 4, len = L === "NBA" ? 12 : L === "NHL" ? 20 : 15;
    if (per === 99) return 1;
    return Math.max(0, Math.min(1, ((per - 1) * len + (len - left)) / (n * len)));
  }
  const tpFmt = (n) => { const r = Math.round(n * 10) / 10; return String(r); };
  // One prop: label + count, bar, result tag, and room / margin note.
  function tpPropBar(L, g, x, data, wide) {
    const m = TP_PK[L] && TP_PK[L][x.key]; if (!m || x.line == null) return "";
    const pl = tpFindPlayer(data, x); const v = pl ? tpPropValue(L, x.key, pl.stats) : null;
    if (v == null) return "";
    const line = Number(x.line), under = x.side === "under", fin = g.state === "post";
    const won = under ? v < line : v > line, push = v === line;
    const pct = line > 0 ? Math.max(0, Math.min(100, (v / line) * 100)) : v > 0 ? 100 : 0;
    const diff = tpFmt(Math.abs(line - v));
    let cls = "", tag = "", note = "";
    if (fin) {
      if (push) { cls = "push"; tag = "Push"; }
      else if (won) { cls = "ok"; tag = "✓ Hit"; if (under) note = "Hit by " + diff; }
      else { cls = under ? "bad" : "miss"; tag = "Miss"; note = under ? "Over by " + diff : diff + " short"; }
    } else if (under) {
      if (v > line) { cls = "bad"; tag = "Busted"; note = "Over by " + diff; }
      else { cls = "ok"; note = "Room left: " + diff; }
    } else if (v > line) { cls = "ok"; tag = "✓ Hit"; }
    else {
      const f = tpGameFrac(L, g);
      cls = f != null && f > 0.05 && v / f >= line ? "ok" : "wait";
    }
    const lab = (under ? "Under " : "Over ") + x.line + " " + tpAb(m[1], TPW[m[1]] || m[1]);
    const shortLab = (under ? "U" : "O") + " " + x.line + " " + tpAb(m[1], TPW[m[1]] || m[1]);
    const full = (under ? "Under " : "Over ") + x.line + " " + (TPW[m[1]] || m[1]) + " · " + tpFmt(v) + "/" + x.line + (note ? " · " + note : "") + (tag ? " · " + tag : "");
    return '<span class="ppb ' + cls + (wide ? " wide" : "") + '" title="' + esc(full) + '"><span class="ppb-l"><span class="ppb-full">' + lab + '</span><span class="ppb-short">' + shortLab + '</span><span class="ppb-c">' + tpFmt(v) + "/" + x.line + '</span></span>'
      + '<span class="ppb-stars">' + (x.stars != null ? esc(String(x.stars)) + "★" : "") + '</span>'
      + '<span class="ppb-t"><i style="width:' + pct.toFixed(1) + '%"></i></span>'
      + '<span class="ppb-n">' + note + '</span>'
      + (tag ? '<span class="ppb-tag">' + tag + "</span>" : '<span class="ppb-tag none"></span>') + "</span>";
  }
  function tpPropLines(L, g, p, data) {
    const n = tpPropsFor(L, g).filter((x) => String(x.pid) === String(p.id) || ppNorm(x.player) === ppNorm(p.name)).filter((x) => tpPropBar(L, g, x, data, true)).length;
    return n ? '<span class="tp-ptag">' + n + (n === 1 ? " prop" : " props") + "</span>" : "";
  }
  function tpPropsStrip(L, g, data) {
    const list = tpPropsFor(L, g).map((x) => ({ x, h: tpPropBar(L, g, x, data, true) })).filter((r) => r.h);
    if (!list.length) return "";
    const order = (x) => (x.team === g.away.abbr ? 0 : 1);
    list.sort((p, q) => order(p.x) - order(q.x) || String(p.x.player).localeCompare(String(q.x.player)) || (q.x.stars || 0) - (p.x.stars || 0));
    const graded = list.filter((r) => r.x.result === "W" || r.x.result === "L");
    const meta = g.state === "post" && graded.length === list.length ? graded.filter((r) => r.x.result === "W").length + "-" + graded.filter((r) => r.x.result === "L").length + " · " : "";
    const groups = new Map();
    for (const r of list) {
      const pl = tpFindPlayer(data, r.x);
      const k = pl ? String(pl.id) : String(r.x.pid || ppNorm(r.x.player));
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    return '<div class="ppb-strip"><div class="ppb-sh"><h4>Our props</h4><span>' + meta + list.length + ' recommended</span></div><div class="ppb-rows">'
      + [...groups.values()].map((rs) => { const x = rs[0].x; return '<div class="ppb-row"><div class="ppb-who"><b>' + esc(x.player) + "</b><small>" + esc(x.team || "") + "</small></div>" + rs.map((r) => r.h).join("") + "</div>"; }).join("")
      + "</div></div>";
  }
  function tpHtml(L, g, a, data) {
    const sides = ["away", "home"].filter((sd) => data[sd] && data[sd].length);
    if (!sides.length) return "";
    let best = null; for (const sd of sides) for (const p of data[sd]) if (!best || p.score > best.score) best = p;
    const live = g.state === "in";
    const col = (sd) => {
      const t = sd === "home" ? a.th : a.ta, rows = data[sd] || [];
      if (!rows.length) return '<div class="tp-col ' + sd + '"></div>';
      return '<div class="tp-col ' + sd + '"><div class="tp-team team-subh"' + tcStyle(L, t) + '>' + logo(t) + "<b>" + esc(t.abbr) + "</b></div>" + rows.map((p) => {
        window.__tpPlayers[L + "|" + p.id] = { name: p.name, pos: p.pos, abbr: t.abbr };
        const face = '<span class="ppf-ph tp-face"><span class="ppf-in">' + esc(ppInitials(p.name)) + '</span>' + (HS_SPORT[L] ? '<img src="https://a.espncdn.com/i/headshots/' + HS_SPORT[L] + "/players/full/" + esc(p.id) + '.png" alt="" loading="lazy" onerror="this.remove()">' : "") + "</span>";
        const props = tpPropLines(L, g, p, data);
        return '<a class="tp-p' + (p === best ? " best" : "") + '" href="' + playerHref(L, p.name, p.id) + '">' + face + '<span class="tp-txt"><b class="tp-n">' + esc(p.name) + "</b>" + '<span class="tp-meta">' + (p.pos ? '<small class="tp-pos">' + esc(p.pos) + "</small>" : "") + props + "</span></span>"  + '<span class="tp-s">' + p.line.map((x) => '<span class="tp-u">' + x + "</span>").join('<i class="tp-dot">·</i>') + "</span>" + "</a>";
      }).join("") + "</div>";
    };
    return '<section class="panel tp-card"><h3 class="tp-h">' + (live ? '<i class="livedot"></i>' : "") + "Top performers" + (g.state === "post" ? ' <small class="tp-final">· Final</small>' : "") + '</h3><div class="tp-cols' + (sides.length === 1 ? " one" : "") + '">' + (sides.length === 1 ? col(sides[0]) : col("away") + col("home")) + "</div>" + tpPropsStrip(L, g, data) + "</section>";
  }
  async function tpFetch(L, id) {
    // same free ESPN summary on its two public hosts; the second is tried when the first fails or answers with an error
    const hosts = ["https://site.api.espn.com/apis/site/v2/sports/", "https://site.web.api.espn.com/apis/site/v2/sports/"];
    for (let i = 0; i < 4; i++) {
      const url = hosts[i % 2] + TP_PATH[L] + "/summary?event=" + encodeURIComponent(id);
      try { const r = await fetch(url, { cache: "no-store" }); if (r.ok) { const j = await r.json(); if (j && j.boxscore) return j; } } catch (e) {}
      if (i < 3) await new Promise((res) => setTimeout(res, 700));
    }
    return null;
  }
  function tpMount() {
    const el = document.getElementById("topPerf"); if (!el) return;
    const L = el.dataset.l, id = el.dataset.g; let g = D.getGame(L, id); if (!g || g.state === "pre" || !TP_PATH[L]) return;
    const a = analyze(L, g); if (!a) return;
    const key = L + "|" + id, c = tpCache[key] || (tpCache[key] = { at: 0, data: null, busy: false });
    const paint = () => { const e2 = document.getElementById("topPerf"); if (!e2 || e2.dataset.g !== id || !c.data) return; const h = tpHtml(L, D.getGame(L, id) || g, a, c.data); if (h && e2.innerHTML !== h) { e2.innerHTML = h; e2.hidden = false; if (window.Glossary) window.Glossary.apply(e2); } };
    paint();
    const fresh = g.state === "post" ? 30 * 60e3 : 45e3;
    if (c.busy || Date.now() - c.at < fresh) return;
    c.busy = true;
    tpFetch(L, id).then((j) => { c.busy = false; c.at = Date.now(); if (!j) return; const d = tpParse(L, g, j); if (d) c.data = d; paint(); }).catch(() => { c.busy = false; c.at = Date.now(); });
  }

  // The key answer: our pick, verdict, top three reasons (or the result once the game starts).
  // v9: one plain line for the projected margin (from the rounded scores shown) and one for what the odds say
  function seeLine(a, pr) { const m = rMar(pr); if (Math.abs(m) < 0.5) return "We see a toss-up"; const t = m > 0 ? a.th : a.ta, u = UNITW(route.L); const n = Math.abs(m); return "We see " + esc(t.abbr) + " winning by about " + (n < 1.5 && u !== "points" ? n.toFixed(1) : Math.round(n)) + " " + (u === "points" ? (Math.round(n) === 1 ? "point" : "points") : u); }
  function oddsLine(a, pr) {
    const mk = pr.market ? pr.market.a : null; if (mk == null) return "";
    const fav = mk >= 0.5 ? a.th : a.ta, fp = mk >= 0.5 ? mk : 1 - mk, ours = mk >= 0.5 ? pr.homeWinProb : 1 - pr.homeWinProb, d = (ours - fp) * 100;
    return '<p class="oddsline">Betting odds say ' + esc(fav.abbr) + " wins " + pct(fp) + " of the time. " + (Math.abs(d) < 3 ? "We see it about the same." : d < 0 ? "We think that's too high." : "We think that's too low.") + "</p>";
  }
  function mxAnswer(L, g, a) {
    const best = bestPick(a);
    if (g.state !== "pre") {
      const hs = +g.home.score, as = +g.away.score, lead = hs === as ? null : hs > as ? a.th : a.ta, sv = savedPicksFor(L, g.id);
      return '<section class="mx-answer"><div class="mx-k">' + (g.state === "in" ? '<i class="livedot"></i>Live · ' + esc(g.statusText) : "Final") + '</div><div class="mx-big">' + (lead ? esc(lead.abbr) + (g.state === "in" ? " leads " : " won ") + Math.max(hs, as) + "-" + Math.min(hs, as) : "Tied " + hs + "-" + as) + "</div>" +
(g.state === "post" ? "" : sv.length ? '<div class="mx-saved"><span class="mx-k">Our saved pick' + (sv.length > 1 ? "s" : "") + "</span>" + sv.map((r) => "<div><b>" + esc(r.label) + "</b> " + odds(r.odds) + " " + (r.pulled ? '<span class="pulltag">' + esc(pulledInfo(r).tag) + '</span>' : r.result ? '<span class="res ' + r.result + '">' + (r.result === "P" ? "Push" : r.result) + "</span>" : '<span class="muted">' + (g.state === "in" ? "in play" : "grading…") + "</span>") + (r.pulled ? pulledNote(Object.assign({}, r, { pulled: { reason: r.pulledReason || "", line: r.pulledLine, at: r.pulledAt, inj: !!r.pulledByInjury } })) : "") + "</div>").join("") + '<a href="#/' + L + '/proof">Track record ›</a></div>' : '<p class="muted">No pick was saved for this game (only picks rated Solid or Strong with a good price are saved before start).</p>') +
        (g.state === "post" ? finalPicksHtml(L, g) + lineScoreHtml(L, g, a) : "") +
        '<div class="mx-links"><a class="btn sm" href="#/' + L + "/game/" + g.id + '/plays">Play-by-play ›</a></div></section>';
    }
    if (!best) return '<section class="mx-answer"><div class="mx-k">Our pick</div><div class="mx-big muted">Waiting for odds</div><p class="muted">Our pick appears once lines are posted for this game.</p></section>';
    const lab = pickLabel(L, g, best, a), mk = best.market === "spread" ? spreadName(L) : best.market === "moneyline" ? "Moneyline" : "Total";
    const saved = savedPicksFor(L, g.id).some((r) => r.market === best.market);
    const pros = best.pros.slice(0, 3);
    return '<section class="mx-answer"><div class="mx-k">Our pick · ' + mk + '</div><div class="mx-pickrow"><div class="mx-big">' + esc(lab) + ' <span class="pk-odds">' + odds(best.odds) + '</span></div><div class="mx-rate">' + stars(best.stars) + " <b>" + RATING(best) + "</b> " + verdictChip(best) + " " + depthChip(best) + " " + pbChip(best) + "</div></div>" +
      pulledNote(best) +
      ffHeadHtml(ffHeadline(ffGameFacts(L, g, a, best))) +
      (ratingWhy(best, lab, a) ? '<p class="rwhy mx-rwhy">' + esc(ratingWhy(best, lab, a)) + '</p>' : "") +
      ffWhyHtml(lab, ffWhyList(best, ffGameFacts(L, g, a, best), a).slice(0, 4), [], false) +
      pnoteHtml(priceNote(L, g, a, best)) +
      '<div class="mx-links"><a class="btn sm" href="#/' + L + "/game/" + g.id + '/prediction">Full prediction ›</a>' + (saved ? '<span class="mx-tracked" data-tip="This pick is saved to the live track record and will be graded from the real final score." tabindex="0">✓ Saved to track record</span>' : "") + "</div></section>";
  }
  function mxSide(L, g, a) {
    if (g.state === "post") return finalRecap(L, g, a);
    const o = g.odds, pr = a.pr, rows = [];
    if (g.state === "pre" && a.picks.length) {
      const order = ["spread", "moneyline", "total"];
      rows.push('<div class="mx-bets"><div class="mx-k">All three bets</div>' + a.picks.slice().sort((x, y) => order.indexOf(x.market) - order.indexOf(y.market)).map((p) => '<a class="mx-bet" href="#/' + L + "/game/" + g.id + '/prediction"><span class="mb-m">' + (p.market === "spread" ? spreadName(L) : p.market === "moneyline" ? "Moneyline" : "Total") + '</span><b>' + esc(pickLabel(L, g, p, a)) + ' <small>' + odds(p.odds) + '</small></b><span class="mb-s">' + stars(p.stars) + "</span>" + verdictChip(p) + "</a>").join("") + "</div>");
    }
    if (pr) {
      const mkt = pr.market ? pr.market.a : null;
      rows.push('<div class="mx-wc"><div class="mx-k">Our chance to win</div>' + probBar("Our chance", modelChance(a.pr, "moneyline", "home"), a, "model") + oddsLine(a, pr) + "</div>");
    }
    const st = [];
    if (pr) st.push(["Our projected score", '<span class="mx-pl">' + esc(a.ta.abbr) + " " + f1(pr.projAway) + '</span><span class="mx-pl">' + esc(a.th.abbr) + " " + f1(pr.projHome) + "</span>", seeLine(a, pr)]); // v23.3: one team per line so the score never gets cut off
    if (o && o.spreadHome != null) { const fav = o.spreadHome <= 0 ? a.th : a.ta, v = -Math.abs(o.spreadHome), ov = o.open && o.open.spreadHome != null ? o.open.spreadHome : null;
      st.push([spreadName(L), v === 0 ? "Pick'em" : esc(fav.abbr) + " " + ln(v), ov == null ? "" : "Opened " + (ov === 0 ? "pick'em" : esc((ov <= 0 ? a.th : a.ta).abbr) + " " + ln(-Math.abs(ov)))]); }
    if (o && o.total != null) st.push(["Total", String(o.total), o.open && o.open.total != null ? "Opened " + o.open.total : ""]);
    if (st.length) rows.push('<div class="mx-stats">' + st.map(([k, v, s0]) => '<div class="mx-st"><div class="mx-k">' + k + '</div><div class="mx-v">' + v + "</div>" + (s0 ? '<div class="muted">' + s0 + "</div>" : "") + "</div>").join("") + "</div>");
    return '<aside class="mx-side">' + rows.join("") + "</aside>";
  }
  function lastFive(L, g, a) {
    const side = (s) => {
      const t = s === "home" ? a.th : a.ta, log = nvLog(L, t);
      let rows, head;
      if (log && log.length) {
        head = `<th>Week</th><th>Opponent</th><th>Result</th><th class="c">Line</th><th class="c">ATS</th><th class="c">Total</th><th class="c">O/U</th>`;
        rows = log.slice(-5).reverse().map((x) => `<tr><td>${x.wk}</td><td>${x.opp.startsWith("@") ? "@ " + esc(x.opp.slice(1)) : "vs " + esc(x.opp)}</td><td><span class="res ${x.su}">${x.su}</span> ${esc(x.score)}</td><td class="c">${x.line == null ? "—" : ln(x.line)}</td><td class="c">${x.ats ? `<span class="res ${x.ats}">${x.ats === "P" ? "Push" : x.ats}</span>` : "—"}</td><td class="c">${x.tl ?? "—"}</td><td class="c">${x.ou ? `<span class="ou ${x.ou}">${x.ou === "O" ? "Over" : x.ou === "U" ? "Under" : "Push"}</span>` : "—"}</td></tr>`).join("");
      } else {
        const l5 = g.last5 && g.last5[s];
        if (!l5 || !l5.length) return `<div class="panel team-card"${teamHeadStyle(L, t)}><h3>${logo(t)} ${esc(t.name)} · last 5</h3><div class="empty sm">Last 5 games are stored only for games within about two days.</div></div>`;
        head = `<th>Date</th><th>Opponent</th><th>Result</th><th class="c">ATS</th><th class="c">O/U</th>`;
        rows = l5.map((x) => `<tr><td>${x.date ? new Date(x.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—"}</td><td>${x.atVs === "@" ? "@" : "vs"} ${esc(x.opp || "")}</td><td><span class="res ${x.result}">${esc(x.result || "")}</span> ${esc(scoreFor(x) || "")}</td><td class="c">${NA("No free source for " + L + " closing lines")}</td><td class="c">${NA("No free source for " + L + " closing totals")}</td></tr>`).join("");
      }
      return `<div class="panel team-card"${teamHeadStyle(L, t)}><h3>${logo(t)} ${esc(t.name)} · last 5</h3><div class="scroll"><table class="grid l5"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
    };
    return `<div class="two l5wrap">${side("away")}${side("home")}</div><p class="note l5note">${L === "NFL" ? "Scores and lines are real (closing lines). Line = that team's closing spread. ATS = covered the spread; O/U = the game went over or under the closing total." : "Scores are real. ATS and O/U show n/a: no free source has " + L + " closing lines."}</p>`;
  }
  // v24.4 standing rule: a fact/trend/split shows only when it stands out: over 60% one way on at least 10 games.
  const standoutN = (w, n, p = 0) => n >= 10 && (w / n > 0.6 || (n - w - p) / n > 0.6);
  const standout = (r) => { if (!r) return false; const a = Array.isArray(r) ? r : String(r).split(/[-‑]/).map(Number); const w = +a[0] || 0, l = +a[1] || 0, p = +a[2] || 0; return standoutN(w, w + l + p, p); };
  function trendSentences(L, g, a) {
    const o = g.odds, u = UNITW(L);
    const one = (s) => {
      const t = s === "home" ? a.th : a.ta, nm = esc(t.name.split(" ").length > 1 ? t.name : t.name), out = [];
      const log = nvLog(L, t), l5 = log && log.length ? log.slice(-5).map((x) => x.su) : (g.last5 && g.last5[s] || []).map((x) => x.result);
      if (l5.length >= 10) { const w = l5.filter((x) => x === "W").length; if (standoutN(w, l5.length)) out.push(`Won <b>${w} of their own last ${l5.length}</b> games.`); } // v24.4: last-5 form is in the last-5 table
      const sk = /^([WL])(\d+)$/.exec(t.rec.streak || ""); if (sk && +sk[2] >= 3) out.push(`On a <b>${sk[2]}-game ${sk[1] === "W" ? "winning" : "losing"} streak</b>.`);
      // v24.4: splits show only when they stand out (10+ games and over 60% one way)
      if (s === "home" && t.rec.home && standout(t.rec.home)) out.push(`Are <b>${esc(t.rec.home)}</b> at home this season.`);
      if (s === "away" && t.rec.road && standout(t.rec.road)) out.push(`Are <b>${esc(t.rec.road)}</b> on the road this season.`);
      if (log && log.length) {
        const r5 = log.slice(-5), c = r5.filter((x) => x.ats === "W").length, ov = r5.filter((x) => x.ou === "O").length;
        if (r5.length >= 10 && standoutN(c, r5.length)) out.push(`Covered the spread in <b>${c} of their last ${r5.length}</b> games.`);
        if (r5.length >= 10 && standoutN(ov, r5.length)) out.push(`The total went <b>over in ${ov} of their last ${r5.length}</b> games.`);
        const b = a[s === "home" ? "tbH" : "tbA"];
        if (b && b.ats) { if (s === "home" && b.ats.home && standout(b.ats.home)) out.push(`Are <b>${rec(b.ats.home)}</b> against the spread at home.`); if (s === "away" && b.ats.road && standout(b.ats.road)) out.push(`Are <b>${rec(b.ats.road)}</b> against the spread on the road.`);
          if (o && o.spreadHome != null && o.spreadHome !== 0) { const fav = (o.spreadHome < 0) === (s === "home"); const r = fav ? b.ats.fav : b.ats.dog; if (r && standout(r)) out.push(`Are <b>${rec(r)}</b> against the spread as ${fav ? "favorites" : "underdogs"}, which they are in this game.`); } }
      }
      if (!(log && log.length)) { const fr = formRows(L, g, t).rows; if (fr.length >= 3 && fr.every((r) => r.cover)) { const c = fr.filter((r) => r.cover === r.us).length, ov = fr.filter((r) => r.ou === "Over").length; if (fr.length >= 10 && standoutN(c, fr.length)) out.push(`Covered the spread in <b>${c} of their last ${fr.length}</b> games.`); if (fr.length >= 10 && fr.every((r) => r.ou) && standoutN(ov, fr.length)) out.push(`The total went <b>over in ${ov} of their last ${fr.length}</b> games.`); } }
      if (t.rec.pfpg != null && t.rec.papg != null) out.push(`Score <b>${f1(t.rec.pfpg)}</b> and allow <b>${f1(t.rec.papg)}</b> ${u} per game.`);
      const r = D.getRest(L, g, s); if (r && r.b2b) out.push(`Playing the <b>second game in two days</b>.`);
      cols.push(out.length);
      return out.length ? `<div class="tcol"><h4 class="team-subh"${tcStyle(L, t)}>${logo(t)} ${esc(t.abbr)}</h4><ul class="tsent">${out.map((x) => "<li>" + x + "</li>").join("")}</ul></div>` : "";
    };
    const cols = [];
    const body = one("away") + one("home");
    if (!cols.some((n) => n > 0)) return "";
    return `<section class="panel mxp"><h3>Key trends</h3><div class="tcols">${body}</div></section>`;
  }
  function moveList(L, g, a) {
    const o = g.odds, m = ui.lmMarket, hist = window.AutoUpdate ? window.AutoUpdate.lineHistory(L, g.id) : [];
    const hasOpen = o.open && (o.open.spreadHome != null || o.open.total != null || o.open.mlHome != null);
    const pts = (hasOpen ? [{ t: null, s: o.open.spreadHome, o: o.open.total, mh: o.open.mlHome, ma: o.open.mlAway, open: true }] : []).concat(hist);
    if (!hist.length || hist[hist.length - 1].s !== o.spreadHome || hist[hist.length - 1].o !== o.total || hist[hist.length - 1].mh !== o.mlHome) pts.push({ t: g.oddsAt || null, s: o.spreadHome, o: o.total, mh: o.mlHome, ma: o.mlAway, now: true });
    const val = (p) => m === "total" ? p.o : m === "moneyline" ? p.mh : p.s;
    const fmt = (p) => m === "total" ? (p.o ?? "—") : m === "moneyline" ? `${esc(a.ta.abbr)} ${odds(p.ma)} · ${esc(a.th.abbr)} ${odds(p.mh)}` : (p.s == null ? "—" : `${esc(a.ta.abbr)} ${ln(-p.s)} · ${esc(a.th.abbr)} ${ln(p.s)}`);
    const rows = []; let prev = null;
    for (const p of pts) { const v = val(p); if (prev != null && v === prev && !p.now) continue; const d = prev == null || v == null ? null : Math.round((v - prev) * 10) / 10; rows.push({ p, d }); prev = v; }
    const label = (p) => p.open ? "Opening line" : p.now ? "Now" : new Date(p.t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const dir = (d) => !d ? '<span class="muted">—</span>' : m === "total" ? (d > 0 ? `<span class="down">▲ up ${Math.abs(d)}</span>` : `<span class="up">▼ down ${Math.abs(d)}</span>`) : m === "spread" ? `<span class="mv">toward ${esc((d < 0 ? a.th : a.ta).abbr)} by ${Math.abs(d)}</span>` : `<span class="mv">${esc(a.th.abbr)} ${d < 0 ? "shortened" : "lengthened"}</span>`;
    return `<div class="lm"><div class="toolbar"><div class="seg" id="lmSeg">${[["spread", spreadName(L)], ["total", "Total"], ["moneyline", "Moneyline"]].map(([k, n]) => `<button data-k="${k}" class="${m === k ? "on" : ""}">${n}</button>`).join("")}</div></div>
      <table class="grid"><thead><tr><th>When</th><th>Line</th><th>Change</th></tr></thead><tbody>${rows.slice().reverse().map((r) => `<tr><td>${label(r.p)}</td><td>${fmt(r.p)}</td><td>${dir(r.d)}</td></tr>`).join("")}</tbody></table>
      <p class="note">Newest first. The free odds feed only gives the opening and current line, so the in-between steps are the changes this browser saw while the app was open (${hist.length} recorded).</p></div>`;
  }
  function playsHtml(L, g, a) {
    if (g.state === "pre") return `<div class="empty">Play-by-play starts when the game begins (${dlabel(dkey(g.date))} ${tlabel(g.date)}).</div>`;
    if (!window.PBP) return "";
    const c = window.PBP.get(L, g.id, g.state === "in");
    if (!c.data) return c.err ? `<div class="warn">Couldn't load plays (${esc(c.err)}). It will retry automatically.</div>` : `<div class="empty">Loading plays…</div>`;
    const key = ui.pbpMode !== "all", d = c.data, lim = ui.pbpLimit;
    let h = `<div class="toolbar"><div class="seg" id="pbpSeg">${[["key", "Key plays"], ["all", "All plays"]].map(([k, n]) => `<button data-k="${k}" class="${(key ? "key" : "all") === k ? "on" : ""}">${n}</button>`).join("")}</div><span class="muted tb-hint">Newest first · ${g.state === "in" ? '<i class="livedot"></i> updates every 30 s while live' : "final"}</span></div>`;
    const sc = (x) => x.a != null && x.h != null ? `<span class="pscore">${esc(a.ta.abbr)} ${x.a} – ${esc(a.th.abbr)} ${x.h}</span>` : "";
    if (d.kind === "drives") {
      let dr = d.items.slice().reverse(); if (key) dr = dr.filter((x) => x.score || x.current);
      if (!dr.length) return h + `<div class="empty">${key ? "No scoring drives yet." : "No drives yet."}</div>`;
      h += `<div class="drives">${dr.slice(0, lim).map((x, i) => `<details class="drive${x.score ? " scoring" : ""}"${x.current || (i === 0 && g.state === "in") ? " open" : ""}><summary><b>${esc(x.team || "")}</b> <span class="dres">${esc(x.result || (x.current ? "In progress" : ""))}</span> <span class="muted">${esc(x.desc)}</span>${x.plays.length ? sc(x.plays[x.plays.length - 1]) : ""}</summary><ol class="plays">${x.plays.slice().reverse().map((p) => `<li class="${p.scoring ? "scoring" : ""}"><span class="pt">Q${p.q || ""} ${esc(p.clock || "")}${p.dd ? "<br>" + esc(p.dd) : ""}</span><span class="ptext">${esc(p.text)}</span></li>`).join("")}</ol></details>`).join("")}</div>`;
      if (dr.length > lim) h += `<button class="btn" id="pbpMore">Show more drives</button>`;
      return h;
    }
    let it = d.items.slice().reverse(); if (key) it = it.filter((x) => x.scoring);
    if (!it.length) return h + `<div class="empty">${key ? "No scoring plays yet." : "No plays yet."}</div>`;
    h += `<ol class="plays flat">${it.slice(0, lim).map((p) => `<li class="${p.scoring ? "scoring" : ""}"><span class="pt">${esc(String(p.per || ""))}${p.clock && L !== "MLB" ? " · " + esc(p.clock) : ""}</span><span class="ptext">${p.team ? "<b>" + esc(p.team) + "</b> " : ""}${esc(p.text)}</span>${p.scoring ? sc(p) : ""}</li>`).join("")}</ol>`;
    if (it.length > lim) h += `<button class="btn" id="pbpMore">Show more plays</button>`;
    return h;
  }
  const GTABS = [["matchup", "Overview"], ["plays", "Plays"], ["prediction", "Prediction"], ["odds", "Odds"], ["movement", "Line Movement"], ["props", "Props"], ["injuries", "Injuries"], ["trends", "Team trends"], ["weather", "Weather"], ["advanced", "Advanced"]];
  function probBar(label, pHome, a, src) {
    if (pHome == null) return `<div class="kv"><div>${label}</div><div>${NA()}</div></div>`;
    return `<div class="pbar"><div class="note">${label} ${B(src)}</div><div class="split"><span style="width:${(1 - pHome) * 100}%;background:#3aa0ff">${esc(a.ta.abbr)}&nbsp;${pct(1 - pHome)}</span><span style="width:${pHome * 100}%;background:#21c07a">${esc(a.th.abbr)}&nbsp;${pct(pHome)}</span></div></div>`;
  }
  // v23.4: a finished game that has dropped out of the schedule data, rebuilt from the official tracker
  // record (teams, date, final score). Only real saved values are used.
  function savedGameFromRecord(L, gid) {
    const R = window.ProofUI ? window.ProofUI.getRecord() : null; if (!R || !R.picks) return null;
    const rs = R.picks.filter((r) => r.L === L && String(r.gid) === String(gid)); if (!rs.length) return null;
    const r = rs.find((x) => x.homeScore != null && x.awayScore != null) || rs[0];
    const lg = D.getLeague(L) || { teams: {} };
    const team = (sd) => { const ab = r[sd]; const t = Object.values(lg.teams || {}).find((x) => x.abbr === ab); return Object.assign({ id: t ? t.id : ab, abbr: ab, name: r[sd + "Name"] || (t && t.name) || ab, logo: t ? t.logo : "" , records: {} }, t ? { id: t.id, logo: t.logo, name: t.name } : {}); };
    const fin = r.homeScore != null && r.awayScore != null;
    const home = team("home"), away = team("away");
    if (fin) { home.score = r.homeScore; away.score = r.awayScore; home.winner = r.homeScore > r.awayScore; away.winner = r.awayScore > r.homeScore; }
    return { id: String(gid), league: L, date: r.date, state: fin ? "post" : "pre", srcState: fin ? "post" : "pre", statusText: fin ? "Final" : "", home, away, odds: null, fromRecord: true };
  }
  // v24.3: Upset watch (info only, never changes stars). A side is flagged when it has 10% or less of the
  // moneyline bets AND 10% or less of the moneyline money, AND the line moved toward it since open.
  const mlImp = (o) => o == null || !isFinite(+o) || +o === 0 ? null : (+o > 0 ? 100 / (+o + 100) : -o / (-o + 100));
  const fmtSpreadSide = (abbr, sh) => abbr + " " + (sh === 0 ? "PK" : (sh > 0 ? "+" : "") + sh);
  function upsetWatch(L, g, a) {
    const pb = a && a.pb, o = g.odds; if (!pb || !pb.markets || !pb.markets.moneyline || !o || !o.open || g.state !== "pre") return [];
    const ml = pb.markets.moneyline, out = [];
    for (const sd of ["away", "home"]) {
      const m = ml[sd]; if (!m || m.bets == null || m.money == null) continue;
      if (!(m.bets <= 10 && m.money <= 10)) continue;
      const t = sd === "home" ? a.th : a.ta, op = o.open;
      let moved = false, moveTxt = "";
      if (op.spreadHome != null && o.spreadHome != null) {
        const toward = sd === "home" ? op.spreadHome - o.spreadHome : o.spreadHome - op.spreadHome;
        if (toward > 0) { moved = true; moveTxt = "the spread moved from " + fmtSpreadSide(a.th.abbr, op.spreadHome) + " to " + fmtSpreadSide(a.th.abbr, o.spreadHome); }
      }
      if (!moved) {
        const k = sd === "home" ? "mlHome" : "mlAway";
        const oi = mlImp(op[k]), ni = mlImp(o[k]);
        if (oi != null && ni != null && ni > oi + 1e-9) { moved = true; moveTxt = "its moneyline price shortened from " + (op[k] > 0 ? "+" : "") + op[k] + " to " + (o[k] > 0 ? "+" : "") + o[k]; }
      }
      if (!moved) continue;
      const reason = "Only " + m.bets + "% of bets and " + m.money + "% of money on " + t.abbr + ", but " + moveTxt + ".";
      out.push({ L, g, a, side: sd, abbr: t.abbr, bets: m.bets, money: m.money, reason });
    }
    return out;
  }

  // ===== v25.2.3: Final recap on the Overview of a finished game =====
  const finData = (L, gid) => { const F = window.EDGELINE_FINALS; return (F && F.games && F.games[L + "|" + gid]) || null; };
  const r1s = (x) => (Math.round(x * 10) / 10).toFixed(1);
  function finalAllPicks(L, gid) {
    const R = window.EDGELINE_LIVE_RECORD || {};
    const out = [];
    for (const r of R.picks || []) if (r.L === L && String(r.gid) === String(gid) && r.result !== "V" && !r.pulled) out.push(r);
    for (const r of R.pulledPicks || []) if (r.L === L && String(r.gid) === String(gid)) out.push(Object.assign({}, r, { wasPulled: true }));
    const ord = { spread: 0, moneyline: 1, total: 2 };
    return out.sort((x, y) => (ord[x.market] ?? 9) - (ord[y.market] ?? 9));
  }
  function finalClose(L, g) {
    const fd = finData(L, g.id), out = { spreadHome: null, total: null };
    const R = window.EDGELINE_LIVE_RECORD || {};
    for (const r of R.picks || []) {
      if (r.L !== L || String(r.gid) !== String(g.id) || !r.close) continue;
      if (r.market === "spread" && r.close.line != null) out.spreadHome = r.side === "home" ? r.close.line : -r.close.line;
      if (r.market === "total" && r.close.line != null) out.total = r.close.line;
    }
    if (out.spreadHome == null && fd && fd.close && fd.close.spreadHome != null) out.spreadHome = fd.close.spreadHome;
    if (out.total == null && fd && fd.close && fd.close.total != null) out.total = fd.close.total;
    if (g.odds) { if (out.spreadHome == null && g.odds.spreadHome != null) out.spreadHome = g.odds.spreadHome; if (out.total == null && g.odds.total != null) out.total = g.odds.total; }
    return out;
  }
  function lineScoreHtml(L, g, a) {
    const fd = finData(L, g.id); if (!fd || !fd.line || !fd.line.away || !fd.line.home) return "";
    const n = Math.max(fd.line.away.length, fd.line.home.length); if (!n) return "";
    const reg = L === "NHL" ? 3 : 4;
    const lab = (i) => i < reg ? (L === "NHL" ? "P" : "Q") + (i + 1) : (i === reg ? "OT" : (i - reg + 1) + "OT");
    const row = (sd) => { const t = sd === "home" ? a.th : a.ta; return "<tr><th>" + esc(t.abbr) + "</th>" + Array.from({ length: n }, (_, i) => "<td>" + (fd.line[sd][i] != null ? esc(String(fd.line[sd][i])) : "") + "</td>").join("") + "<td class=\"ft\"><b>" + esc(String(g[sd].score)) + "</b></td></tr>"; };
    return '<div class="fr-blk"><div class="mx-k">Score by ' + (L === "NHL" ? "period" : "quarter") + '</div><table class="fr-ls"><thead><tr><th></th>' + Array.from({ length: n }, (_, i) => "<th>" + lab(i) + "</th>").join("") + '<th class="ft">Final</th></tr></thead><tbody>' + row("away") + row("home") + "</tbody></table></div>";
  }
  function ourCallHtml(L, g, a) {
    const pr = a.pr; if (!pr || pr.projAway == null || pr.projHome == null) return "";
    const hs = Number(g.home.score), as = Number(g.away.score); if (!isFinite(hs) || !isFinite(as)) return "";
    const pa = Number(f1(pr.projAway)), ph = Number(f1(pr.projHome));
    const rows = [];
    rows.push('<div class="fr-cr head"><span></span><span>Projected</span><span>Final</span><span>Off by</span></div>');
    rows.push('<div class="fr-cr"><span>' + esc(a.ta.abbr) + "</span><span>" + r1s(pa) + "</span><span>" + as + "</span><span>" + r1s(Math.abs(as - pa)) + "</span></div>");
    rows.push('<div class="fr-cr"><span>' + esc(a.th.abbr) + "</span><span>" + r1s(ph) + "</span><span>" + hs + "</span><span>" + r1s(Math.abs(hs - ph)) + "</span></div>");
    const notes = [];
    if (hs !== as) {
      const act = hs > as ? a.th : a.ta;
      if (Math.abs(ph - pa) < 0.05) notes.push("We projected a tie. " + esc(act.abbr) + " won.");
      else { const pw = ph > pa ? a.th : a.ta; notes.push("Winner: we had " + esc(pw.abbr) + ". " + esc(act.abbr) + " won, so our call was " + (pw === act ? '<b class="ok">right</b>' : '<b class="bad">wrong</b>') + "."); }
    }
    const cl = finalClose(L, g);
    const spn = spreadName(L);
    if (cl.spreadHome != null) {
      const pm = ph - pa, am = hs - as;
      const line = cl.spreadHome; // closing spread for the home team
      const favTxt = line === 0 ? "pick'em" : line < 0 ? esc(a.th.abbr) + " " + ln(line) : esc(a.ta.abbr) + " " + ln(-line);
      const cover = am + line; // >0 home covered
      const res = cover === 0 ? "push" : cover > 0 ? esc(a.th.abbr) + " covered" : esc(a.ta.abbr) + " covered";
      const projCover = pm + line;
      const side = projCover === 0 ? "" : projCover > 0 ? esc(a.th.abbr) : esc(a.ta.abbr);
      notes.push(esc(spn.charAt(0).toUpperCase() + spn.slice(1)) + ": closed " + favTxt + ". We projected " + (Math.abs(pm) < 0.05 ? "a tie" : esc((pm > 0 ? a.th : a.ta).abbr) + " by " + r1s(Math.abs(pm))) + ", final margin " + (am === 0 ? "tie" : esc((am > 0 ? a.th : a.ta).abbr) + " by " + Math.abs(am)) + ". " + res.charAt(0).toUpperCase() + res.slice(1) + (side ? " (we projected " + side + ")" : "") + ".");
    }
    if (cl.total != null) {
      const pt = pa + ph, at = hs + as;
      const res = at === cl.total ? "Push" : at > cl.total ? "Over" : "Under";
      const lean = Math.abs(pt - cl.total) < 0.05 ? "" : pt > cl.total ? "Over" : "Under";
      notes.push("Total: closed " + cl.total + ". We projected " + r1s(pt) + ", final " + at + ". " + res + (lean ? " (we leaned " + lean + ")" : "") + ".");
    }
    return '<div class="fr-blk"><div class="mx-k">Our call vs what happened</div><div class="fr-call">' + rows.join("") + "</div>" + (notes.length ? '<ul class="fr-notes">' + notes.map((x) => "<li>" + x + "</li>").join("") + "</ul>" : "") + "</div>";
  }
  const starTxt = (n) => n == null ? "" : '<span class="fr-st">' + "★".repeat(Math.max(0, n)) + "</span>";
  function finalPicksHtml(L, g) {
    const list = finalAllPicks(L, g.id);
    if (!list.length) return "";
    return '<div class="fr-blk"><div class="mx-k">Our picks</div><div class="fr-chips">' + list.map((r) => {
      const pi = r.wasPulled ? pulledInfo(r) : null;
      const res = r.wasPulled ? pi.tag : r.result === "W" ? "Win" : r.result === "L" ? "Loss" : r.result === "P" ? "Push" : "";
      const cls = r.wasPulled ? "V" : r.result || "";
      return '<span class="fr-chip' + (r.wasPulled ? " pulled" : "") + '"><b>' + esc(r.label || "") + "</b>" + starTxt(r.stars) + (res ? (r.wasPulled ? '<span class="pulltag">' + esc(res) + "</span>" : '<em class="' + cls + '">' + res + "</em>") : "") + "</span>";
    }).join("") + "</div>" + list.filter((r) => r.wasPulled).map((r) => { const pi = pulledInfo(r); return '<div class="pullnote fr-pull"><b>' + esc(r.label || "") + ":</b> " + esc(pi.detail) + '<span class="pn-when">' + esc(pulledWhen(pi.at)) + " Not graded.</span></div>"; }).join("") + "</div>";
  }
  function finalPropsHtml(L, g) {
    const R = window.EDGELINE_LIVE_RECORD || {};
    const list = ((R.props && R.props.picks) || []).filter((x) => x.L === L && String(x.gid) === String(g.id));
    if (!list.length) return "";
    return '<div class="fr-blk"><div class="mx-k">Our props</div><div class="fr-chips">' + list.map((x) => {
      const res = x.pulled ? "Pulled" : x.result === "W" ? "Hit" : x.result === "L" ? "Miss" : x.result === "P" ? "Push" : x.result === "V" ? "Void" : "";
      const cls = x.pulled || x.result === "V" ? "V" : x.result || "";
      return '<span class="fr-chip"><b>' + esc(x.player) + " " + (x.side === "under" ? "Under " : "Over ") + esc(String(x.line)) + " " + esc(x.stat || "") + "</b>" + starTxt(x.stars) + (res ? '<em class="' + cls + '">' + res + "</em>" : "") + "</span>";
    }).join("") + "</div></div>";
  }
  const FR_STATS = {
    NBA: [["fieldGoalPct", "FG%", "pct"], ["threePointFieldGoalPct", "3PT%", "pct"], ["totalRebounds", "Rebounds", "num"], ["totalTurnovers", "Turnovers", "num", true], ["assists", "Assists", "num"]],
    NFL: [["totalYards", "Total yards", "num"], ["netPassingYards", "Passing yards", "num"], ["rushingYards", "Rushing yards", "num"], ["turnovers", "Turnovers", "num", true], ["possessionTime", "Time of possession", "time"]],
    NHL: [["shotsTotal", "Shots", "num"], ["faceoffPercent", "Faceoff %", "pct"], ["hits", "Hits", "num"], ["blockedShots", "Blocked shots", "num"]],
    MLB: [["hits", "Hits", "num"], ["homeRuns", "Home runs", "num"], ["errors", "Errors", "num", true]],
  };
  function teamStatsHtml(L, g, a) {
    const fd = finData(L, g.id); if (!fd || !fd.stats || !fd.stats.away || !fd.stats.home) return "";
    const toNum = (v, kind) => { if (v == null || v === "") return null; if (kind === "time") { const m = String(v).match(/^(\d+):(\d+)$/); return m ? +m[1] * 60 + +m[2] : null; } return num2(v); };
    const rows = [];
    for (const [k, lab, kind, lowerBetter] of FR_STATS[L] || []) {
      const va = fd.stats.away[k], vh = fd.stats.home[k]; const na = toNum(va, kind), nh = toNum(vh, kind);
      if (na == null || nh == null) continue;
      const tot = Math.abs(na) + Math.abs(nh) || 1;
      const wa = Math.round(Math.abs(na) / tot * 100);
      rows.push('<div class="fr-sr"><div class="fr-sv' + (!lowerBetter && na > nh || lowerBetter && na < nh ? " lead" : "") + '">' + esc(String(va)) + (kind === "pct" ? "%" : "") + '</div><div class="fr-sb"><i class="a" style="width:' + wa + '%"></i><i class="h" style="width:' + (100 - wa) + '%"></i></div><div class="fr-sv r' + (!lowerBetter && nh > na || lowerBetter && nh < na ? " lead" : "") + '">' + esc(String(vh)) + (kind === "pct" ? "%" : "") + '</div><div class="fr-sl">' + lab + "</div></div>");
    }
    if (!rows.length) return "";
    return '<div class="fr-blk"><div class="fr-sh"><span class="mx-k">Team stats</span><span class="fr-teams"><b class="team-subh"' + tcStyle(L, a.ta) + '>' + esc(a.ta.abbr) + "</b><b class=\"team-subh\"" + tcStyle(L, a.th) + ">" + esc(a.th.abbr) + "</b></span></div>" + rows.join("") + "</div>";
  }
  const num2 = (v) => { const n = Number(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : null; };
  function finalRecap(L, g, a) {
    const pr = a.pr;
    let h = '<aside class="mx-side fr"><div class="fr-title">Final recap</div>';
    h += ourCallHtml(L, g, a);
    h += finalPropsHtml(L, g);
    h += teamStatsHtml(L, g, a);
    if (pr && pr.homeWinProb != null) {
      const when = L === "NBA" ? "tip-off" : L === "NHL" ? "puck drop" : "kickoff";
      h += '<div class="fr-pre">Before ' + when + " we had " + esc(a.ta.abbr) + " " + pct(1 - pr.homeWinProb) + " · " + esc(a.th.abbr) + " " + pct(pr.homeWinProb) + ".</div>";
    }
    return h + "</aside>";
  }


  // v25.3.4: upgraded Odds tab (approved mockup). Chances come from the same model output as the Overview.
  const bookName = (p) => { const s = String(p || "").trim(); if (!s || /^unknown$/i.test(s)) return ""; return /^draft ?kings( - live odds)?$/i.test(s) ? "DraftKings" : s; };
  const BOOK_PAGES = {
    DraftKings: { NFL: "https://sportsbook.draftkings.com/leagues/football/nfl", NBA: "https://sportsbook.draftkings.com/leagues/basketball/nba", MLB: "https://sportsbook.draftkings.com/leagues/baseball/mlb", NHL: "https://sportsbook.draftkings.com/leagues/hockey/nhl" },
    "ESPN BET": { NFL: "https://sportsbook.thescore.bet/", NBA: "https://sportsbook.thescore.bet/sport/basketball/organization/united-states/competition/nba", MLB: "https://sportsbook.thescore.bet/", NHL: "https://sportsbook.thescore.bet/" },
    "theScore Bet": { NFL: "https://sportsbook.thescore.bet/", NBA: "https://sportsbook.thescore.bet/sport/basketball/organization/united-states/competition/nba", MLB: "https://sportsbook.thescore.bet/", NHL: "https://sportsbook.thescore.bet/" },
    Caesars: { NFL: "https://sportsbook.caesars.com/us/nv/bet/football", NBA: "https://sportsbook.caesars.com/us/nv/bet/basketball", MLB: "https://sportsbook.caesars.com/us/nv/bet/baseball", NHL: "https://sportsbook.caesars.com/us/nv/bet/hockey" },
  };
  const dkLinks = {};
  function dkGameLink(pc) {
    const p = (pc || []).find((x) => /draftkings/i.test((x.provider && x.provider.name) || "")) || null; if (!p) return "";
    const l = (p.links || []).find((x) => (x.rel || []).includes("game")) || (p.links || [])[0]; if (!l || !l.href) return "";
    try { const u = new URL(l.href); const pre = u.searchParams.get("preurl"); if (pre && /^https:\/\/sportsbook\.draftkings\.com\/event\//.test(pre)) return pre; if (u.hostname === "sportsbook.draftkings.com" && /^\/event\//.test(u.pathname)) return l.href; } catch (e) {}
    return "";
  }
  function oddsLinkMount() {
    const el = document.querySelector("#app a.om-bet[data-dk]"); if (!el) return;
    const L = el.dataset.l, id = el.dataset.dk, key = L + "|" + id;
    const apply = (u) => { const a = document.querySelector("#app a.om-bet[data-dk='" + id + "']"); if (a && u) a.href = u; };
    if (dkLinks[key] != null) { apply(dkLinks[key]); return; }
    if (!TP_PATH[L]) return;
    const hosts = ["https://site.api.espn.com/apis/site/v2/sports/", "https://site.web.api.espn.com/apis/site/v2/sports/"];
    (async () => {
      for (let i = 0; i < 2; i++) {
        try { const r = await fetch(hosts[i] + TP_PATH[L] + "/summary?event=" + encodeURIComponent(id), { cache: "no-store" }); if (!r.ok) continue; const j = await r.json(); dkLinks[key] = dkGameLink(j && j.pickcenter); apply(dkLinks[key]); return; } catch (e) {}
      }
    })();
  }
  // Shared with the Overview "Our chance to win" bar: one model output for both tabs.
  function modelChance(pr, market, side) {
    if (!pr) return null;
    if (market === "moneyline") return pr.homeWinProb == null ? null : side === "home" ? pr.homeWinProb : 1 - pr.homeWinProb;
    if (market === "spread") return pr.homeCoverProb == null ? null : side === "home" ? pr.homeCoverProb : 1 - pr.homeCoverProb;
    if (market === "total") return pr.overProb == null ? null : side === "over" ? pr.overProb : 1 - pr.overProb;
    return null;
  }
  function oddsTab(L, g, a, o) {
    const R = window.EDGELINE_LIVE_RECORD || {};
    const saved = (Array.isArray(R.picks) ? R.picks : []).filter((r) => r.L === L && String(r.gid) === String(g.id) && r.result !== "V" && !r.pulled);
    const pulled = pulledFor(L, g.id);
    const book = bookName(o.provider);
    const op = o.open || {};
    const imp = (n) => n == null ? null : n < 0 ? -n / (-n + 100) : 100 / (n + 100);
    const rank = (x, y) => (y.stars - x.stars) || ((y.score || 0) - (x.score || 0));
    const main = saved.length ? saved.slice().sort((x, y) => (Number(!!y.recommended) - Number(!!x.recommended)) || rank(x, y))[0] : null;
    const curPrice = (r) => { const sd = r.side; if (r.market === "spread") return sd === "away" ? (o.spreadOddsAway ?? o.spreadOdds) : (o.spreadOddsHome ?? o.spreadOdds); if (r.market === "moneyline") return sd === "away" ? o.mlAway : o.mlHome; return sd === "over" ? (o.overOdds ?? o.totalOdds) : (o.underOdds ?? o.totalOdds); };
    const curLine = (r) => { if (r.market === "spread") return o.spreadHome == null ? null : r.side === "away" ? -o.spreadHome : o.spreadHome; if (r.market === "total") return o.total; return null; };
    const markets = [
      { key: "spread", title: spreadName(L), sub: "Chance to cover", sides: [
        { side: "away", t: a.ta, line: o.spreadHome == null ? null : -o.spreadHome, odd: o.spreadOddsAway ?? o.spreadOdds, open: op.spreadHome == null ? null : -op.spreadHome },
        { side: "home", t: a.th, line: o.spreadHome, odd: o.spreadOddsHome ?? o.spreadOdds, open: op.spreadHome }] },
      { key: "moneyline", title: "Moneyline", sub: "Chance to win", sides: [
        { side: "away", t: a.ta, line: o.mlAway, odd: o.mlAway, open: op.mlAway },
        { side: "home", t: a.th, line: o.mlHome, odd: o.mlHome, open: op.mlHome }] },
      { key: "total", title: "Total", sub: "Chance to hit", sides: [
        { side: "over", name: "Over", line: o.total, odd: o.overOdds ?? o.totalOdds, open: op.total },
        { side: "under", name: "Under", line: o.total, odd: o.underOdds ?? o.totalOdds, open: op.total }] },
    ];
    const fmt = (m, n) => m === "total" ? String(n) : m === "spread" && n === 0 ? "PK" : odds(n);
    let cards = "";
    for (const m of markets) {
      const sides = m.sides.filter((s) => s.line != null);
      if (!sides.length) continue;
      const sv = saved.find((r) => r.market === m.key) || null;
      const pl = pulled.find((r) => r.market === m.key) || null;
      const hi = !!sv && Number(sv.stars) >= 3; // v25.3.5: 1–2★ picks are never highlighted
      let inner = "";
      for (const s of sides) {
        const chosen = !!sv && sv.side === s.side;
        const sel = !!(hi && chosen);
        const prob = modelChance(a.pr, m.key, s.side);
        let move = "";
        if (s.open != null) {
          if (Number(s.line) === Number(s.open)) move = '<span class="om-move om-none">No move</span>';
          else { const up = m.key === "moneyline" ? imp(s.line) < imp(s.open) : Number(s.line) > Number(s.open); move = '<span class="om-move ' + (up ? "om-up" : "om-down") + '">' + (up ? "↑" : "↓") + " from " + fmt(m.key, s.open) + "</span>"; }
        }
        let bottom = "";
        if (chosen) {
          const cp = curPrice(sv), cl = curLine(sv);
          const priceDiff = sv.odds != null && cp != null && sv.odds !== cp;
          const lineDiff = m.key !== "moneyline" && sv.line != null && cl != null && Number(sv.line) !== Number(cl);
          const low = Number(sv.stars) <= 2;
          let tag = sv.verdict ? ODDSW[sv.verdict] : null;
          if (low && tag === "Good price") tag = null;
          if (priceDiff || lineDiff) bottom += '<span class="om-note">Saved at ' + (lineDiff ? (m.key === "total" ? (sv.side === "over" ? "Over " : "Under ") + sv.line : odds(sv.line)) + (priceDiff ? " (" + odds(sv.odds) + ")" : "") : odds(sv.odds)) + (tag ? " · " + tag : "") + "</span>";
          else if (tag && cp != null) bottom += '<span class="om-tag ' + (tag === "Good price" ? "good" : "") + '">' + tag + "</span>";
        }
        const pick = sel ? '<span class="om-pick"><span class="om-fullpick">' + (sv === main ? "Our pick" : "Saved pick") + " · </span>" + sv.stars + "★</span>"
          : chosen && Number(sv.stars) >= 1 && Number(sv.stars) <= 2 ? '<span class="om-pass">' + sv.stars + "★ · Pass</span>" : "";
        const ip = imp(s.odd);
        inner += '<div class="om-side' + (sel ? " sel" : "") + '">'
          + '<div class="om-team"><span class="om-name">' + (s.t ? logo(s.t) + esc(nick(s.t)) : esc(s.name)) + "</span>" + pick + "</div>"
          + '<div class="om-price"><span class="om-value"><b>' + fmt(m.key, s.line) + "</b>" + (m.key !== "moneyline" && s.odd != null ? '<span class="om-odds">(' + odds(s.odd) + ")</span>" : "") + "</span>" + move + "</div>"
          + (prob != null ? '<div class="om-ch om-ours"><span>Our chance</span><b>' + pct(prob) + "</b></div>" : "")
          + (ip != null ? '<div class="om-ch' + (prob == null ? " om-firstch" : "") + '"><span>Book’s chance</span><b>' + pct(ip) + "</b></div>" : "")
          + '<div class="om-bottom">' + bottom + "</div></div>";
      }
      const note = pl ? '<div class="om-cardnote">Saved pick ' + esc(pl.label || "") + " was pulled" + (pl.pulledReason ? ": " + esc(String(pl.pulledReason).replace(/^Pulled\s*·\s*/, "").replace(/\.$/, "")) : "") + ".</div>" : "";
      cards += '<section class="om-card"><div class="om-h"><h3>' + esc(m.title) + "</h3><small>" + m.sub + "</small>" + (book ? '<span class="om-book">' + esc(book) + "</span>" : "") + "</div>"
        + '<div class="om-sides' + (hi ? " hastag" : "") + '">' + inner + "</div>" + note + "</section>";
    }
    if (!cards) return "<div class='empty'>No odds posted yet for this game.</div>";
    const sportUrl = book && BOOK_PAGES[book] ? BOOK_PAGES[book][L] : "";
    const gameUrl = book === "DraftKings" ? (o.link || dkLinks[L + "|" + g.id] || "") : "";
    const href = gameUrl || sportUrl;
    const btn = book && href ? '<a class="om-bet" target="_blank" rel="noopener nofollow" href="' + esc(href) + '"' + (book === "DraftKings" && !gameUrl ? ' data-dk="' + esc(String(g.id)) + '" data-l="' + L + '"' : "") + ">Bet at " + esc(book) + " ›</a>" : "";
    return '<div class="om"><div class="om-top"><h2>Lines and prices</h2>' + btn + '</div><div class="om-grid">' + cards + '</div><div class="om-foot"><span>Book’s chance comes from the current price.</span><span>21+ · Gambling problem? Call 1-800-GAMBLER</span></div></div>';
  }

  function viewGame() {
    const L = route.L; let g = D.getGame(L, route.id); if (!g) g = savedGameFromRecord(L, route.id); // v23.4: Proof picks for games no longer in the schedule still open a Matchup page
    if (!g) return "<div class='empty'>Game not found in snapshot.</div>";
    const a = analyze(L, g); if (!a) return "<div class='empty'>Team data missing.</div>";
    const tab = route.tab || "matchup", o = g.odds;
    // v24.3: plain record wording + season ATS record and league rank
    const tbOf = (lg, t) => { try { const tb = D.getTeamBetting(lg, t); return tb && tb.src === "real" ? tb : null; } catch (e) { return null; } };
    const atsPhrase = L === "NHL" ? " on the puck line" : L === "MLB" ? " on the run line" : " against the spread";
    const atsTip = (L === "NHL" ? "Puck line: did the team beat the 1.5-goal line." : L === "MLB" ? "Run line: did the team beat the 1.5-run line." : "Against the spread (ATS): did the team beat the point spread.") + " Rank is by win rate among " + L + " teams this season. Teams with the same rate share a rank.";
    const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th");
    const atsLine = (t) => {
      const tb = tbOf(L, t); const r = tb && tb.ats && tb.ats.overall; if (!r) return "";
      const w = +r[0] || 0, l = +r[1] || 0, pu = +r[2] || 0; if (w + l + pu === 0) return "";
      const rate = (x) => { const a = +x[0] || 0, b = +x[1] || 0, c = +x[2] || 0; return a + b + c ? (a + 0.5 * c) / (a + b + c) : null; };
      const mine = rate(r); let better = 0, counted = 0;
      for (const o of teamsOf(L)) { const ob = tbOf(L, o); const orr = ob && ob.ats && ob.ats.overall; const v = orr ? rate(orr) : null; if (v == null) continue; counted++; if (v > mine + 1e-9) better++; }
      const rank = counted > 1 ? '<span class="mx-rank">' + ord(better + 1) + " in " + L + "</span>" : "";
      const ab = L === "NHL" ? ["PL", "puck line"] : L === "MLB" ? ["RL", "run line"] : ["ATS", "against the spread"]; // v25.0: short label, full words on hover
      return '<small class="mx-ats" data-tip="' + esc(atsTip) + '" tabindex="0"><span class="mx-atsw"><span class="mx-rec">' + w + "-" + l + (pu ? "-" + pu : "") + '</span> <abbr class="mx-abbr" title="' + ab[1] + '">' + ab[0] + "</abbr></span>" + rank + "</small>";
    };
    const side = (t, s) => '<a class="mx-team ' + s + '" href="#/' + L + "/team/" + t.id + '"' + tcStyle(L, t) + ">" + logo(t) + '<span class="mx-tn"><b>' + esc(t.name) + '</b><small class="mx-recs"><span class="mx-rec">' + esc(gRec(g, s, t)) + " overall</span>" + (s === "away" ? (t.rec.road ? '<span class="mx-rec mx-split">' + esc(recWL(t.rec.road)) + " on the road</span>" : "") : (t.rec.home ? '<span class="mx-rec mx-split">' + esc(recWL(t.rec.home)) + " at home</span>" : "")) + "</small>" + atsLine(t) + "</span></a>";
    const when = new Date(g.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    let h = '<div class="mxhead"><a class="back" href="#/' + L + '/odds">‹ Games</a>' + side(a.ta, "away") + '<div class="mx-mid">' + (g.state === "pre" ? "<b>" + when + " · " + tlabel(g.date) + "</b>" : '<b class="' + (g.state === "in" ? "livetxt" : "") + '">' + (g.state === "in" ? '<i class="livedot"></i>' : "") + esc(g.statusText) + "</b> <span>" + when + "</span>") +
      '<div class="muted">' + [g.venue ? esc(g.venue.name) + (g.venue.indoor ? " (indoor)" : "") : "", esc(g.broadcast || "")].filter(Boolean).join(" · ") + "</div>" + "</div>" + side(a.th, "home") + "</div>" + (g.state !== "pre" ? scoreBlock(L, g, "page") : "") + gameTabs(L, g, tab);
    if (tab === "plays") h += playsHtml(L, g, a);
    if (g.state === "post" && !["matchup", "advanced", "plays"].includes(tab)) h += '<div class="warn">This game is final. Pre-game detail (odds, injuries, props, weather) is kept only for upcoming games.</div>';
    const pair = (title, fa, fh, src) => (fa === "" && fh === "") ? "" : '<tr><td>' + title + " " + (src ? B(src) : "") + '</td><td class="c">' + fa + '</td><td class="c">' + fh + "</td></tr>";
    if (tab === "matchup") {
      const sA = Object.fromEntries(statRows(L, a.ta)), sH = Object.fromEntries(statRows(L, a.th));
      const labels = [...new Set([...Object.keys(sA), ...Object.keys(sH)])];
      const rA = D.getRest(L, g, "away"), rH = D.getRest(L, g, "home");
      const bs = D.betSrc(L), atsRows = bs === "real" ? pair("ATS overall", rec(a.tbA.ats.overall), rec(a.tbH.ats.overall)) + pair("ATS home / road", rec(a.tbA.ats.home) + " / " + rec(a.tbA.ats.road), rec(a.tbH.ats.home) + " / " + rec(a.tbH.ats.road)) + pair("ATS as favorite / underdog", rec(a.tbA.ats.fav) + " / " + rec(a.tbA.ats.dog), rec(a.tbH.ats.fav) + " / " + rec(a.tbH.ats.dog)) + pair("Over-under-push", rec(a.tbA.ou.overall), rec(a.tbH.ou.overall)) : "";
      const restTxt = (r) => r ? r.days + (r.b2b ? " (B2B)" : "") : null;
      if (g.state === "pre") h += ovJump();
      h += '<div class="mx-top" id="ov-pick"><div class="mx-acol">' + mxAnswer(L, g, a) + (g.state !== "pre" ? '<div id="topPerf" class="tp-slot" data-l="' + L + '" data-g="' + esc(String(g.id)) + '" hidden></div>' : "") + '</div>' + mxSide(L, g, a) + "</div>"; // v25.2: Top performers under the result card
      if (g.state === "pre") {
        h += ovHead("ov-teams", "02", "Teams", "Form, trends and vs each other");
        h += '<div class="two mx-two">' + formPanel(L, g, a.ta) + formPanel(L, g, a.th) + "</div>";
        h += '<div class="two mx-two">' + trendSentences(L, g, a) + '<div class="mx-col">' + h2hPanel(L, g, a);
        h += '</div></div>';
        h += playersPropsSection(L, g, a);
        h += publicBetsPanel(L, g, a);
        if (window.TrendsUI) h += window.TrendsUI.renderGamePanel(L, g, a, 3);
      } else {
        if (g.state === "pre") h += playerDepthPanel(L, g, a);
        if (g.state === "pre") h += publicBetsPanel(L, g, a);
        if (g.state !== "post" && window.TrendsUI) h += window.TrendsUI.renderGamePanel(L, g, a, 3);
        h += '<div class="two mx-two">' + formPanel(L, g, a.ta) + formPanel(L, g, a.th) + "</div>";
        h += '<div class="two mx-two">' + trendSentences(L, g, a) + '<div class="mx-col">' + h2hPanel(L, g, a);
        h += '</div></div>';
      }
      const mxHead = '<thead><tr><th></th><th class="c team-subh"' + tcStyle(L, a.ta) + '>' + logo(a.ta) + esc(a.ta.abbr) + '</th><th class="c team-subh"' + tcStyle(L, a.th) + '>' + logo(a.th) + esc(a.th.abbr) + '</th></tr></thead>';
      const mxGrp = (title, rows) => rows ? '<div class="mxrg"><div class="mxrg-t">' + title + '</div><div class="scroll"><table class="grid mxrec">' + mxHead + '<tbody>' + rows + '</tbody></table></div></div>' : '';
      h += '<details class="panel fold mxrecs"><summary><h3>Records, splits & team stats</h3></summary><div class="mxrgs">' +
        '<div class="mxrg-stack">' + mxGrp('Records & splits',         pair("Overall", esc(recWL(a.ta.rec.overall) || "—"), esc(recWL(a.th.rec.overall) || "—")) + pair("Home", esc(a.ta.rec.home || "—"), esc(a.th.rec.home || "—")) + pair("Road", esc(a.ta.rec.road || "—"), esc(a.th.rec.road || "—")) + (a.ta.rec.l10 || a.th.rec.l10 ? pair("Last 10", esc(recWL(a.ta.rec.l10) || "—"), esc(recWL(a.th.rec.l10) || "—")) : "") + pair("Streak", esc(a.ta.rec.streak || "—"), esc(a.th.rec.streak || "—")) + atsRows) +
        mxGrp('Scoring', pair("Scored / allowed per game", f1(a.ta.rec.pfpg) + " / " + f1(a.ta.rec.papg), f1(a.th.rec.pfpg) + " / " + f1(a.th.rec.papg)) + (restTxt(rA) || restTxt(rH) ? pair("Days of rest", restTxt(rA) || "—", restTxt(rH) || "—") : "")) + '</div>' +
        (labels.length > 8 ? mxGrp('Team stats', labels.slice(0, Math.ceil(labels.length / 2)).map((l) => pair(esc(l), esc(sA[l] ?? "—"), esc(sH[l] ?? "—"))).join("")) + mxGrp('Team stats (continued)', labels.slice(Math.ceil(labels.length / 2)).map((l) => pair(esc(l), esc(sA[l] ?? "—"), esc(sH[l] ?? "—"))).join("")) : mxGrp('Team stats', labels.map((l) => pair(esc(l), esc(sA[l] ?? "—"), esc(sH[l] ?? "—"))).join(""))) +
        '</div>' + (bs === "real" ? '<p class="note mxsrc">ATS and over/under: real closing lines.</p>' : '<p class="note mxsrc">Season against-the-spread records are left out here: no free source has them for the ' + L + "; see Last 5 and Head-to-head for real covers.</p>") + "</details>";
    }
    if (tab === "prediction") {
      const pr = a.pr;
      if (!pr) h += "<div class='empty'>Not enough data to project.</div>";
      else {
        const mkt = pr.market ? pr.market.a : null;
        h += '<section class="panel pred-strip"><div class="ps-cell"><div class="mx-k">Our projected score ' + B("model") + '</div><div class="mx-v"><span class="mx-pl">' + esc(a.ta.abbr) + " " + f1(pr.projAway) + '</span> <span class="mx-pl">' + esc(a.th.abbr) + " " + f1(pr.projHome) + '</span></div><div class="muted">' + seeLine(a, pr) + '</div></div><div class="ps-cell ps-wide"><div class="mx-k">Our chance to win</div>' + probBar("Our chance", modelChance(a.pr, "moneyline", "home"), a, "model") + oddsLine(a, pr) + '</div><details class="ps-how"><summary>How we made this</summary><p>We project each team\'s score from its real points scored and allowed per game, home field and recent form, then compare our chances with the betting price. The price is never used to make the pick.</p></details></section>';
        h += '<div class="cards p3">' + (a.picks.map((p) => pickCard(L, g, p, a, false)).join("") || "<div class='empty'>No posted lines to evaluate.</div>") + "</div>";
      }
    }
    if (tab === "odds") {
      h += oddsTab(L, g, a, o);
    }
    if (tab === "movement") {
      if (!o) h += "<div class='empty'>No odds posted yet.</div>";
      else {
        const mv = (n, x, y, fmtf) => `<tr><td>${n}</td><td class="num">${fmtf(x)}</td><td class="num">${fmtf(y)}</td><td>${x == null || y == null ? "—" : x === y ? "No change" : (y < x ? '<span class="up">▼ ' : '<span class="down">▲ ') + fmtf(Math.round((y - x) * 10) / 10).replace("+", "") + "</span>"}</td></tr>`;
        h += `<div><div class="panel"><h3>Line movement (real)</h3>${moveList(L, g, a)}</div>
          ` + publicBetsPanel(L, g, a) + `</div>`;
      }
    }
    if (tab === "props") { const pk = sortPropPicks(buildPropPicks(L).filter((r) => r.g.id === g.id));
      h += pk.length ? `<div class="secthead"><h2>Prop picks for this game</h2></div><div class="cards">${pk.map((r) => propPickCard(L, r, false)).join("")}</div>` : "<div class='empty'>No player prop lines are posted yet for this game. Sportsbooks usually post props a day or two before each game.</div>"; }
    if (tab === "injuries") {
      if (!g.injuries) h += "<div class='empty'>Injury report not stored for this game.</div>";
      else h += `<div class="two">${["away", "home"].map((s) => { const t = s === "home" ? a.th : a.ta; const list = g.injuries[s]; return `<div class="panel team-card"${teamHeadStyle(L, t)}><h3>${logo(t)} ${esc(t.name)} — ${list.length} listed (real)</h3><table class="grid"><thead><tr><th>Player</th><th>Pos</th><th>Status</th><th>Detail</th></tr></thead><tbody>${list.map((i) => `<tr><td>${esc(i.name)}</td><td>${POS(i.pos)}</td><td>${esc(i.status || "")}${i.date ? '<div class="note">' + esc(injUpd(i.date)) + '</div>' : ""}</td><td class="note">${esc(i.detail || "")}</td></tr>`).join("") || "<tr><td colspan=4 class='note'>No injuries listed.</td></tr>"}</tbody></table></div>`; }).join("")}</div>`;
    }
    if (tab === "trends") {
      if (window.TrendsUI) h += window.TrendsUI.renderGamePanel(L, g, a, 6);
      const ins = teamInsights(L).filter((i) => i.t && (i.t.id === a.th.id || i.t.id === a.ta.id));
      h += `<div class="two"><div class="panel"><h3>Game insights ${B("model")}</h3><div class="body">${a.picks.map((p) => reasoning(L, g, p, a)).join("") || "<div class='note'>No posted lines to evaluate.</div>"}</div></div><div class="panel"><h3>Team trends</h3><div class="body">${ins.map(insightHtml).join("") || "<div class='note'>No strong patterns for these teams.</div>"}</div></div></div>`;
    }
    if (tab === "weather") {
      const w = a.wx;
      let note = "";
      if (w.indoor) note = "Indoor venue — weather has no effect on play.";
      else if (w.temp == null) note = L === "NBA" || L === "NHL" ? "Indoor sport — weather not relevant." : "No forecast in the feed yet (it is added a few days before kickoff).";
      else { const n = []; if ((w.gust ?? 0) >= 15) n.push("wind gusts of 15 mph or more tend to cut down passing and kicking, which favors the under"); if (w.temp <= 32) n.push("freezing temperatures slightly lower scoring"); if ((w.precip ?? 0) >= 50) n.push("high precipitation chance means ball security issues, so it favors the under"); note = n.length ? n.join("; ") + "." : "Mild conditions, with little expected effect on the total."; }
      h += `<div class="panel"><h3>Weather ${w.src === "real" ? '<span class="badge real">REAL</span>' : B("unavailable")}</h3><div class="body kv"><div>Venue</div><div>${g.venue ? esc(g.venue.name) + (g.venue.indoor ? " (indoor/dome)" : " (outdoor)") : "—"}</div><div>Conditions</div><div>${esc(w.text || "—")}</div><div>Temperature</div><div>${w.temp != null ? w.temp + "°F" : "—"}</div><div>Wind gust</div><div>${w.gust != null ? w.gust + " mph" : "—"}</div><div>Precipitation chance</div><div>${w.precip != null ? w.precip + "%" : "—"}</div><div>Impact on total</div><div>${esc(note)} ${B("model")}</div></div></div>`;
    }
    if (tab === "advanced") {
      const cfg = ADV[L], eA = D.getTeamEfficiency(L, a.ta), eH = D.getTeamEfficiency(L, a.th);
      h += `<div class="panel"><h3>Advanced metrics</h3><table class="grid"><thead><tr><th>Metric</th><th class="c">${esc(a.ta.abbr)}</th><th class="c">${esc(a.th.abbr)}</th></tr></thead><tbody>${cfg.real.map((c) => pair(c[0], esc(c[1](a.ta) ?? "—"), esc(c[1](a.th) ?? "—"), c[2])).join("")}${cfg.smp.map((c) => pair(c[0], V(eA, c[1](eA)), V(eH, c[1](eH)), eA.src)).join("")}${cfg.sit.map((c) => pair(c[0], V(a.tbA, c[1](a.tbA)), V(a.tbH, c[1](a.tbH)), D.betSrc(L))).join("")}</tbody></table></div>`;
    }
    return h;
  }

  // ---------- router & events ----------
  const GMAIN = ["matchup", "plays", "prediction", "odds", "props"];
  function gameTabs(L, g, tab) {
    const link = ([k, n]) => `<a href="#/${L}/game/${g.id}/${k}" class="${k === tab ? "on" : ""}">${k === "plays" && g.state === "in" ? '<i class="livedot"></i>' : ""}${n}</a>`;
    const all = GTABS.filter((t) => t[0] !== "plays" || g.state !== "pre");
    const main = all.filter((t) => GMAIN.includes(t[0])), more = all.filter((t) => !GMAIN.includes(t[0]));
    const act = more.find((t) => t[0] === tab);
    return `<div class="subnav">${main.concat(more).map(link).join("")}</div>`; // v23.1: every game tab in one sideways-scrolling row (no "More" menu)
  }
  function bind() {
    document.querySelectorAll("#app .ovjump a[data-ov]").forEach((el) => el.addEventListener("click", (e) => {
      e.preventDefault();
      const t = document.getElementById(el.dataset.ov);
      if (!t) return;
      el.parentElement.querySelectorAll("a").forEach((x) => x.classList.toggle("on", x === el));
      let off = 0;
      document.querySelectorAll("header.top, #scoreStrip, #app .subnav").forEach((bar) => {
        const cs = getComputedStyle(bar);
        if ((cs.position !== "sticky" && cs.position !== "fixed") || cs.display === "none" || bar.hidden) return;
        const top = parseFloat(cs.top) || 0;
        if (top < 0) return;
        off = Math.max(off, top + bar.getBoundingClientRect().height);
      });
      t.style.scrollMarginTop = off + "px";
      t.scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    document.querySelectorAll("#app button.ppmore").forEach((b) => b.addEventListener("click", () => { const box = b.closest(".ppmore-row") ? b.closest(".ppmore-row").previousElementSibling : b.previousElementSibling; if (!box || !box.classList.contains("ppx")) return; const open = !box.classList.contains("open"); box.classList.toggle("open", open); b.setAttribute("aria-expanded", open ? "true" : "false"); b.textContent = open ? "Show less" : b.dataset.more; }));
    const segBind = (id, key) => { const el = document.getElementById(id); if (el) el.querySelectorAll("button").forEach((b) => b.onclick = () => { ui[key] = b.dataset.k; render(); }); };
    segBind("mktSeg", "market"); segBind("gvSeg", "gview");
    const gvs = document.getElementById("gvSeg"); if (gvs) gvs.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { try { localStorage.setItem(GVKEY, b.dataset.k); } catch (e) {} }));
    const tch = document.getElementById("tgChips"); if (tch) tch.querySelectorAll("button").forEach((b) => b.onclick = () => { ui.todayFilter = b.dataset.f; const y = window.scrollY; render(); window.scrollTo(0, y); });
    const tg = document.getElementById("tgSeg"); if (tg) tg.querySelectorAll("button").forEach((b) => b.onclick = () => { try { localStorage.setItem(GVKEY, b.dataset.k); } catch (e) {} const y = window.scrollY; render(); window.scrollTo(0, y); }); segBind("pbpSeg", "pbpMode"); segBind("lmSeg", "lmMarket");
    const pm = document.getElementById("pbpMore"); if (pm) pm.onclick = () => { ui.pbpLimit += 60; render(); }; segBind("stSeg", "standMode"); segBind("pmSeg", "pickMarket"); segBind("ppkSeg", "ppType"); segBind("rkSeg", "rankMode");
    document.querySelectorAll(".pb-ctrl .dates").forEach((d) => { const on = d.querySelector("button.on"); if (on && d.scrollWidth > d.clientWidth) d.scrollLeft = on.offsetLeft - d.offsetLeft - (d.clientWidth - on.offsetWidth) / 2; });
    document.querySelectorAll(".nextup [data-d]").forEach((b) => b.onclick = () => { ui.dayAll = null; ui.dates[route.L] = b.dataset.d; render(); window.scrollTo(0, 0); });
    document.querySelectorAll(".dates button").forEach((b) => b.onclick = () => { ui.dayAll = null; if (b.dataset.w) ui.week = +b.dataset.w; else ui.dates[route.L] = b.dataset.d; render(); });
    const sel = (id, key, numeric) => { const el = document.getElementById(id); if (el) el.onchange = () => { ui[key] = numeric ? +el.value : el.value; render(); }; };
    sel("pSort", "pickSort"); sel("pStars", "minStars", true); sel("ppGame", "propGame"); sel("ppType", "propType"); sel("ppStars", "propStars", true);
    const db = document.getElementById("dayAllBack"); if (db) db.onclick = () => { ui.dayAll = null; render(); window.scrollTo(0, 0); };
    const pbSet = (id, fn) => { const el = document.getElementById(id); if (el) el.onchange = () => { fn(el.value); ui.pbLimit = 24; const y = window.scrollY; render(); window.scrollTo(0, y); }; };
    pbSet("pbL", (v) => { if (!ui.pb) return; ui.pb.game = "all"; ui.pb.all = v === "all"; if (v !== "all" && v !== route.L) history.replaceState(null, "", "#/" + v + "/proppicks"); });
    pbSet("pbG", (v) => { ui.pb.game = v; }); pbSet("pbS", (v) => { ui.pb.stat = v; }); pbSet("pbO", (v) => { ui.pb.side = v; }); pbSet("pbR", (v) => { ui.pb.stars = +v; });
    const pbr = document.getElementById("pbRec"); if (pbr) pbr.onclick = () => { ui.pb.rec = !ui.pb.rec; ui.pbLimit = 24; const y = window.scrollY; render(); window.scrollTo(0, y); };
    const pbm = document.getElementById("pbMore"); if (pbm) pbm.onclick = () => { const y = window.scrollY; ui.pbLimit = (ui.pbLimit || 24) + 24; render(); window.scrollTo(0, y); };
    const sa = document.getElementById("stAll"); if (sa) sa.onclick = () => { ui.standAll = !ui.standAll; render(); };
    document.querySelectorAll(".morebtn").forEach((b) => b.onclick = () => { const y = window.scrollY; ui[b.dataset.lim] += 12; render(); window.scrollTo(0, y); });
    const tj = document.getElementById("teamJump"); if (tj) tj.onchange = () => { if (tj.value) go("#/" + route.L + "/team/" + tj.value); };
    document.querySelectorAll("[data-follow]").forEach((b) => b.onclick = () => { toggleFollow(b.dataset.follow); const y = window.scrollY; render(); window.scrollTo(0, y); });
    const fa = document.getElementById("followAdd"); if (fa) fa.onchange = () => { if (fa.value && !follows().includes(fa.value)) { setFollows(follows().concat(fa.value)); render(); } };
    document.querySelectorAll("[data-jump]").forEach((b) => b.onclick = () => { const el = document.getElementById(b.dataset.jump); if (el) { const y = el.getBoundingClientRect().top + window.scrollY - (document.querySelector(".top").offsetHeight + 12); window.scrollTo({ top: y, behavior: "smooth" }); } });
    segBind("trMktSeg", "trMkt");
    sel("trTeamSel", "trTeam");
    sel("trDimSel", "trDim");
    const trHeld = document.getElementById("trHeldChk");
    if (trHeld) trHeld.onchange = () => { ui.trHeld = !!trHeld.checked; ui.trLimit = 30; render(); };
    document.querySelectorAll("[data-pf-tier]").forEach((b) => b.onclick = () => {
      ui.pfTier = b.dataset.pfTier;
      ui.pfSport = b.dataset.pfSport || "all";
      ui.pfMarket = b.dataset.pfMarket || "all";
      ui.pfLimit = 25;
      render();
      // v17c: bring the "Games behind this record" list itself into view (below the sticky header).
      const gl = document.getElementById("pfGamesList");
      if (gl) {
        const top = document.querySelector("header.top");
        const off = (top ? top.getBoundingClientRect().height : 0) + 8;
        window.scrollTo({ top: Math.max(0, gl.getBoundingClientRect().top + window.scrollY - off), behavior: "smooth" });
      }
    });
    document.querySelectorAll("[data-pf-split]").forEach((b) => b.onclick = () => {
      const [tk, mode] = b.dataset.pfSplit.split(":");
      ui.pfSplit = ui.pfSplit || {};
      ui.pfSplit[tk] = mode;
      render();
    });
    const pfBind = (id, key) => { const el = document.getElementById(id); if (el) el.onchange = () => { ui[key] = el.value; ui.pfLimit = 25; render(); }; };
    pfBind("pfTierSel", "pfTier"); pfBind("pfSportSel", "pfSport"); pfBind("pfMktSel", "pfMarket");
    const pfMore = document.getElementById("pfShowMore");
    if (pfMore) pfMore.onclick = () => { const y = window.scrollY; ui.pfLimit = (ui.pfLimit || 25) + 25; render(); window.scrollTo(0, y); };
  }

  // v14: one Sources page lists every real source. Other pages no longer name sources.
  function viewSources() {
    const when = (iso) => { if (!iso) return ""; const d = new Date(iso); if (isNaN(d)) return ""; return lStamp(d); };
    const snapAt = D.state.fetchedAt;
    const pb = window.PUBLIC_BETS;
    const pbAt = pb && pb.leagues ? Object.values(pb.leagues).map((l) => l.sourceUpdatedAt).filter(Boolean).sort().pop() || pb.fetchedAt : null;
    const propsAt = window.PLAYER_PROPS && window.PLAYER_PROPS.fetchedAt;
    const nvAt = window.NFLVERSE_DATA && window.NFLVERSE_DATA.fetchedAt;
    const btAt = window.NFL_BACKTEST_GAMES && window.NFL_BACKTEST_GAMES.meta && window.NFL_BACKTEST_GAMES.meta.fetchedAt;
    const mlbAt = window.MLB_STATSAPI && window.MLB_STATSAPI.fetchedAt;
    const recAt = window.EDGELINE_LIVE_RECORD && window.EDGELINE_LIVE_RECORD.generatedAt;
    const rows = [
      ["ESPN", "https://www.espn.com", "Scores, schedules, standings, team records, injuries, game stats, play-by-play, weather forecasts, betting lines and player props in its free feed, plus past and current-season NBA and NHL game results and closing lines used for trends, closing lines on finished NBA, NHL and MLB games used for team against-the-spread and over/under records, plus player game logs, team rosters and box scores used for player pages, defense vs position and grading props.", "Saved with each app update. While the app is open it re-checks scores about every 60 seconds during live games.", snapAt],
      ["DraftKings Sportsbook", "https://sportsbook.draftkings.com", "The betting lines, prices and player prop lines, and the closing lines used to grade picks.", "Lines refresh with the scores. Prop lines are saved with each app update.", propsAt],
      ["DK Network (DraftKings betting splits)", "https://dknetwork.draftkings.com/draftkings-sportsbook-betting-splits/", "Public betting: the share of bets and the share of money on each side. These numbers come from a single sportsbook, DraftKings.", "Saved with each app update.", pbAt],
      ["Action Network", "https://www.actionnetwork.com/public-betting", "Backup for public betting only, used when the main splits are not available. It shows a consensus across several sportsbooks.", "Only when needed, saved with each app update.", null],
      ["nflverse", "https://github.com/nflverse/nfldata", "Free public NFL data: past scores, schedules, weather, and closing lines for NFL against-the-spread and over/under records, key numbers, and NFL trends, plus player snap counts, target share and what each defense allows by position.", "Updated now and then, saved with each app update.", nvAt || (window.EDGELINE_TRENDS && window.EDGELINE_TRENDS.generatedAt)],
      ["MLB Stats API", "https://statsapi.mlb.com", "MLB probable pitchers, lineups, team pitching and hitting stats, and past regular-season game results used for MLB trends.", "Updated now and then, saved with each app update.", mlbAt || (window.EDGELINE_TRENDS && window.EDGELINE_TRENDS.generatedAt)],
      ["Open-Meteo", "https://open-meteo.com", "Past weather at NFL stadiums (temperature and wind at game time), used for cold, hot and windy NFL trends when the recorded game weather is missing.", "Saved with each trends update.", window.EDGELINE_TRENDS && window.EDGELINE_TRENDS.generatedAt],
      ["EdgeLine tracker", "", "Our own saved picks and results behind the official track record. It grades picks from real final scores.", "Updated when picks are saved or graded.", recAt],
    ];
    return '<div class="pagehead"><div><h1>Sources</h1><p class="sub">Where EdgeLine\'s data comes from, so anyone can check it. All sources are free.</p></div></div>'
      + '<div class="srclist">' + rows.map(([n, url, use, freq, at]) => '<section class="srcrow"><h3>' + (url ? '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + esc(n) + ' ›</a>' : esc(n)) + '</h3><p>' + esc(use) + '</p><p class="srcmeta"><span>' + esc(freq) + '</span>' + (at ? '<span class="srcwhen">Data saved ' + esc(when(at)) + '</span>' : '') + '</p></section>').join("") + '</div>'
      + '<p class="note">Picks are made by EdgeLine\'s own model. No source makes picks for us.</p>'
      + '<p class="note"><a href="#/' + route.L + '/odds">‹ Back to games</a></p>';
  }

  // ======================= v23.4: TODAY HUB (homepage) =======================
  // Cross-sport front page built from the approved v4 mockup. Real data only; a section with nothing
  // real to show is left out. Picks come from the same analyze()/bestPick() the rest of the app uses.
  // v25.3.6: local calendar day of the viewer
  const ptKey = (iso) => { const d = new Date(iso); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const ptDay = (iso) => lDay(new Date(iso));
  const ptTime = (iso) => { const d = new Date(iso), z = zAbbr(d); return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + (z ? " " + z : ""); };
  const ptClock = (iso) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const nick = (t) => (t && (t.short || (t.name || "").split(" ").pop())) || "";
  const starsT = (n) => '<span class="conf-k">Confidence</span>' + "★".repeat(Math.max(0, n)) + '<span class="off">' + "★".repeat(Math.max(0, 5 - n)) + "</span>";
  const isRec = (p) => !!p && !p.totalsCapNote && p.stars >= 4 && !p.noEdge && p.prob != null && p.implied != null && gapNum(p) > 0;
  const trackerPick = (L, gid, p) => { const R = window.ProofUI ? window.ProofUI.getRecord() : null; if (!R || !R.picks) return null; return R.picks.find((r) => r.L === L && String(r.gid) === String(gid) && r.market === p.market && r.side === p.side) || null; };
  const isLockPick = (L, g, p) => { const r = trackerPick(L, g.id, p); return !!(r && r.isLock); };
  const gHref = (L, g, tab) => "#/" + L + "/game/" + g.id + "/" + (tab || "matchup");
  const teamLogoT = (t) => t && t.logo ? '<img src="' + esc(t.logo) + '" alt="" onerror="this.style.display=\'none\'">' : "";
  // Think Twice: flag when the spread and our projected margin differ by at least this many points.
  const TW_GAP = { NFL: 3, NBA: 3.5, NHL: 1, MLB: 1.5 };
  function slateDay() { // today's local date if any game is today, else the next date with games
    const todayK = ptKey(new Date().toISOString()); const keys = new Set();
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) if (!isPast(L, g)) keys.add(ptKey(g.date));
    if (keys.has(todayK)) return todayK;
    const nx = [...keys].filter((k) => k >= todayK).sort()[0];
    return nx || todayK;
  }
  function slateGames(dayK, includeLive) {
    const out = [];
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) {
      if (isPast(L, g)) continue;
      if (ptKey(g.date) !== dayK && !(includeLive && g.state === "in")) continue;
      const a = analyze(L, g); if (!a) continue;
      out.push({ L, g, a, best: g.state === "pre" ? bestPick(a) : null });
    }
    return out.sort((x, y) => (x.g.state === "in" ? 0 : 1) - (y.g.state === "in" ? 0 : 1) || x.g.date.localeCompare(y.g.date) || LEAGUES.indexOf(x.L) - LEAGUES.indexOf(y.L));
  }
  const valOf = (p) => p && p.prob != null && p.implied != null ? gapNum(p) : -99;
  function rankRec(rows) {
    const rec = [];
    for (const r of rows) { if (r.g.state !== "pre" || !r.a.picks) continue; for (const p of r.a.picks) if (isRec(p) && !p.pulled) rec.push(Object.assign({}, r, { p })); }
    // one entry per game: its best recommended pick
    const byGame = {};
    for (const r of rec) { const k = r.L + "|" + r.g.id; const o = byGame[k]; if (!o || r.p.stars > o.p.stars || (r.p.stars === o.p.stars && valOf(r.p) > valOf(o.p))) byGame[k] = r; }
    return Object.values(byGame).sort((x, y) => y.p.stars - x.p.stars || valOf(y.p) - valOf(x.p) || (y.p.score || 0) - (x.p.score || 0) || x.g.date.localeCompare(y.g.date));
  }
  function projSentence(L, g, p, a) {
    const pr = a.pr; if (!pr || pr.projAway == null || pr.projHome == null) return "";
    const u = UNITW(L);
    if (p.market === "total") {
      const t = rTot(pr), d = r1n(t - p.line);
      if (Math.abs(d) < 0.05) return "Our projected score is " + f1(t) + " " + u + ", right on the " + p.line + " line.";
      return "Our projected score is " + f1(t) + " " + u + ", about " + Math.abs(d) + (d > 0 ? " more" : " fewer") + " than the " + p.line + " line.";
    }
    const m = rMar(pr);
    const who = Math.abs(m) < 0.5 ? "We project a nearly even game" : "We project " + nick(m > 0 ? a.th : a.ta) + " to win by about " + Math.abs(m);
    if (p.market === "moneyline") return who + ".";
    const t = p.side === "home" ? a.th : a.ta;
    const lineTxt = p.line > 0 ? nick(t) + " get " + p.line + " points" : p.line < 0 ? nick(t) + " have to win by more than " + Math.abs(p.line) : "the line is a pick'em";
    return who + ", and " + lineTxt + ".";
  }
  function heroReason(L, g, p, a) {
    const full = (t) => (t && (t.name || t.short)) || "";
    const pr = a.pr || {};
    const pts = L === "NHL" ? "goals" : L === "MLB" ? "runs" : "points";
    const unit = UNITW(L);
    const near = L === "NHL" || L === "MLB" ? 0.5 : L === "NFL" ? 2 : 1.5;
    // home/road records: the picked team's split at this venue vs the opponent's split at theirs
    const pct = (r) => { const m = String(r || "").match(/^(\d+)-(\d+)(?:-(\d+))?/); if (!m) return null; const w = +m[1], n = w + +m[2] + (m[3] ? +m[3] : 0); return n >= 3 ? w / n : null; };
    const splitBacks = (side) => {
      const mine = side === "home" ? a.th.rec.home : a.ta.rec.road, theirs = side === "home" ? a.ta.rec.road : a.th.rec.home;
      const x = pct(mine), y = pct(theirs);
      return x != null && y != null && x - y >= 0.1;
    };
    const withSplit = (txt, backs, them) => txt + (backs ? ", and the home and road records back " + them : "") + ".";
    if (p.market === "total") {
      if (pr.projAway == null) return projSentence(L, g, p, a);
      const t = rTot(pr), d = t - p.line, n = Math.abs(Math.round(d));
      const ou = p.side === "over" ? "Over" : "Under";
      if (Math.abs(d) < 0.5) return "We project about " + f1(t) + " " + unit + ", right around the " + p.line + " line.";
      const dir = d > 0 ? "higher" : "lower";
      return "We project about " + f1(t) + " " + unit + " in this game, " + (n >= 1 ? "about " + n : "a little") + " " + dir + " than the " + p.line + " line, which points to the " + ou + ".";
    }
    const side = p.side, t = side === "home" ? a.th : a.ta, o = side === "home" ? a.ta : a.th;
    const name = "the " + full(t), opp = "the " + full(o);
    if (pr.projHome == null) return projSentence(L, g, p, a);
    const m = rMar(pr), mine = side === "home" ? m : -m; // our projected margin for the picked team
    const r = Math.abs(Math.round(mine));
    if (p.market === "moneyline") {
      let txt;
      if (mine >= near) txt = "We see " + name + " winning by about " + r;
      else if (mine > -near) txt = "We see this game as close to even, with " + name + " just about level with " + opp;
      else txt = "We see " + opp + " winning by about " + r + ", but the price on " + name + " still leaves value";
      return withSplit(txt, splitBacks(side), "them");
    }
    const line = p.line;
    let txt;
    if (line > 0) {
      if (mine > near) txt = "We see " + name + " winning by about " + r + ", and they also get " + line + " " + pts;
      else if (mine >= -near) txt = "We see this game as nearly even, but " + name + " get " + line + " " + pts;
      else if (-mine < line) txt = "We see " + opp + " winning by about " + r + ", but " + name + " get " + line + " " + pts;
      else txt = "We see " + opp + " winning by about " + r + ", close to the " + line + " " + pts + " " + name + " get";
    } else if (line < 0) {
      const need = Math.abs(line);
      if (mine - need >= 1) txt = "We see " + name + " winning by about " + r + ", more than the " + need + " " + pts + " they have to win by";
      else txt = "We see " + name + " winning by about " + r + ", and they have to win by more than " + need;
    } else {
      txt = mine > near ? "The line is a pick'em, and we see " + name + " winning by about " + r : "The line is a pick'em, and we see this game as nearly even";
    }
    return withSplit(txt, splitBacks(side), "them");
  }
  // Alive trends that support this pick's side.
  function supportTrends(L, g, a, p) {
    if (!window.TrendsUI) return [];
    let ms = []; try { ms = window.TrendsUI.matchGame(L, g, a) || []; } catch (e) { ms = []; }
    const opp = (s) => s === "home" ? "away" : "home";
    return ms.filter((t) => {
      const side = t.team === g.home.abbr ? "home" : t.team === g.away.abbr ? "away" : null; if (!side) return false;
      if (p.market === "total") return t.market === "OU" && t.dir === p.side;
      if (p.market === "spread") return t.market === "ATS" && ((side === p.side && t.dir === "cover") || (side === opp(p.side) && t.dir === "fail"));
      if (p.market === "moneyline") return t.market === "SU" && ((side === p.side && t.dir === "win") || (side === opp(p.side) && t.dir === "loss"));
      return false;
    });
  }
  const trendShort = (L, t) => {
    const mkt = t.market === "OU" ? (t.dir === "over" ? "Over" : "Under") : (t.market === "ATS" ? (L === "NHL" ? "puck line" : L === "MLB" ? "run line" : "against the spread") : "straight up");
    if (t.market === "OU") return t.team + " games went " + (t.dir === "over" ? t.w + "-" + t.l : t.l + "-" + t.w) + " to the " + mkt + " " + t.label + " (since " + t.since + ")";
    return t.team + " " + t.rec + " " + mkt + " " + t.label + " (since " + t.since + ")";
  };
  function thinkTwice(rows) {
    const out = [];
    for (const r of rows) {
      const { L, g, a } = r; // v24.0: started games of the day stay listed too
      const o = g.odds; if (!o || o.spreadHome == null || !a.pr || a.pr.projHome == null) continue;
      const lineH = -o.spreadHome, projH = rMar(a.pr), gap = lineH - projH;
      if (Math.abs(gap) < (TW_GAP[L] || 3)) continue;
      // skip games where we recommend the spread ourselves
      if ((a.picks || []).some((p) => p.market === "spread" && isRec(p))) continue;
      // the team the line rates too high: home if gap > 0
      // Talk about the underdog getting the points when there is one, otherwise the favorite laying them.
      const dogSide = o.spreadHome > 0 ? "home" : "away";
            const dogT = dogSide === "home" ? a.th : a.ta, othT = dogSide === "home" ? a.ta : a.th;
      const dogLine = dogSide === "home" ? o.spreadHome : -o.spreadHome;
      const dogProj = dogSide === "home" ? projH : -projH; // our projected margin for the underdog (negative = loses)
      const ab = (x) => Math.round(Math.abs(x));
      let head, line;
      const may = " When a line is this far off, the market may know something.";
      if (dogLine > 0) {
        head = "Line looks off: " + nick(dogT) + " +" + dogLine;
        const fav = nick(othT) + " are favored by " + dogLine;
        if (gap > 0) {
          // the favorite is favored by more than we project: the underdog's points look too generous
          line = dogProj < -0.5 ? fav + ", but we have them winning by about " + ab(dogProj) + "." + may
            : dogProj > 0.5 ? fav + ", but we have " + nick(dogT) + " winning by about " + ab(dogProj) + "." + may
            : fav + ", but we see a close to even game." + may;
        } else {
          // we project a bigger margin than the line: the favorite is not favored by enough
          line = dogProj < -0.5 ? fav + ", but we have them winning by about " + ab(dogProj) + "." + may
            : fav + ", but we see a close to even game." + may;
        }
      } else {
        const favSide = projH >= 0 ? "home" : "away";
        const favT = favSide === "home" ? a.th : a.ta;
        head = "Line looks off: pick'em";
        line = "The line is a pick'em, but we have " + nick(favT) + " winning by about " + ab(projH) + "." + may;
      }
      out.push({ L, g, a, gap: Math.abs(gap), head, line });
    }
    return out.sort((x, y) => y.gap - x.gap).slice(0, 3);
  }
  function buzzItems(rows) {
    const out = [];
    for (const r of rows) {
      const { L, g, a } = r; if (!a.depth || !a.depth.available) continue; // v24.0: started games of the day stay listed too
      const moved = (a.picks || []).filter((p) => p.playerDepth && p.playerDepth.ratingDelta && p.playerDepth.finalStars != null && p.playerDepth.baseStars != null && p.playerDepth.finalStars !== p.playerDepth.baseStars);
      if (!moved.length) continue;
      // the game's headline pick if the depth layer moved it, else the moved pick with the most stars
      const bp = bestPick(a);
      const p = moved.find((x) => bp && x.market === bp.market && x.side === bp.side) || moved.slice().sort((x, y) => Math.max(y.stars, y.playerDepth.baseStars) - Math.max(x.stars, x.playerDepth.baseStars))[0];
      const pd = p.playerDepth;
      // v23.4 fix: "after" = the final stars shown everywhere (depth + public betting); "before" = the same final stars without the depth change, public betting still applied
      const clampS = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
      const baseS = p.baseStars != null ? p.baseStars : (pd.baseStars != null ? pd.baseStars : p.stars);
      const pbApplied = p.publicBets && p.publicBets.appliedDelta ? p.publicBets.appliedDelta : 0;
      let beforeS = clampS(baseS + clampS(pbApplied, -2, 2), 1, 5); const afterS = p.stars;
      if (p.valueCapped && beforeS > 3) beforeS = 3; // v23.7: the price cap applies to the "before" stars too
      if (beforeS === afterS) continue;
      const up = afterS > beforeS;
      const ko = (sd) => ((a.depth[sd] && a.depth[sd].keyOut) || []);
      let pool = [];
      if (p.market === "total") pool = ko("away").concat(ko("home"));
      else {
        // spread/moneyline: the players missing from the team the depth moved against
        const favSide = a.depth.homeEdge > 0 ? "home" : "away", dogSide = favSide === "home" ? "away" : "home";
        pool = ko(dogSide).length ? ko(dogSide) : ko(favSide);
      }
      const withTeam = [];
      for (const sd of ["away", "home"]) for (const k of ko(sd)) if (pool.includes(k)) withTeam.push({ k, t: sd === "home" ? a.th : a.ta });
      const starsOut = withTeam.filter((x) => x.k.isStar);
      const chosen = starsOut.length ? starsOut : withTeam.slice(0, 2);
      if (!chosen.length) continue;
      const names = chosen.map((x) => x.k.name);
      const teamNames = [...new Set(chosen.map((x) => nick(x.t)))];
      const who = names.length === 1 ? names[0] : names.slice(0, 2).join(" and ") + (names.length > 2 ? " and others" : "");
      const teamTxt = " for " + (teamNames.length === 1 ? teamNames[0] : teamNames.join(" and "));
      const bet = p.market === "total" ? a.ta.abbr + " @ " + a.th.abbr + " " + (p.side === "over" ? "Over " : "Under ") + p.line
        : p.market === "moneyline" ? nick(p.side === "home" ? a.th : a.ta) + " moneyline" + (p.side === "home" ? " against " + nick(a.ta) : " at " + nick(a.th))
        : a.ta.abbr + " @ " + a.th.abbr + " " + pickLabel(L, g, p, a);
      out.push({ L, g, a, p, up, from: beforeS, to: afterS, who, plural: names.length > 1, teamTxt, bet, rec: isRec(p) || beforeS >= 4 });
    }
    return out.sort((x, y) => (y.rec - x.rec) || Math.max(y.from, y.to) - Math.max(x.from, x.to) || x.g.date.localeCompare(y.g.date)).slice(0, 5);
  }
  // v23.9: live clock text. "47.9 - 4th" -> "47.9 sec · 4th", "3:12 - OT" -> "3:12 · OT".
  function liveClockText(t) {
    let s = String(t || "").trim();
    const m = s.match(/^(\d+(?:\.\d+)?)\s*-\s*(.+)$/);
    if (m) return (m[1].includes(".") ? m[1] + " sec" : m[1]) + " · " + m[2].trim();
    return s.replace(/\s+-\s+/g, " · ");
  }
  // v23.9: featured picks stay on the homepage after their games start.
  function savedPickObj(r) {
    return { market: r.market, side: r.side, line: r.line, odds: r.odds, stars: r.stars, prob: r.prob, implied: r.implied, noEdge: !!r.noEdge, playerDepth: r.playerDepth, publicBets: r.publicBets, rating: r.rating };
  }
  function dayFeatured(dayK, rows) {
    const out = rankRec(rows).slice();
    const seen = new Set(out.map((r) => r.L + "|" + r.g.id));
    const R = window.EDGELINE_LIVE_RECORD;
    const saved = R && Array.isArray(R.picks) ? R.picks : [];
    for (const L of LEAGUES) {
      const lg = D.getLeague(L); if (!lg) continue;
      for (const g of lg.games || []) {
        if (g.state === "pre" || ptKey(g.date) !== dayK) continue;
        const k = L + "|" + g.id; if (seen.has(k)) continue;
        const recs = saved.filter((r) => r.L === L && String(r.gid) === String(g.id) && r.recommended && r.result !== "V");
        if (!recs.length) continue;
        recs.sort((x, y) => (y.stars - x.stars) || (((y.prob - y.implied) || 0) - ((x.prob - x.implied) || 0)));
        const a = analyze(L, g); if (!a) continue;
        seen.add(k);
        out.push({ L, g, a, p: savedPickObj(recs[0]), saved: recs[0] });
      }
    }
    // v24.0: recommended picks that were pulled before the game stay on the homepage, marked Pulled.
    const pulledList = R && Array.isArray(R.pulledPicks) ? R.pulledPicks : [];
    const byGame = {};
    for (const r of pulledList) {
      if (!r.recommendedBeforePull || ptKey(r.date) !== dayK) continue;
      const k = r.L + "|" + r.gid;
      if (!byGame[k] || r.stars > byGame[k].stars) byGame[k] = r;
    }
    for (const r of Object.values(byGame)) {
      const k = r.L + "|" + r.gid;
      if (out.some((x) => x.L + "|" + x.g.id === k && !x.pulled)) continue;
      const lg = D.getLeague(r.L); const g = lg && (lg.games || []).find((x) => String(x.id) === String(r.gid));
      if (!g) continue;
      const a = analyze(r.L, g); if (!a) continue;
      const p = Object.assign(savedPickObj(r), { pulled: { reason: r.pulledReason || "", line: r.pulledLine, at: r.pulledAt, recommended: true, inj: !!r.pulledByInjury || /ruled out|injury/i.test(r.pulledReason || "") } });
      out.push({ L: r.L, g, a, p, saved: r, pulled: true });
    }
    return out.sort((x, y) => y.p.stars - x.p.stars || valOf(y.p) - valOf(x.p) || (y.p.score || 0) - (x.p.score || 0) || x.g.date.localeCompare(y.g.date));
  }
  function gradeFromScore(p, g) {
    const hs = Number(g.home.score), as = Number(g.away.score);
    if (!isFinite(hs) || !isFinite(as) || g.home.score == null || g.away.score == null) return "";
    let d;
    if (p.market === "moneyline") { if (hs === as) return "P"; const w = hs > as ? "home" : "away"; return w === p.side ? "W" : "L"; }
    if (p.market === "spread") { d = (p.side === "home" ? hs - as : as - hs) + Number(p.line); }
    else { d = p.side === "over" ? hs + as - Number(p.line) : Number(p.line) - (hs + as); }
    return d > 0 ? "W" : d < 0 ? "L" : "P";
  }
  function featuredStatus(h) {
    const { g, p } = h, hs = g.home.score, as = g.away.score;
    const score = hs != null && as != null && hs !== "" && as !== "" ? g.away.abbr + " " + as + " – " + g.home.abbr + " " + hs : "";
    if (g.state === "in") {
      let now = "";
      const r = gradeFromScore(p, g);
      if (r) {
        if (p.market === "spread") now = r === "W" ? "Covering now" : r === "L" ? "Not covering now" : "Push now";
        else if (p.market === "total" && p.side === "under" && r === "L") now = "Losing now";
        else if (p.market === "total" && p.side === "over" && r !== "W") now = r === "P" ? "Push now" : "Not there yet";
        else now = r === "W" ? "Winning now" : r === "L" ? "Losing now" : "Tied now";
      }
      return { kind: "live", tag: "LIVE", text: [score, /^live$/i.test(String(g.statusText || "").trim()) ? "" : liveClockText(g.statusText), now].filter(Boolean).join(" · ") };
    }
    if (g.state === "post") {
      const r = (h.saved && h.saved.result) || gradeFromScore(p, g);
      const word = r === "W" ? "Won" : r === "L" ? "Lost" : r === "P" ? "Push" : "Final";
      return { kind: "final", tag: word, text: score };
    }
    return null;
  }
  const featStatusHtml = (st, cls) => st ? '<div class="' + cls + " " + st.kind + '"><span class="fstag ' + st.kind + (st.kind === "final" ? " " + st.tag.toLowerCase() : "") + '">' + (st.kind === "live" ? '<i class="livedot"></i>' : "") + esc(st.tag) + "</span>" + (st.text ? "<span>" + esc(st.text) + "</span>" : "") + "</div>" : "";
  function todayStrip(rows, dayK) {
    const live = rows.filter((r) => r.g.state === "in"), up = rows.filter((r) => r.g.state !== "in");
    const all = live.concat(up); if (!all.length) return "";
    const lgs = [...new Set(all.map((r) => r.L))];
    const card = ({ L, g }) => {
      const lv = g.state === "in";
      const tm = (s) => '<div class="r">' + teamLogoT(g[s]) + "<b>" + esc(g[s].abbr) + "</b>" + (lv && g[s].score != null ? "<em>" + esc(String(g[s].score)) + "</em>" : "") + "</div>";
      return '<a class="sc" href="#' + gid(L, g) + '" data-gjump="' + gid(L, g) + '" title="Jump to this game below"><div class="d' + (lv ? " f" : "") + '">' + (lv ? '<i class="livedot"></i>LIVE · ' : "") + L + " · " + ptTime(g.date) + "</div>" + tm("away") + tm("home") + "</a>";
    };
    return '<div class="stripwrap"><div class="sl"><span>' + (live.length ? "Live & upcoming" : "Upcoming") + " · " + ptDay(dayK + "T12:00:00") + "</span><b>" + all.length + " game" + (all.length === 1 ? "" : "s") + (lgs.length === 1 ? " · " + lgs[0] : "") + " · times " + zAbbr() + "</b></div><div class=\"striprow\"><button type=\"button\" class=\"snav snav-l\" aria-label=\"Previous games\" hidden>‹</button><div class=\"strip\">" + all.map(card).join("") + "</div><button type=\"button\" class=\"snav snav-r\" aria-label=\"Next games\" hidden>›</button></div></div>";
  }
  // v25.2.8: homepage Upcoming strip shows only whole cards. Cards share one equal width sized so a whole
  // number of them fills the row; arrows page by that number. Arrows hide when every card fits.
  function stripFit() {
    const wrap = document.querySelector(".today .stripwrap"); if (!wrap) return;
    const row = wrap.querySelector(".striprow"), strip = wrap.querySelector(".strip"); if (!row || !strip) return;
    const cards = [...strip.children].filter((c) => c.classList.contains("sc")); if (!cards.length) return;
    const bl = row.querySelector(".snav-l"), br = row.querySelector(".snav-r");
    cards.forEach((c) => { c.style.flex = ""; c.style.width = ""; });
    bl.hidden = true; br.hidden = true;
    const gap = parseFloat(getComputedStyle(strip).columnGap) || 0;
    let nat = 0; cards.forEach((c) => { nat = Math.max(nat, c.getBoundingClientRect().width); });
    const full = strip.clientWidth;
    const fit = (w) => Math.max(1, Math.floor((w + gap + 0.5) / (nat + gap)));
    let arrows = fit(full) < cards.length;
    if (arrows) { br.hidden = false; }
    // v25.2.9: the left arrow only takes space while it is visible (page > 0).
    // Page size is based on the narrower layout (both arrows) so every page shows whole cards.
    bl.hidden = false;
    const both = arrows ? strip.clientWidth : full;
    bl.hidden = true;
    let n = arrows ? Math.min(fit(both), cards.length - 1) : cards.length;
    n = Math.max(1, Math.min(n, cards.length));
    const pages = Math.ceil(cards.length / n);
    let page = Math.min(+(wrap.dataset.page || 0), pages - 1); if (!arrows) page = 0;
    const show = () => {
      wrap.dataset.page = page;
      if (arrows) { bl.hidden = page === 0; br.hidden = false; }
      const avail = strip.clientWidth;
      const cw = Math.floor(((avail - gap * (n - 1)) / n) * 100) / 100;
      cards.forEach((c) => { c.style.flex = "0 0 " + cw + "px"; c.style.width = cw + "px"; });
      const start = Math.min(page * n, Math.max(0, cards.length - n));
      strip.scrollLeft = start > 0 ? cards[start].offsetLeft - cards[0].offsetLeft : 0;
      if (arrows) br.style.visibility = page < pages - 1 ? "" : "hidden";
    };
    bl.onclick = () => { if (page > 0) { page--; show(); } };
    br.onclick = () => { if (page < pages - 1) { page++; show(); } };
    show();
  }
  // v25.2.8: tapping an Upcoming strip card scrolls to that game in the Games section and highlights it.
  function findTodayGame(key) {
    const byId = document.getElementById(key); if (byId) return byId;
    const rows = [...document.querySelectorAll('.today .sigp [data-tg="' + key + '"]')];
    if (!rows.length) return null;
    rows[0].id = key; return rows[0];
  }
  function jumpToTodayGame(key) {
    let el = findTodayGame(key);
    if (!el && (ui.todayFilter || "all") !== "all") { ui.todayFilter = "all"; render(); el = findTodayGame(key); }
    if (!el) el = document.querySelector(".today .tbelow .gcards, .today .tbelow .glist, .today .tbelow .sigp, .today .tbelow");
    if (!el) return;
    const top = document.querySelector("header.top");
    const off = (top ? top.getBoundingClientRect().height : 0) + 12;
    const y = el.getBoundingClientRect().top + window.scrollY - off;
    window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    el.classList.remove("jump-hi"); void el.offsetWidth; el.classList.add("jump-hi");
    clearTimeout(el.__jumpT); el.__jumpT = setTimeout(() => el.classList.remove("jump-hi"), 1500);
  }
  document.addEventListener("click", (e) => {
    const c = e.target.closest && e.target.closest(".today .strip .sc[data-gjump]");
    if (!c) return;
    e.preventDefault();
    jumpToTodayGame(c.dataset.gjump);
  });
  function todayRecord() {
    const R = window.ProofUI ? window.ProofUI.getRecord() : null; if (!R) return "";
    const o = R.recommended.overall || {};
    const per = LEAGUES.map((L) => { const x = R.recommended.byLeague && R.recommended.byLeague[L]; if (!x || !x.graded) return ""; return "<span><b>" + L + "</b> " + x.w + "-" + x.l + (x.p ? "-" + x.p : "") + "</span>"; }).filter(Boolean).join("");
    const dCls = (o.units || 0) < 0 ? " neg" : "";
    return '<a class="trec" href="#/proof" aria-label="Track record, open the Proof page"><div class="tr1"><span class="k">Track record</span><span class="v">' + (o.w || 0) + "-" + (o.l || 0) + "-" + (o.p || 0) + '</span><span class="wl" title="Wins-Losses-Pushes">W-L-P</span>' + (o.graded ? '<span class="d' + dCls + '">' + window.ProofUI.dollars(o.units) + "</span>" : "") + '<span class="go">See all ›</span></div>'
      + (per ? '<div class="tr2">' + per + "<span>Recommended picks · all sports</span></div>" : "") + "</a>";
  }
  function todayHero(h) {
    if (!h) return '<div class="hero hero-empty"><div class="hk"><div class="k">Pick of the day</div></div><p class="fempty">No recommended pick for this day. Check back when the next picks are in.</p></div>';
    const { L, g, a, p } = h, lock = isLockPick(L, g, p), fst = featuredStatus(h);
    const tm = (s) => { const t = s === "home" ? a.th : a.ta; return "<div>" + teamLogoT(t) + esc(nick(t)) + " <small>" + esc(gRec(g, s, t)) + "</small></div>"; };
    const lab = pickLabel(L, g, p, a);
    const pr = a.pr;
    const lineTxt = p.market === "total" ? (p.side === "over" ? "o" : "u") + p.line : p.market === "moneyline" ? (p.side === "home" ? a.th : a.ta).abbr + " ML" : pickLabel(L, g, p, a);
    const heroLab = p.market === "total" ? lab : nick(p.side === "home" ? a.th : a.ta) + (p.market === "spread" ? " " + ln(p.line) : " ML");
    return '<a class="hero" href="' + gHref(L, g, "prediction") + '">'
      + teamLogoT(p.market !== "total" && p.side === "away" ? a.ta : a.th).replace("<img ", '<img class="bg1" ') + teamLogoT(a.ta).replace("<img ", '<img class="bg2" ')
      + '<div class="hk"><div class="k">Pick of the day' + (lock ? ' <span class="locktag">Lock</span>' : "") + '</div><div class="dt">' + L + " · " + ptDay(g.date) + " · " + ptTime(g.date) + "</div></div>"
      + '<div class="hrow"><div class="ht">' + tm("away") + tm("home") + "</div>"
      + '<div class="hb"><div class="b">' + esc(heroLab) + (p.odds != null ? " <small>(" + odds(p.odds) + ")</small>" : "") + '</div><div class="stars">' + starsT(p.stars) + '<span class="rt">' + RATING(p) + "</span>" + (oddsShown(p) ? " " + verdictChip(p) : "") + "</div></div></div>"
      + featStatusHtml(fst, "fstat")
      + pulledNote(p)
      + '<div class="why">' + esc(heroReason(L, g, p, a)) + "</div>"
      + (pr && pr.projAway != null ? '<div class="proj"><div><small>Our projected score</small><b>' + esc(a.ta.abbr) + " " + f1(pr.projAway) + " · " + esc(a.th.abbr) + " " + f1(pr.projHome) + '</b></div><div><small>Line</small><b>' + esc(lineTxt) + "</b></div></div>" : "")
      + "</a>";
  }
  // v24.5: homepage Top picks / Top prop picks look at every upcoming game that hasn't started, any day.
  const notStarted = (g) => g.state === "pre" && new Date(g.date).getTime() > Date.now() && !/CANCEL|POSTPONE/i.test(g.statusText || "");
  const topDayLabel = (iso) => ptKey(iso) === ptKey(new Date().toISOString()) ? "Today" : ptDay(iso);
  function upcomingRec() {
    const rows = [];
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) {
      if (!notStarted(g)) continue;
      const a = analyze(L, g); if (!a) continue;
      rows.push({ L, g, a, best: bestPick(a) });
    }
    return rankRec(rows);
  }
  function todayTops(list, anyFeatured) {
    if (!list.length) return ""; // v24.5: hidden only when no upcoming recommended pick exists
    return '<div class="sec"><h2>' + "Top picks" + '</h2><span>Recommended · 4★+</span></div><div class="tops">' + list.map((h) => { const { L, g, a, p } = h;
      const tr = supportTrends(L, g, a, p)[0];
      const fst = featuredStatus(h);
      return '<a class="tp" href="' + gHref(L, g, "prediction") + '"><div class="lg">' + teamLogoT(a.ta) + teamLogoT(a.th) + '</div><div class="m"><div class="g">' + esc(a.ta.abbr) + " @ " + esc(a.th.abbr) + " · " + L + '<span class="tpd">' + topDayLabel(g.date) + " · " + ptTime(g.date).replace(/ /g, "\u00a0") + "</span>" + (isLockPick(L, g, p) ? ' · <b class="locktag">Lock</b>' : "") + '</div><div class="p">' + esc(pickLabel(L, g, p, a)) + (p.odds != null ? " <small>(" + odds(p.odds) + ")</small>" : "") + '</div><div class="w">' + esc(projSentence(L, g, p, a)) + "</div>"
        + (tr ? '<div class="ttr"><span class="tk">Trend</span>' + esc(trendShort(L, tr)) + "</div>" : "") + featStatusHtml(fst, "fstat tp-stat") + (p.pulled ? '<div class="fstat">' + pulledTag(p) + "</div>" : "") + '</div><div class="s"><div class="st cst">' + (Number(p.stars) || 0) + '★</div><small>' + esc(RATING(p)) + "</small>" + (oddsShown(p) ? verdictChip(p) : "") + "</div></a>";;
    }).join("") + "</div>";
  }

  // v24.0: pick changes for the homepage boxes. Saved picks whose line has moved since we saved it,
  // and picks the pre-game re-check pulled. Real saved data and the current line only.
  function dayRowsAll(dayK) {
    const out = [];
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) {
      if (ptKey(g.date) !== dayK) continue;
      if (/CANCEL|POSTPONE/i.test(g.statusText || "")) continue;
      const a = analyze(L, g); if (!a) continue;
      out.push({ L, g, a, best: g.state === "pre" ? bestPick(a) : null });
    }
    return out;
  }
  function curLineFor(r, g) {
    const o = g.odds; if (!o) return null;
    if (r.market === "spread") { if (o.spreadHome == null) return null; return r.side === "home" ? o.spreadHome : -o.spreadHome; }
    if (r.market === "total") return o.total == null ? null : o.total;
    const v = r.side === "home" ? o.mlHome : o.mlAway; return v == null ? null : v;
  }
  const sgn = (x) => (x > 0 ? "+" : "") + x;
  const impOf = (x) => (x == null ? null : x < 0 ? -x / (-x + 100) : 100 / (x + 100));
  function moveWords(r, from, to, x) {
    const gm = x ? x.a.ta.abbr + " @ " + x.a.th.abbr + " " : "";
    if (r.market === "moneyline") return "Price moved: " + gm + (r.label || "") + " " + sgn(from) + " → " + sgn(to);
    return "Line moved: " + gm + (r.label || "").replace(/\s*[+\-]?\d+(\.\d+)?$/, "") + " " + (r.market === "total" ? from : sgn(from)) + " → " + (r.market === "total" ? to : sgn(to));
  }
  function pickChanges(dayK) {
    const R = window.EDGELINE_LIVE_RECORD || {};
    const saved = Array.isArray(R.picks) ? R.picks : [];
    const pulled = Array.isArray(R.pulledPicks) ? R.pulledPicks : [];
    const games = {};
    for (const x of dayRowsAll(dayK)) games[x.L + "|" + x.g.id] = x;
    const think = [], buzz = [];
    for (const r of pulled) {
      const x = games[r.L + "|" + r.gid]; if (!x) continue;
      const to = r.pulledLine != null ? r.pulledLine : curLineFor(r, x.g);
      const head = (to != null && r.line != null && r.market !== "moneyline") || (to != null && r.odds != null && r.market === "moneyline")
        ? moveWords(r, r.market === "moneyline" ? r.odds : r.line, to, x) + ", pick pulled"
        : (r.label || "Our pick") + ": pick pulled";
      const item = { L: x.L, g: x.g, a: x.a, gap: 99, head, line: (r.pulledReason || "") + (r.recommendedBeforePull ? " No longer recommended and not counted in the record." : " Not counted in the record.") };
      (r.recommendedBeforePull ? think : buzz).push(item);
    }
    for (const r of saved) {
      if (r.pulled || r.result === "V") continue;
      const x = games[r.L + "|" + r.gid]; if (!x) continue;
      const to = curLineFor(r, x.g); if (to == null) continue;
      const from = r.market === "moneyline" ? r.odds : r.line;
      if (from == null || from === to) continue;
      let against = 0;
      if (r.market === "spread") against = from - to;
      else if (r.market === "total") against = r.side === "over" ? to - from : from - to;
      else against = (impOf(to) - impOf(from)) * 100 / 3; // price in points of win chance, about 3 per point of spread
      const dir = against > 0 ? "moved against our pick" : "moved in our favor";
      const started = x.g.state !== "pre";
      const tail = r.result ? ". Result: " + (r.result === "W" ? "Win" : r.result === "L" ? "Loss" : "Push") + "." : started ? ". Game started, pick stays as saved." : ". Pick stays as saved.";
      const item = { L: x.L, g: x.g, a: x.a, gap: 50 + Math.abs(against), head: moveWords(r, from, to, x), line: (r.recommended ? "Recommended pick. " : "Our saved pick. ") + "It " + dir + tail, href: "prediction" };
      (r.recommended && against >= 2 ? think : buzz).push(item);
    }
    think.sort((p, q) => q.gap - p.gap); buzz.sort((p, q) => q.gap - p.gap);
    return { think, buzz };
  }
  function todayThink(tw) {
    if (!tw.length) return "";
    const game = (t) => esc(t.a.ta.abbr) + " @ " + esc(t.a.th.abbr) + " · " + t.L + " · " + ptDay(t.g.date) + " · " + ptTime(t.g.date);
    const desk = '<div class="trap tt-desk">' + tw.map((t) => '<div class="tr"><div class="ic">?</div><div class="tb"><a class="g" href="' + gHref(t.L, t.g, t.href || "matchup") + '">' + game(t) + '</a><div class="th">' + esc(t.lead) + (t.pulled ? ' <span class="twpull">Pulled</span>' : "") + '</div><p class="twm">' + (t.pulled && t.labels.length ? "Pulled before the game: " + esc(t.labels.join(", ")) + ". Not counted in the record. " : "") + esc(t.model) + "</p>"
      + (t.why && t.why.length ? '<details class="twmore"><summary>See why</summary><ul>' + t.why.map((w) => "<li>" + esc(w) + "</li>").join("") + "</ul></details>" : "") + "</div></div>").join("") + "</div>";
    // v25.3.4: phones get a compact swipe row (approved mockup). Desktop keeps the stacked cards.
    const mob = '<div class="m-track" tabindex="0" aria-label="Think Twice">' + tw.map((t) => '<div class="m-card"><div class="m-top"><span class="m-q">?</span><a href="' + gHref(t.L, t.g, t.href || "matchup") + '">' + game(t) + '</a></div>'
      + '<div class="m-head">' + esc(t.lead) + (t.pulled ? ' <span class="twpull">Pulled</span>' : "") + '</div>'
      + '<div class="m-bottom">' + (t.model ? '<span class="m-model">' + esc(String(t.model).replace(/^Our model has /, "Our model: ").replace(/\.$/, "")) + "</span>" : "")
      + (t.why && t.why.length ? '<details><summary>See why</summary></details>' : "") + "</div>"
      + (t.why && t.why.length ? '<ul class="m-why">' + t.why.map((w) => "<li>" + esc(w) + "</li>").join("") + "</ul>" : "") + "</div>").join("") + "</div>"
      + (tw.length > 1 ? '<div class="m-dots" aria-hidden="true">' + tw.map((_, i) => '<i' + (i ? "" : ' class="on"') + "></i>").join("") + "</div>" : "");
    return '<div class="sec tt"><h2>Think Twice</h2><span>Big line moves worth a second look</span></div>' + desk + mob;
  }
  // v25.3.4: a Buzz injury already shown in Think Twice for the same player and game is left out (all widths).
  function buzzDedup(bz, tw) {
    return bz.filter((b) => {
      if (b.kind === "story" || !b.player) return true;
      return !tw.some((t) => t.L === b.L && String(t.g.id) === String(b.g.id) && [t.lead].concat(t.why || [], t.labels || []).some((x) => String(x || "").includes(b.player)));
    });
  }
  function todayBuzz(bz) {
    if (!bz.length) return "";
    const row = (b, i) => '<a class="bz' + (i >= 4 ? " m-extra" : "") + '" href="' + gHref(b.L, b.g, b.href || "matchup") + '"><span class="bzk ' + b.kind + '">' + (b.kind === "story" ? "Storyline" : "Injury") + '</span><p><b>' + esc(b.head) + '</b><span class="bzl">' + esc(b.line) + '</span></p><span class="lk" aria-hidden="true">›</span></a>';
    return '<div class="sec"><h2>The Buzz</h2><span>Injury news and storylines</span></div><div class="buzz">' + bz.map(row).join("")
      + (bz.length > 4 ? '<button type="button" class="m-more">See more (' + (bz.length - 4) + ")</button>" : "") + "</div>";
  }
  function todayMobileMount() {
    document.querySelectorAll("#app .m-track").forEach((track) => {
      const dots = track.nextElementSibling && track.nextElementSibling.classList.contains("m-dots") ? [...track.nextElementSibling.children] : [];
      track.addEventListener("scroll", () => { const c = track.firstElementChild; if (!c) return; const i = Math.round(track.scrollLeft / (c.getBoundingClientRect().width + 10)); dots.forEach((d, j) => d.classList.toggle("on", i === j)); }, { passive: true });
      track.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => d.closest(".m-card").classList.toggle("open", d.open)));
    });
    document.querySelectorAll("#app .buzz .m-more").forEach((btn) => btn.addEventListener("click", () => { btn.closest(".buzz").classList.add("m-all"); btn.remove(); }));
  }
  const GVKEY = "edgeline.gamesView.v1";
  function gamesView() {
    try { const s = localStorage.getItem(GVKEY); if (s === "cards" || s === "list" || s === "signals") return s; } catch (e) {}
    return window.matchMedia && window.matchMedia("(max-width:600px)").matches ? "list" : "cards";
  }
  // v25.2.6: Games > List is a 4-column table: Time | Game | Score / Line | Our pick.
  function listClockText(t) {
    const s = String(t || "").trim().replace(/[‒–—]/g, "-");
    if (!s || /^live$/i.test(s)) return "Live";
    let m = s.match(/^([0-9]{1,2}:[0-9]{2}|[0-9]+(?:\.[0-9]+)?)\s*-\s*(.+)$/);
    if (m) return m[2].trim() + " " + m[1];
    m = s.match(/^end of\s+(?:the\s+)?([0-9]+)(?:st|nd|rd|th)?/i);
    if (m) { const n = +m[1]; const suf = n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"; return "End " + n + suf; }
    if (/^half/i.test(s)) return "Half";
    return s.replace(/\s+-\s+/g, " ");
  }
  function listSavedPicks(L, gid) {
    const R = window.EDGELINE_LIVE_RECORD || {};
    const out = [];
    for (const r of R.picks || []) if (r.L === L && String(r.gid) === String(gid) && r.result !== "V" && !r.pulled) out.push(r);
    for (const r of R.pulledPicks || []) if (r.L === L && String(r.gid) === String(gid)) out.push(Object.assign({}, r, { pulled: { reason: r.pulledReason || "" } }));
    return out;
  }
  const listRank = (x, y) => (x.pulled ? 1 : 0) - (y.pulled ? 1 : 0) || (x.noEdge ? 1 : 0) - (y.noEdge ? 1 : 0) || (y.stars - x.stars) || ((y.score || 0) - (x.score || 0));
  function listPickFor(L, g, a, best) {
    if ((g.srcState || g.state) === "pre" && best) return best;
    const saved = listSavedPicks(L, g.id);
    if (saved.length) return saved.slice().sort(listRank)[0];
    if (best) return best;
    if (a && a.picks && a.picks.length) return a.picks.slice().sort(listRank)[0];
    return null;
  }
  function listPickText(L, g, a, p) {
    if (p.label && g.state !== "pre") return p.label;
    if (p.market === "total") return (p.side === "over" ? "Over " : "Under ") + p.line;
    const t = p.side === "home" ? a.th : a.ta;
    const ab = (t && t.abbr) || (p.side === "home" ? g.home.abbr : g.away.abbr);
    return ab + (p.market === "spread" ? " " + ln(p.line) : " ML");
  }
  // Live: is our side currently covering? "" when it can't be told or the pick is level with the line.
  function listCover(p, g) {
    const as = Number(g.away.score), hs = Number(g.home.score);
    if (g.away.score == null || g.home.score == null || !isFinite(as) || !isFinite(hs)) return "";
    if (p.market === "total") {
      const line = Number(p.line); if (!isFinite(line)) return "";
      const tot = as + hs; if (tot === line) return "";
      return (p.side === "over" ? tot > line : tot < line) ? "cov" : "not";
    }
    if (p.market === "moneyline") {
      if (as === hs) return "";
      const homeWon = hs > as;
      return (p.side === "home" ? homeWon : !homeWon) ? "cov" : "not";
    }
    if (p.market === "spread") {
      const line = Number(p.line); if (!isFinite(line)) return "";
      const margin = p.side === "home" ? hs - as : as - hs;
      const adj = margin + line; if (Math.abs(adj) < 1e-9) return "";
      return adj > 0 ? "cov" : "not";
    }
    return "";
  }
  function listFinal(p, g) {
    if (p.result === "W") return "hit";
    if (p.result === "L") return "miss";
    if (p.result === "P") return "push";
    const as = Number(g.away.score), hs = Number(g.home.score);
    if (!isFinite(as) || !isFinite(hs)) return "";
    const c = listCover(p, g);
    if (c === "cov") return "hit";
    if (c === "not") return "miss";
    return "push";
  }
  function listPickHtml(L, g, a, p, kind) {
    if (!p) return "";
    const txt = esc(listPickText(L, g, a, p));
    if (p.pulled) return '<span class="glt-p1 pulled">' + txt + '</span><span class="pulltag glt-pull">' + esc(pulledWord(p)) + "</span>";
    const st = Number(p.stars) || 0;
    const star = '<span class="glt-st">' + st + "★</span>";
    if (st <= 2) return '<span class="glt-p1 pass">' + txt + " " + star + '</span><span class="glt-pass">Pass</span>';
    const cls = st >= 4 ? "rec" : "mid";
    let h = '<span class="glt-p1 ' + cls + '">' + txt + " " + star + "</span>";
    if (kind === "live") {
      const c = listCover(p, g);
      if (c === "cov") h += '<span class="glt-p2 cov">Covering</span>';
      else if (c === "not") h += '<span class="glt-p2 not">Not covering</span>';
    } else if (kind === "final") {
      const f = listFinal(p, g);
      if (f === "hit") h += '<span class="glt-res hit">Hit</span>';
      else if (f === "miss") h += '<span class="glt-res miss">Miss</span>';
      else if (f === "push") h += '<span class="glt-res push">Push</span>';
    }
    return h;
  }
  function listLineParts(g, a) {
    const o = g.odds || {};
    const parts = [];
    if (o.spreadHome != null && isFinite(Number(o.spreadHome))) {
      const sh = Number(o.spreadHome);
      if (sh === 0) parts.push("PK");
      else if (sh < 0) parts.push(a.th.abbr + " " + ln(sh));
      else parts.push(a.ta.abbr + " " + ln(-sh));
    }
    if (o.total != null && isFinite(Number(o.total))) parts.push("O/U " + o.total);
    return parts;
  }
  function listGameCell(a) {
    const tm = (t) => '<span class="glt-tm">' + teamLogoT(t) + "<span>" + esc(t.abbr) + "</span></span>";
    return '<span class="glt-g">' + tm(a.ta) + '<span class="glt-at">@</span>' + tm(a.th) + "</span>";
  }
  function listScoreCell(g) {
    const as = g.away.score, hs = g.home.score;
    if (as == null || hs == null) return '<span class="glt-s"></span>';
    return '<span class="glt-s"><b>' + esc(String(as)) + '</b><span class="glt-dash">–</span><b>' + esc(String(hs)) + "</b></span>";
  }
  function listRow(L, g, a, p, kind) {
    let time;
    if (kind === "live") {
      const ck = listClockText(g.srcStatusText && /^live$/i.test(String(g.statusText || "")) ? g.srcStatusText : g.statusText);
      const bits = ck.split(" ");
      const inner = bits.length === 2 ? '<span class="glt-ck"><span>' + esc(bits[0]) + "</span> <span>" + esc(bits[1]) + "</span></span>" : '<span class="glt-ck">' + esc(ck) + "</span>";
      time = '<span class="glt-t live"><i class="livedot"></i>' + inner + "</span>";
    } else if (kind === "final") time = '<span class="glt-t">Final</span>';
    else time = '<span class="glt-t">' + esc(ptClock(g.date)) + "</span>";
    let mid;
    if (kind === "pre") {
      const parts = listLineParts(g, a);
      mid = '<span class="glt-s"><span class="glt-ln">' + parts.map((x) => "<span>" + esc(x) + "</span>").join('<span class="glt-dot"> · </span>') + "</span></span>";
    } else mid = listScoreCell(g);
    return '<a class="glt-r" id="' + gid(L, g) + '" href="' + gHref(L, g, "matchup") + '">' + time + listGameCell(a) + mid + '<span class="glt-p">' + listPickHtml(L, g, a, p, kind) + "</span></a>";
  }
  function listFinalRows(dayK, filt) {
    const hasScore = (v) => v != null && v !== "" && isFinite(Number(v));
    const out = [];
    if (filt === "live") return out;
    for (const L of LEAGUES) {
      if (filt !== "all" && filt !== L) continue;
      const lg = D.getLeague(L); if (!lg) continue;
      for (const g of lg.games || []) {
        if (/CANCEL|POSTPONE/i.test(g.statusText || "")) continue;
        if (ptKey(g.date) !== dayK) continue;
        if (!((g.srcState || g.state) === "post" && hasScore(g.home.score) && hasScore(g.away.score))) continue;
        const a = analyze(L, g); if (!a) continue;
        out.push({ L, g, a });
      }
    }
    return out.sort((x, y) => x.g.date.localeCompare(y.g.date) || LEAGUES.indexOf(x.L) - LEAGUES.indexOf(y.L));
  }
  function todayList(rows, dayK, filt) {
    const srcOf = (g) => g.srcState || g.state;
    const live = rows.filter((r) => srcOf(r.g) === "in");
    const up = rows.filter((r) => srcOf(r.g) !== "in" && srcOf(r.g) !== "post" && r.g.state !== "post");
    const fin = listFinalRows(dayK, filt || "all");
    let h = '<div class="glist"><div class="glt-h"><span>Time</span><span>Game</span><span class="glt-hc">Score / Line</span><span class="glt-hp">Our pick</span></div>';
    if (live.length) h += '<div class="glt-grp">Live</div>' + live.map(({ L, g, a, best }) => listRow(L, g, a, listPickFor(L, g, a, best), "live")).join("");
    if (up.length) h += '<div class="glt-grp">Upcoming</div>' + up.map(({ L, g, a, best }) => listRow(L, g, a, listPickFor(L, g, a, best), "pre")).join("");
    if (fin.length) h += '<div class="glt-grp">Final</div>' + fin.map(({ L, g, a }) => listRow(L, g, a, listPickFor(L, g, a, null), "final")).join("");
    if (!live.length && !up.length && !fin.length) h += '<div class="glt-empty">No games in this filter.</div>';
    return h + "</div>";
  }
  function todayCards(rows) {
    return '<div class="gcards">' + rows.map(({ L, g, a, best }) => {
      const live = g.state === "in", hi = isRec(best);
      const tnum = (sd) => g[sd].score != null && g[sd].score !== "" && isFinite(Number(g[sd].score)) ? Number(g[sd].score) : null;
      const tlead = (sd) => { const x = tnum("away"), y = tnum("home"); if (x == null || y == null || x === y) return ""; return (sd === "away" ? x > y : y > x) ? " lead" : " trail"; };
      const tm = (s) => { const t = s === "home" ? a.th : a.ta; return '<div class="gg"' + tcStyle(L, t) + '><div class="t">' + teamLogoT(t) + "<b>" + esc(t.name) + "</b><small>" + esc(gRec(g, s, t)) + "</small></div>" + (live && g[s].score != null ? '<div class="sc live-sc' + tlead(s) + '">' + esc(String(g[s].score)) + "</div>" : "") + "</div>"; };
      const pk = live ? '<div class="gp"><span class="lbl">Live</span><b class="sc-clock">' + esc(liveClockText(g.statusText) || "In progress") + "</b></div>" : best ? '<div class="gp' + (hi ? "" : " lo") + '"><span class="lbl">Our pick</span><b>' + esc(pickLabel(L, g, best, a)) + "</b> " + (best.odds != null ? '<span class="muted">(' + odds(best.odds) + ")</span> " : "") + '<span class="st cst' + ((Number(best.stars) || 0) <= 2 ? " lo" : "") + '">' + (Number(best.stars) || 0) + '★</span>' + ((Number(best.stars) || 0) <= 2 && !best.pulled ? '<span class="glt-pass">Pass</span>' : '<span class="rt">' + RATING(best) + "</span>") + pulledTag(best) + "</div>" : ""; // v25.2.8 compact stars
      return '<a class="gc' + (live ? " live" : "") + '" id="' + gid(L, g) + '" href="' + gHref(L, g, "matchup") + '"><div class="gc-top"><span class="gd">' + ptDay(g.date) + '</span><span class="gt">' + (live ? '<i class="livedot"></i>LIVE' : ptTime(g.date)) + '</span><span class="glg">' + L + '</span><span class="mb">Matchup ›</span></div>' + tm("away") + tm("home") + pk + '<div class="pad"></div></a>';
    }).join("") + "</div>";
  }
  function signalsList(rows) {
    const items = [];
    for (const r of rows) {
      if (r.g.state !== "pre" || !r.a || !Array.isArray(r.a.picks)) continue;
      let all = []; try { all = window.TrendsUI ? window.TrendsUI.matchGame(r.L, r.g, r.a) || [] : []; } catch (e) { all = []; }
      all = all.filter((t) => t && t.n >= 10 && t.pct > 60);
      const seen = new Set();
      for (const t of all) {
        // the pick this trend backs, so the trend, the pick and the stars tell one story
        const backed = r.a.picks.filter((p) => !p.pulled && p.stars >= 3 && supportTrends(r.L, r.g, r.a, p).includes(t));
        if (!backed.length) continue;
        backed.sort((x, y) => y.stars - x.stars || valOf(y) - valOf(x));
        const reason = trendReason(r.L, t); if (seen.has(reason)) continue; seen.add(reason);
        items.push({ r, t, p: backed[0], reason });
      }
    }
    if (!items.length) return trendsToKnow(rows);
    items.sort((x, y) => y.p.stars - x.p.stars || (y.t.pct - x.t.pct) || x.r.g.date.localeCompare(y.r.g.date));
    return '<div class="sigp sigrows">' + items.map(({ r, p, reason }) => {
      const { L, g, a } = r, hi = isRec(p);
      return '<a class="sgr" data-tg="' + gid(L, g) + '" href="' + gHref(L, g, "matchup") + '"><span class="sgr-l"><b>' + esc(a.ta.abbr) + " @ " + esc(a.th.abbr) + "</b><small>" + ptDay(g.date) + "</small><small>" + ptTime(g.date) + '</small></span>'
        + '<span class="sgr-m"><span class="tk">Trend</span><span class="sgr-why">' + esc(reason) + "</span></span>"
        + '<span class="sgr-r' + (hi ? "" : " lo") + '"><b>' + esc(pickLabel(L, g, p, a)) + '</b><span class="st cst' + ((Number(p.stars) || 0) <= 2 ? " lo" : "") + '">' + (Number(p.stars) || 0) + '★</span>' + ((Number(p.stars) || 0) <= 2 && !p.pulled ? '<span class="glt-pass">Pass</span>' : "") + "</span></a>";
    }).join("") + "</div>";
  }
  // v25.2.3: when no trend backs a 3+ star pick, list real team trends as facts only (no stars, no pick).
  function trendsToKnow(rows) {
    const out = [], seen = new Set();
    for (const r of rows) {
      if (r.g.state !== "pre") continue;
      let all = []; try { all = window.TrendsUI ? window.TrendsUI.matchGame(r.L, r.g, r.a) || [] : []; } catch (e) { all = []; }
      for (const t of all) {
        if (!t || !(t.n >= 10) || !(t.pct > 60)) continue;
        const txt = trendShort(r.L, t); const k = r.L + "|" + txt; if (seen.has(k)) continue; seen.add(k);
        out.push({ r, t, txt });
      }
    }
    if (!out.length) return "";
    out.sort((x, y) => (y.t.pct - x.t.pct) || (y.t.n - x.t.n) || x.r.g.date.localeCompare(y.r.g.date));
    return '<div class="sigp sigknow"><div class="sk-h">Trends to know</div>' + out.slice(0, 8).map(({ r, txt }) => '<a class="sk-r" data-tg="' + gid(r.L, r.g) + '" href="' + gHref(r.L, r.g, 'matchup') + '"><span class="sk-g">' + esc(r.a.ta.abbr) + ' @ ' + esc(r.a.th.abbr) + '<small>' + r.L + ' · ' + ptDay(r.g.date) + '</small></span><span class="sk-t">' + esc(txt) + '</span></a>').join('') + '</div>';
  }
  function trendReason(L, t) {
    const lab = String(t.label || "").replace(/^in /, "in ");
    if (t.market === "OU") return t.team + " games went " + (t.dir === "over" ? t.w + "-" + t.l : t.l + "-" + t.w) + " to the " + (t.dir === "over" ? "Over" : "Under") + " " + lab;
    const mkt = t.market === "ATS" ? "ATS" : "straight up";
    return t.team + " " + t.rec + " " + mkt + " " + lab;
  }
  function todayFinals() {
    const hasScore = (v) => v != null && v !== "" && isFinite(Number(v));
    const all = [];
    for (const L of LEAGUES) {
      const lg = D.getLeague(L); if (!lg) continue;
      const R0 = window.ProofUI ? window.ProofUI.getRecord() : null;
      const graded = {};
      for (const r of ((R0 && R0.picks) || [])) if (r.L === L && r.result && r.result !== "V" && r.homeScore != null && r.awayScore != null) graded[String(r.gid)] = r;
      const seen = new Set();
      for (const g of (lg.games || [])) {
        if (/CANCEL|POSTPONE/i.test(g.statusText || "")) continue;
        if (srcState(g) === "post" && hasScore(g.home.score) && hasScore(g.away.score)) { all.push({ L, g }); seen.add(String(g.id)); }
        else if (graded[String(g.id)] && !seen.has(String(g.id))) { const r = graded[String(g.id)]; const o = Object.assign({}, g, { home: Object.assign({}, g.home), away: Object.assign({}, g.away) }); o.home.score = r.homeScore; o.away.score = r.awayScore; all.push({ L, g: o }); }
      }
    }
    if (!all.length) return "";
    const lastK = all.map((x) => ptKey(x.g.date)).sort().pop();
    const list = all.filter((x) => ptKey(x.g.date) === lastK).sort((x, y) => y.g.date.localeCompare(x.g.date));
    const card = ({ L, g }) => {
      const picks = finalPicksFor(L, g.id); const r = picks[0];
      const hs = Number(g.home.score), as = Number(g.away.score);
      const lg = D.getLeague(L);
      const row = (s) => { const t = (lg.teams && lg.teams[g[s].id]) || g[s]; const won = s === "home" ? hs > as : as > hs; return '<div class="r' + (won ? " w" : "") + '">' + teamLogoT(t) + "<b>" + esc(g[s].abbr) + "</b><em>" + esc(String(g[s].score)) + "</em></div>"; };
      const resWord = r ? (r.result === "W" ? "Win" : r.result === "L" ? "Loss" : r.result === "P" ? "Push" : "Waiting") : "";
      return '<a class="fn" href="' + gHref(L, g, "plays") + '"><div class="d">' + L + " · Final</div>" + row("away") + row("home") + (r ? '<div class="pk">Our pick ' + esc(window.ProofUI.plainPick(r)) + ' <b class="' + esc(r.result) + '">' + resWord + "</b></div>" : "") + "</a>";
    };
    return '<div class="sec"><h2>Final</h2><span>' + ptDay(list[0].g.date) + '</span></div><div class="fins" id="todayFins">' + list.map(card).join("") + '</div>' + (list.length > 1 ? '<div class="fins-more" id="finsMore" hidden><button type="button" data-open="0">Show all finals (' + list.length + ')</button></div>' : "");
  }
  // v24.4: compact Today strip of recommended prop picks only (4+ stars and Odds: Good price). Hidden when there are none.
  function todayTopProps(dayK) {
    const list = [];
    for (const L of LEAGUES) {
      let pp = []; try { pp = buildPropPicks(L); } catch (e) { pp = []; }
      for (const r of pp) {
        if (r.g.state !== "pre" || r.p.pulled || r.p.stars < 4 || r.p.priceSrc !== "real" || VERDICT(r.p) !== "Good value") continue;
        if (!notStarted(r.g)) continue; // v24.5: any upcoming game, not only the slate day
        list.push(Object.assign({ L }, r));
      }
    }
    if (!list.length) return "";
    list.sort((x, y) => y.p.stars - x.p.stars || x.g.date.localeCompare(y.g.date) || y.p.score - x.p.score);
    const top = list.slice(0, 4);
    return '<div class="sec tprops-h"><h2>Top prop picks</h2><span>Recommended · 4★+ · Good price</span></div><div class="tprops">' + top.map((r) => '<a class="tpp" href="' + playerHref(r.L, r.log.name, r.x.pid, r.x.key) + '"><span class="tpp-p">' + esc(r.log.name) + '</span> <span class="tpp-l">' + (r.p.side === "over" ? "Over " : "Under ") + r.p.line + " " + esc(UNIT[r.x.key] || "") + ' <small>(' + odds(r.p.odds) + ')</small></span><span class="tpp-m">' + esc(r.tm.abbr) + " · " + r.L + " · " + topDayLabel(r.g.date) + " · " + esc(r.x.label) + '</span><span class="tpp-s">' + '<span class="cst">' + (Number(r.p.stars) || 0) + '★</span> ' + verdictChip(r.p) + "</span></a>").join("") + '</div><div class="tprops-more"><a href="#/' + top[0].L + '/proppicks">See all prop picks ›</a></div>';
  }
  function slateHas(dayK, L, g) { try { return slateGames(dayK, true).some((x) => x.L === L && x.g.id === g.id); } catch (e) { return false; } }


  // ===== v25.2.2: sidebar rebuild (Think Twice, The Buzz) and tidy Signals rows =====
  const SB_RECENT_MS = 72 * 3600e3;
  const recTxt = (s) => { const m = String(s || "").match(/^(\d+)-(\d+)(?:-(\d+))?/); return m ? m[1] + "-" + m[2] + (m[3] != null ? "-" + m[3] : "") : ""; };
  const recN = (s) => { const m = String(s || "").match(/^(\d+)-(\d+)(?:-(\d+))?/); return m ? +m[1] + +m[2] + (m[3] != null ? +m[3] : 0) : 0; };
  const isRecent = (d) => { const t = d ? Date.parse(d) : NaN; return isFinite(t) && Date.now() - t <= SB_RECENT_MS && t - Date.now() < 3600e3; };
  const statusWord = (s) => { s = String(s || "").trim(); return /^day-to-day$/i.test(s) ? "day-to-day" : /^injured reserve$/i.test(s) ? "on injured reserve" : s.toLowerCase(); };
  const majorTV = (g) => /(^|[,\s\/])(ABC|NBC|CBS|FOX|ESPN|ABC\/ESPN|ESPN\/ABC|TNT|Prime Video|Peacock)([,\s\/]|$)/.test(String(g.broadcast || ""));
  // Key players on the injury report: team leaders, a starting QB, NHL goalies. Built from our player-depth read of the injury list.
  function keyInjuries(L, g, a) {
    const out = []; if (!a || !a.depth || !a.depth.available) return out;
    for (const sd of ["away", "home"]) {
      const d = a.depth[sd]; if (!d) continue;
      const t = sd === "home" ? a.th : a.ta;
      for (const k of [].concat(d.keyOut || [], d.questionable || [])) {
        if (!k || !k.name) continue;
        if (!(k.isStar || /starting QB/.test(k.roleNote || "") || (L === "NHL" && k.pos === "G"))) continue;
        out.push({ name: k.name, status: k.status, detail: k.detail, date: k.date, sd, t, recent: isRecent(k.date), out: /out|doubtful|injured reserve/i.test(String(k.status)) });
      }
    }
    return out.sort((x, y) => (y.recent - x.recent) || (y.out - x.out) || String(y.date || "").localeCompare(String(x.date || "")));
  }
  const injFact = (k) => k.name + " is " + statusWord(k.status) + " for " + nick(k.t) + (k.detail && !/^undisclosed$/i.test(k.detail) ? " (" + String(k.detail).toLowerCase() + ")" : "");
  function venueFact(L, g, a, sd) {
    const t = sd === "home" ? a.th : a.ta; const rec = t.rec || {};
    const r = sd === "home" ? rec.home : rec.road;
    if (!recTxt(r) || recN(r) < 3) return "";
    const when = ptDay(g.date);
    return nick(t) + " are " + recTxt(r) + (sd === "home" ? " at home and play at home " : " on the road and play on the road ") + when;
  }
  function modelSentence(L, a) {
    const pr = a && a.pr; if (!pr || pr.projAway == null || pr.projHome == null) return "";
    return "Our model has " + nick(a.ta) + " " + f1(pr.projAway) + ", " + nick(a.th) + " " + f1(pr.projHome) + ".";
  }
  function spreadMoveTxt(a, o) {
    const op = o.open; if (!op || op.spreadHome == null || o.spreadHome == null || op.spreadHome === o.spreadHome) return "";
    const side = (v) => v === 0 ? "pick'em" : v < 0 ? nick(a.th) + " -" + Math.abs(v) : nick(a.ta) + " -" + Math.abs(v);
    return "The spread opened " + side(op.spreadHome) + " and is now " + side(o.spreadHome) + ".";
  }
  function totalMoveTxt(o) {
    const op = o.open; if (!op || op.total == null || o.total == null || op.total === o.total) return "";
    return "The total opened at " + op.total + " and is now " + o.total + ".";
  }
  // Think Twice: only big line moves (2+ points) on games with major attention or with recent key injury news.
  // v25.2.2: every not-yet-started game, any day, so a big move on tomorrow's slate is not hidden once today's games start.
  function upcomingRows() {
    const out = [];
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) {
      if (g.state !== "pre" || !notStarted(g)) continue;
      const a = analyze(L, g); if (!a) continue;
      out.push({ L, g, a });
    }
    return out;
  }
  function thinkTwiceMoves(rows) {
    const out = [];
    for (const r of rows) {
      const { L, g, a } = r; if (g.state !== "pre" || !notStarted(g)) continue;
      const o = g.odds; if (!o || !o.open) continue;
      const spMove = o.spreadHome != null && o.open.spreadHome != null ? Math.abs(o.spreadHome - o.open.spreadHome) : 0;
      const totMove = o.total != null && o.open.total != null ? Math.abs(o.total - o.open.total) : 0;
      const big = Math.max(spMove >= 2 ? spMove : 0, totMove >= 2 ? totMove : 0);
      if (!big) continue;
      const keys = keyInjuries(L, g, a);
      const news = keys.filter((k) => k.recent);
      const major = majorTV(g);
      if (!major && !news.length) continue;
      // lead with a real fact: recent key injury news first, else a venue record
      let lead = "";
      if (news.length) lead = injFact(news[0]);
      if (!lead) {
        // the team the line moved away from, if its venue record is a real fact
        let sd = null;
        if (spMove >= 2) sd = (o.spreadHome - o.open.spreadHome) > 0 ? "home" : "away"; // home spread got bigger = moved away from home
        lead = sd ? venueFact(L, g, a, sd) : "";
        if (!lead) lead = venueFact(L, g, a, "home") || venueFact(L, g, a, "away");
      }
      const model = modelSentence(L, a);
      if (!lead || !model) continue;
      const why = [];
      if (spMove >= 2) why.push(spreadMoveTxt(a, o));
      if (totMove >= 2) why.push(totalMoveTxt(o));
      for (const k of news.filter((k) => injFact(k) !== lead).slice(0, 2)) why.push(injFact(k) + ".");
      for (const sd of ["away", "home"]) { const v = venueFact(L, g, a, sd); if (v && v !== lead) why.push(v + "."); }
      for (const sd of ["away", "home"]) { const t = sd === "home" ? a.th : a.ta; if (t.rec && recTxt(t.rec.total) && recN(t.rec.total) >= 3) why.push(nick(t) + " are " + recTxt(t.rec.total) + " this season."); }
      if (major && g.broadcast) why.push("On " + String(g.broadcast).split(",")[0].trim() + ".");
      out.push({ L, g, a, gap: big + (news.length ? 10 : 0), lead, model, why: why.filter(Boolean), href: "matchup" });
    }
    return out.sort((x, y) => y.gap - x.gap || x.g.date.localeCompare(y.g.date));
  }
  // Recommended picks pulled before the game by a key injury, or by a line move of 2+ points. Shown, never graded.
  function thinkTwicePulled(dayK) {
    const R = window.EDGELINE_LIVE_RECORD || {};
    const pulled = Array.isArray(R.pulledPicks) ? R.pulledPicks : [];
    const games = {}; for (const x of dayRowsAll(dayK)) games[x.L + "|" + x.g.id] = x;
    const out = [], seen = new Set();
    for (const r of pulled) {
      if (!r.recommendedBeforePull) continue;
      const x = games[r.L + "|" + r.gid]; if (!x || x.g.state === "post") continue;
      const inj = !!r.pulledByInjury || /ruled out|injury/i.test(r.pulledReason || "");
      const mv = r.line != null && r.pulledLine != null && r.market !== "moneyline" ? Math.abs(r.pulledLine - r.line) : 0;
      if (!inj && mv < 2) continue;
      const gk = r.L + "|" + r.gid; if (seen.has(gk)) { const o = out.find((q) => q.key === gk); if (o && !o.labels.includes(r.label)) o.labels.push(r.label); continue; }
      seen.add(gk);
      const reason = String(r.pulledReason || "").replace(/^Pulled\s*·\s*/, "");
      const lead = inj ? reason.charAt(0).toUpperCase() + reason.slice(1) : "Line moved from " + r.line + " to " + r.pulledLine;
      const why = [];
      for (const sd of ["away", "home"]) { const v = venueFact(r.L, x.g, x.a, sd); if (v) why.push(v + "."); }
      for (const k of keyInjuries(r.L, x.g, x.a).filter((k) => !lead.includes(k.name)).slice(0, 2)) why.push(injFact(k) + ".");
      out.push({ key: gk, L: x.L, g: x.g, a: x.a, gap: 100, pulled: true, labels: [r.label].filter(Boolean), lead: lead.replace(/\.?$/, ""), model: modelSentence(r.L, x.a), why, href: "prediction" });
    }
    return out;
  }
  // The Buzz: key injury news, status-worthy injury updates and notable storylines. No line moves.
  function newsBuzz(dayK) {
    const out = [];
    const rows = [];
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) {
      if (g.state !== "pre" || !notStarted(g)) continue;
      const dk = ptKey(g.date); if (dk < dayK) continue;
      if (new Date(g.date).getTime() - Date.now() > 4 * 864e5) continue;
      const a = analyze(L, g); if (!a) continue;
      rows.push({ L, g, a });
    }
    const teamSeen = new Set();
    for (const r of rows) {
      const keys = keyInjuries(r.L, r.g, r.a).filter((k) => k.recent);
      for (const k of keys) {
        const tk = r.L + "|" + k.t.abbr + "|" + k.name; if (teamSeen.has(tk)) continue;
        teamSeen.add(tk);
        const others = keys.filter((q) => q !== k && q.t.abbr === k.t.abbr).map((q) => q.name + " is " + statusWord(q.status));
        out.push({ player: k.name, L: r.L, g: r.g, a: r.a, href: "injuries", kind: k.out ? "out" : "q", rank: k.out ? 3 : 2, at: k.date || "", head: injFact(k), line: (others.length ? "Also for " + nick(k.t) + ": " + others.join(", ") + ". " : "") + r.a.ta.abbr + " @ " + r.a.th.abbr + " · " + r.L + " · " + ptDay(r.g.date) + " · " + ptTime(r.g.date) });
        for (const q of keys) if (q.t.abbr === k.t.abbr) teamSeen.add(r.L + "|" + q.t.abbr + "|" + q.name);
      }
    }
    // notable storylines: an unbeaten or winless home/road record (6+ games), or a season record at .850+ / .150- (10+ games)
    for (const r of rows) {
      for (const sd of ["away", "home"]) {
        const t = sd === "home" ? r.a.th : r.a.ta; const rec = t.rec || {};
        const vr = sd === "home" ? rec.home : rec.road; const m = String(vr || "").match(/^(\d+)-(\d+)(?:-(\d+))?/);
        let head = "";
        if (m && recN(vr) >= 6 && (+m[2] === 0 && +m[1] > 0 && !(+m[3] > 0))) head = nick(t) + " are " + recTxt(vr) + (sd === "home" ? " at home" : " on the road") + " and play " + (sd === "home" ? "at home " : "on the road ") + ptDay(r.g.date);
        else if (m && recN(vr) >= 6 && +m[1] === 0 && +m[2] > 0) head = nick(t) + " are " + recTxt(vr) + (sd === "home" ? " at home" : " on the road") + " and play " + (sd === "home" ? "at home " : "on the road ") + ptDay(r.g.date);
        if (!head && rec.total && recN(rec.total) >= 10) {
          const mm = String(rec.total).match(/^(\d+)-(\d+)(?:-(\d+))?/); const n = recN(rec.total); const pct = (+mm[1] + 0.5 * (mm[3] ? +mm[3] : 0)) / n;
          if (pct >= 0.85 || pct <= 0.15) head = nick(t) + " are " + recTxt(rec.total) + " this season";
        }
        if (!head) continue;
        const tk = "S|" + r.L + "|" + t.abbr; if (teamSeen.has(tk)) continue; teamSeen.add(tk);
        out.push({ L: r.L, g: r.g, a: r.a, href: "matchup", kind: "story", rank: 1, at: r.g.date, head, line: r.a.ta.abbr + " @ " + r.a.th.abbr + " · " + r.L + " · " + ptDay(r.g.date) + " · " + ptTime(r.g.date) });
      }
    }
    return out.sort((x, y) => y.rank - x.rank || String(y.at).localeCompare(String(x.at))).slice(0, 6);
  }

  // v25.2.5: Today layout. Cards keep one width and flow around the sidebar, then spread across the full width below it.
  // Finals show one row until "Show all finals" is tapped.
  function todayLayout() {
    const cols = document.querySelector(".today .cols"); if (!cols) return;
    const wide = window.matchMedia && window.matchMedia("(min-width:901px)").matches;
    const below = cols.querySelector(".tbelow"), side = cols.querySelector(".side"), main = cols.querySelector(".main");
    cols.classList.remove("wrapside"); cols.style.minHeight = "";
    if (side) { side.style.position = ""; side.style.top = ""; side.style.right = ""; side.style.width = ""; }
    if (main) main.style.width = "";
    if (below) below.querySelectorAll(".sec, .gtools, .gl, .glist, .sigp, .fins, .fins-more").forEach((e) => { e.style.width = ""; });
    const gc = below && below.querySelector(".gcards");
    const cards = gc ? [...gc.querySelectorAll(".gc")] : [];
    if (gc) { gc.classList.remove("flow"); gc.style.gridTemplateColumns = ""; gc.style.width = ""; }
    cards.forEach((c) => { c.style.gridColumn = ""; c.style.gridRow = ""; });
    if (wide && side) {
      const sideW = side.getBoundingClientRect().width || 384;
      const gapX = 24;
      cols.classList.add("wrapside");
      side.style.position = "absolute"; side.style.top = "0"; side.style.right = "0"; side.style.width = sideW + "px";
      const colsW = cols.getBoundingClientRect().width;
      const leftW = colsW - sideW - gapX;
      if (main) main.style.width = leftW + "px";
      const sideBot = side.getBoundingClientRect().bottom;
      if (below) below.querySelectorAll(".sec, .gtools, .gl, .glist, .sigp, .fins, .fins-more").forEach((e) => {
        e.style.width = leftW + "px"; // v25.2.8: the whole Games block stays in the main column
      });
      if (gc && cards.length) {
        // v25.2.8: Games stay inside the main column (never under the sidebar). Equal-width cards, fewer columns when tight.
        const gap = parseFloat(getComputedStyle(gc).columnGap) || 8;
        const minCw = 256; // v25.2.9: wide enough for the card header (date, time, league, Matchup)
        const per = Math.max(1, Math.min(3, Math.floor((leftW + gap) / (minCw + gap))));
        gc.classList.add("flow");
        gc.style.width = leftW + "px";
        gc.style.gridTemplateColumns = "repeat(" + per + ", minmax(0, 1fr))";
      }
      const bottom = Math.max(side.getBoundingClientRect().bottom, below ? below.getBoundingClientRect().bottom : 0, main ? main.getBoundingClientRect().bottom : 0);
      cols.style.minHeight = Math.ceil(bottom - cols.getBoundingClientRect().top) + "px";
    }
    const fins = document.getElementById("todayFins"), more = document.getElementById("finsMore");
    if (fins && more) {
      const items = [...fins.children];
      items.forEach((f) => { f.hidden = false; });
      const top0 = items.length ? items[0].offsetTop : 0;
      const firstRow = items.filter((f) => Math.abs(f.offsetTop - top0) < 2).length;
      const btn = more.querySelector("button");
      if (firstRow >= items.length) { more.hidden = true; }
      else {
        more.hidden = false;
        const open = ui.finalsOpen === true;
        if (!open) items.forEach((f, i) => { f.hidden = i >= firstRow; });
        btn.textContent = open ? "Show less" : "Show all finals (" + items.length + ")";
        btn.onclick = () => { ui.finalsOpen = !open; const y = window.scrollY; render(); window.scrollTo(0, y); };
      }
    }
  }
  if (!window.__todayResize) { window.__todayResize = true; let rt = null; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (document.querySelector(".today .cols")) { try { todayLayout(); } catch (e) {} } try { ppFitRows(); } catch (e) {} try { stripFit(); } catch (e) {} }, 120); }); }

  function viewToday() {
    const dayK = slateDay();
    const rows = slateGames(dayK, true);
    const rec = dayFeatured(dayK, rows);
    const hero = rec[0] || null;
    // v24.5: Top picks = best upcoming recommended picks (any day), highest stars first, then soonest start; same max of 3.
    const heroKey = hero && hero.g.state === "pre" && !hero.pulled ? hero.L + "|" + hero.g.id : "";
    const tops = upcomingRec().filter((h) => h.L + "|" + h.g.id !== heroKey).sort((x, y) => y.p.stars - x.p.stars || x.g.date.localeCompare(y.g.date)).slice(0, 3);
    // v25.2.2: Think Twice = recommended picks pulled for a key injury or a 2+ point move, plus big line moves (2+) on major-attention games or with recent key injury news.
    const tw = thinkTwicePulled(dayK).concat(thinkTwiceMoves(upcomingRows())).slice(0, 5);
    // v25.2.2: The Buzz = key injury news and notable storylines, no line moves.
    const bz = buzzDedup(newsBuzz(dayK), tw); // v25.3.4
    const view = gamesView();
    const lgs = [...new Set(rows.map((r) => r.L))];
    // v25.2.5: filter chips. All by default; Live only while games are live; a league chip only if it has games today.
    const liveN = rows.filter((r) => r.g.state === "in").length;
    const lgChips = LEAGUES.filter((L) => rows.some((r) => r.L === L));
    let filt = ui.todayFilter || "all";
    if (filt === "live" && !liveN) filt = "all";
    if (filt !== "all" && filt !== "live" && !lgChips.includes(filt)) filt = "all";
    const shown = filt === "all" ? rows : filt === "live" ? rows.filter((r) => r.g.state === "in") : rows.filter((r) => r.L === filt);
    const chip = (k, lab) => '<button type="button" data-f="' + k + '" class="' + (filt === k ? "on" : "") + '" aria-pressed="' + (filt === k) + '">' + lab + "</button>";
    const chips = rows.length > 0 && (liveN || lgChips.length > 1) ? '<div class="gchips" id="tgChips" role="group" aria-label="Filter games">' + chip("all", "All") + (liveN ? chip("live", '<i class="livedot"></i>Live <b>' + liveN + "</b>") : "") + lgChips.map((L) => chip(L, L)).join("") + "</div>" : "";
    let h = '<div class="today"><div class="wrap">';
    h += todayStrip(rows, dayK);
    h += todayRecord();
    h += '<div class="cols"><div class="main">';
    h += todayHero(hero);
    h += todayTops(tops, !!hero);
    h += todayTopProps(dayK);
    h += '</div><div class="side">';
    h += todayThink(tw);
    h += todayBuzz(bz);
    h += "</div>";
    h += '<div class="tbelow">'; // v25.2.4: Games and Final games sit in the main column, beside the sidebar
    if (rows.length) {
      h += '<div class="sec"><h2>Games</h2><span>' + (lgs.length === 1 ? lgs[0] + " · " : "") + ptDay(dayK + "T12:00:00") + " · " + rows.length + " game" + (rows.length === 1 ? "" : "s") + "</span></div>";
      h += '<div class="gtools">' + chips + '<div class="seg" id="tgSeg" role="group" aria-label="Games layout">' + [["cards", "Cards"], ["list", "List"], ["signals", "Signals"]].map(([k, n]) => '<button type="button" data-k="' + k + '" class="' + (view === k ? "on" : "") + '">' + n + "</button>").join("") + "</div></div>";
      h += view === "list" ? todayList(shown, dayK, filt) : view === "signals" ? signalsList(shown) : todayCards(shown);
    }
    if (!(rows.length && view === "list")) h += todayFinals(); // v25.2.6: the List view has its own Final section
    h += '</div></div>';
    h += '<div class="ft">Every pick is tracked in public, wins and losses. No pick is guaranteed. 21+.</div>';
    return h + "</div></div>";
  }

  const VIEWS = { today: viewToday, odds: viewOdds, sources: viewSources, picks: viewPicks, proppicks: viewPropPicks, props: viewProps, player: viewPlayer, standings: viewStandings, rankings: viewRankings, advanced: viewAdvanced, trends: viewTrends, records: viewRecords, team: viewTeam, game: viewGame, proof: viewProof, brief: viewBrief };
  let lastHash = null;
  function capture() { /* v15: official tracker record only; no browser storage writes for picks */ }
  // v25.2.6: keep the front prop grid to full rows only, so no lone card sits on its own row.
  function ppFitRows() {
    document.querySelectorAll(".ppgrid[data-front]").forEach((grid) => {
      const sec = grid.parentElement;
      const rest = sec.querySelector(".ppx-rest");
      if (grid.dataset.saved == null) grid.dataset.saved = grid.innerHTML;
      else grid.innerHTML = grid.dataset.saved;
      if (rest) { if (rest.dataset.saved == null) rest.dataset.saved = rest.innerHTML; else rest.innerHTML = rest.dataset.saved; }
      const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
      const cards = [...grid.children];
      if (cards.length <= cols) return;
      const rem = cards.length % cols;
      if (!rem) return;
      if (!rest) {
        const total = grid.children.length + 0;
        const label = (sec.querySelector(".ppg-h span") || {}).textContent || "";
        const n = (label.match(/^(\d+)/) || [])[1] || String(total);
        const box = document.createElement("div"); box.className = "ppx";
        box.innerHTML = '<div class="ppx-in"><div class="ppgrid ppx-rest"></div></div>';
        const row = document.createElement("div"); row.className = "ppmore-row";
        row.innerHTML = '<button type="button" class="ppmore" data-more="See all ' + n + ' lines" aria-expanded="false">See all ' + n + ' lines</button>';
        const moreLink = sec.querySelector(".ppg-more");
        if (moreLink) { sec.insertBefore(box, moreLink); sec.insertBefore(row, moreLink); }
        else { sec.appendChild(box); sec.appendChild(row); }
        row.querySelector("button").addEventListener("click", () => { const open = !box.classList.contains("open"); box.classList.toggle("open", open); row.querySelector("button").setAttribute("aria-expanded", open ? "true" : "false"); row.querySelector("button").textContent = open ? "Show less" : row.querySelector("button").dataset.more; });
        rest = box.querySelector(".ppx-rest");
        rest.dataset.saved = "";
      }
      const moved = cards.slice(cards.length - rem);
      moved.forEach((c) => rest.insertBefore(c, rest.firstChild));
    });
  }
  function render() {
    parseRoute();
    const same = lastHash === location.hash; lastHash = location.hash;
    const openIdx = same ? [...document.querySelectorAll("#app details")].map((d, i) => d.open ? i : -1).filter((i) => i >= 0) : null;
    applyClock();
    for (const LL of LEAGUES) capture(LL);
    renderChrome();
    try { $("#app").innerHTML = subnav() + (VIEWS[route.view] || viewOdds)(); if (openIdx) { const ds = document.querySelectorAll("#app details"); openIdx.forEach((i) => { if (ds[i]) ds[i].open = true; }); } } catch (e) { console.error(e); $("#app").innerHTML = `<div class="warn">Something went wrong rendering this view: ${esc(e.message)}</div>`; }
    if (route.view === "advanced") document.querySelectorAll("#app > .panel").forEach((p, i) => { const h3 = p.querySelector(":scope > h3"); if (!h3) return; const d = document.createElement("details"); d.className = "panel fold"; if (i === 0) d.open = true; const s = document.createElement("summary"); s.innerHTML = h3.innerHTML; h3.remove(); d.appendChild(s); while (p.firstChild) d.appendChild(p.firstChild); p.replaceWith(d); });
    bind();
    syncSubnav(); // v23.1
    if (window.Glossary) { window.Glossary.setTeams(route.L, teamsOf(route.L)); window.Glossary.apply($("#app")); window.Glossary.apply($("#scoreStrip")); window.Glossary.apply(document.querySelector(".foot")); }
    if (window.AutoUpdate && window.AutoUpdate.paint) window.AutoUpdate.paint();
    try { tpMount(); } catch (e) { console.error(e); } // v25.2
    try { oddsLinkMount(); } catch (e) { console.error(e); } // v25.3.4
    try { todayMobileMount(); } catch (e) { console.error(e); } // v25.3.4
    try { todayLayout(); } catch (e) { console.error(e); } // v25.2.5
    try { stripFit(); } catch (e) { console.error(e); } // v25.2.8
    try { ppFitRows(); } catch (e) { console.error(e); } // v25.2.6
    fitText(); setTimeout(fitText, 60); // v23.3 (second pass catches cards added right after render, like Locks)
  }
  // v23.3: keep hyphenated records, dates and words (10-5, 8-7-3, 2026-12-21, back-to-back) on one line,
  // and let any table still wider than its box scroll sideways inside it instead of being cut off.
  const NBH = /([0-9A-Za-z])[-\u2010](?=[0-9A-Za-z])/g;
  function fitText() {
    const roots = [document.getElementById("app"), document.getElementById("scoreStrip"), document.querySelector(".foot"), document.querySelector(".strip")].filter(Boolean);
    for (const root of roots) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const todo = []; let n;
      while ((n = w.nextNode())) { const p = n.parentNode; if (!p || /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) continue; if (NBH.test(n.nodeValue)) todo.push(n); NBH.lastIndex = 0; }
      todo.forEach((t) => { t.nodeValue = t.nodeValue.replace(NBH, "$1\u2011"); });
      root.querySelectorAll("table").forEach((t) => {
        const par = t.parentElement; if (!par || par.classList.contains("scroll") || par.classList.contains("tblwrap")) return;
        if (t.offsetParent === null) return;
        if (t.getBoundingClientRect().width > par.clientWidth + 1) { const d = document.createElement("div"); d.className = "scroll fit-scroll"; par.insertBefore(d, t); d.appendChild(t); }
      });
    }
  }
  let fitTimer = null;
  window.addEventListener("resize", () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => { document.querySelectorAll(".fit-scroll").forEach((d) => { const t = d.firstElementChild; d.replaceWith(t); }); fitText(); }, 150); });
  window.App = { render, capture,
    buildProps: (L) => buildProps(L),
    // v23: search hooks
    showDay: (L, k) => { ui.dayAll = { L, k }; const h = "#/" + L + "/odds"; if (location.hash === h) render(); else location.hash = h; window.scrollTo(0, 0); },
    showPlayer: (L, name) => { const h = playerHref(L, name); if (location.hash === h) render(); else location.hash = h; window.scrollTo(0, 0); }, playerHref, propPicks: (L) => buildPropPicks(L || route.L), allPicks: (L) => allPicks(L || route.L), clearCache: () => { propMemo = {}; pidMemo = {}; Object.keys(acache).forEach((k) => delete acache[k]); } };
  // v23: leaving the searched day or player clears that search filter
  window.addEventListener("hashchange", () => {
    parseRoute();
    if (ui.dayAll && !(route.view === "odds" && route.L === ui.dayAll.L)) ui.dayAll = null;
    window.scrollTo(0, 0); render();
  });
  window.addEventListener("resize", () => syncStripEdges());
  // v23.1: fade the right (or left) edge of a sub-tab row while more tabs are off-screen
  function syncSubnav() {
    document.querySelectorAll("#app .subnav").forEach((sn) => {
      const upd = () => { const max = sn.scrollWidth - sn.clientWidth; sn.classList.toggle("sn-r", max > 2 && sn.scrollLeft < max - 2); sn.classList.toggle("sn-l", sn.scrollLeft > 2); };
      sn.addEventListener("scroll", upd, { passive: true });
      upd();
      const on = sn.querySelector("a.on");
      if (on && sn.scrollWidth > sn.clientWidth) { const l = on.offsetLeft - sn.offsetLeft; if (l < sn.scrollLeft || l + on.offsetWidth > sn.scrollLeft + sn.clientWidth - 24) sn.scrollLeft = Math.max(0, l - 16); upd(); }
    });
  }
  // v13: drop games as they finish even if the page is left open
  setInterval(() => { const y = window.scrollY; render(); window.scrollTo(0, y); }, 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  if (window.GameHistory) window.GameHistory.onChange(() => { if (route.view === "game" && (route.tab || "matchup") === "matchup") { const y = window.scrollY; render(); window.scrollTo(0, y); } });
  try { D.load(); } catch (e) { document.getElementById("app").innerHTML = `<div class="warn">${esc(e.message)}</div>`; return; }
  render();
  if (window.Glossary) window.Glossary.init();
  if (window.AutoUpdate) window.AutoUpdate.start();
})();
