// v21: installable app (service worker + Install button), My Teams (saved to the account) and the Locks · Pro preview/waitlist.
// Everything here is optional: if accounts are off, or the v21 tables don't exist yet, the related parts stay hidden
// and the rest of the app works as before. Nothing here changes picks or the model.
(function () {
  "use strict";
  var LEAGUES = ["NFL", "NBA", "MLB", "NHL"];
  var A = function () { return window.EdgeLineAuth || null; };
  var accountsOn = function () { var a = A(); return !!(a && a.isConfigured()); };
  var loggedIn = function () { var a = A(); return !!(a && a.isLoggedIn()); };
  var isPro = function () { var a = A(); return !!(a && a.getTier && a.getTier() === "pro"); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function rerender() { try { if (window.App && window.App.render) { var y = window.scrollY; window.App.render(); window.scrollTo(0, y); } } catch (e) {} }
  var routeInfo = function () { var p = location.hash.replace(/^#\/?/, "").split("/"); return { L: p[0], view: p[1] || "odds", id: p[2] || null }; };

  // ======================= Install app =======================
  var deferredPrompt = null;
  var standalone = function () { return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; };
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function installRow() { return document.getElementById("installRow"); }
  function paintInstall() {
    var row = installRow(); if (!row) return;
    if (standalone() || location.protocol === "file:") { row.hidden = true; return; }
    if (deferredPrompt) { row.hidden = false; row.innerHTML = '<button type="button" class="linkbtn" id="installBtn">Install app</button>'; document.getElementById("installBtn").onclick = function () { var p = deferredPrompt; deferredPrompt = null; p.prompt(); p.userChoice.then(function () { paintInstall(); }, function () { paintInstall(); }); }; return; }
    if (isIOS) { row.hidden = false; row.innerHTML = '<span class="install-tip">Install: tap Share, then Add to Home Screen.</span>'; return; }
    row.hidden = true;
  }
  function setupInstall() {
    var foot = document.querySelector(".footline");
    if (foot && !installRow()) { var s = document.createElement("span"); s.id = "installRow"; s.className = "install-row"; s.hidden = true; foot.appendChild(s); }
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferredPrompt = e; paintInstall(); });
    window.addEventListener("appinstalled", function () { deferredPrompt = null; paintInstall(); });
    paintInstall();
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
    }
  }

  // ======================= My Teams =======================
  var favs = null;          // [{league, team}] when loaded
  var favState = "idle";    // idle | loading | ok | missing | error
  var favUser = null;
  function favKey(L, ab) { return L + "|" + ab; }
  function isFav(L, ab) { return !!(favs && favs.some(function (f) { return f.league === L && f.team === ab; })); }
  function loadFavs(force) {
    if (!loggedIn()) { favs = null; favState = "idle"; favUser = null; return Promise.resolve(); }
    var uid = A().getUser() && A().getUser().id;
    if (!force && (favState === "loading" || (favUser === uid && (favState === "ok" || favState === "missing")))) return Promise.resolve();
    favState = "loading"; favUser = uid;
    return A().rest("/rest/v1/favorites?select=league,team&order=created_at.asc").then(function (rows) { favs = rows || []; favState = "ok"; }, function (e) { favs = null; favState = (e.status === 404 || e.status === 401 || e.status === 403) ? "missing" : "error"; })
      .then(function () { rerender(); paintAccountPanel(); });
  }
  function teamById(L, id) { try { var lg = window.DataLayer.getLeague(L); return lg && lg.teams[id]; } catch (e) { return null; } }
  function toggleFav(L, ab) {
    if (!loggedIn() || favState !== "ok") return Promise.resolve();
    var uid = A().getUser().id, on = isFav(L, ab);
    var p = on ? A().rest("/rest/v1/favorites?league=eq." + encodeURIComponent(L) + "&team=eq." + encodeURIComponent(ab), { method: "DELETE" })
      : A().rest("/rest/v1/favorites", { method: "POST", body: { user_id: uid, league: L, team: ab }, prefer: "resolution=ignore-duplicates" });
    if (on) favs = favs.filter(function (f) { return !(f.league === L && f.team === ab); }); else favs.push({ league: L, team: ab });
    rerender(); paintAccountPanel();
    return p.catch(function () { return loadFavs(true); });
  }
  var starBtn = function (L, ab, name) {
    var on = isFav(L, ab);
    return '<button type="button" class="favstar' + (on ? " on" : "") + '" data-fav="' + esc(L + "|" + ab) + '" aria-pressed="' + on + '" aria-label="' + (on ? "Remove " : "Add ") + esc(name || ab) + (on ? " from" : " to") + ' My Teams" title="' + (on ? "In My Teams" : "Add to My Teams") + '">' + (on ? "★" : "☆") + "</button>";
  };
  var hintTimer = null;
  function showHint(btn) {
    var old = document.querySelector(".fav-hint"); if (old) old.remove();
    var h = document.createElement("span"); h.className = "fav-hint"; h.setAttribute("role", "status");
    h.innerHTML = accountsOn() ? 'Log in to save your teams <button type="button" class="linkbtn">Log in</button>' : "";
    if (!h.innerHTML) return;
    btn.parentNode.insertBefore(h, btn.nextSibling);
    h.querySelector("button").onclick = function () { h.remove(); A().openModal("login"); };
    clearTimeout(hintTimer); hintTimer = setTimeout(function () { if (h.parentNode) h.remove(); }, 5000);
  }
  function decorateGame() {
    var r = routeInfo();
    if (!accountsOn() || !LEAGUES.includes(r.L) || r.view !== "game" || !r.id) return;
    if (loggedIn() && favState !== "ok") return; // not loaded, or table missing: no stars
    var g = null; try { g = window.DataLayer.getGame(r.L, r.id); } catch (e) {}
    var head = document.querySelector("#app .mxhead"); if (!g || !head) return;
    ["away", "home"].forEach(function (s) {
      var link = head.querySelector(".mx-team." + s); if (!link || head.querySelector('.favstar[data-side="' + s + '"]')) return;
      var t = g[s]; if (!t || !t.abbr) return;
      var wrap = document.createElement("span"); wrap.innerHTML = starBtn(r.L, t.abbr, t.name);
      var b = wrap.firstChild; b.dataset.side = s;
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); if (!loggedIn()) showHint(b); else toggleFav(r.L, t.abbr); };
      // v23.4: one star beside each team (away star left of the away team, home star right of the home team)
      var cell = link.parentNode;
      if (!cell.classList.contains("mx-cell")) {
        cell = document.createElement("div"); cell.className = "mx-cell " + s;
        link.parentNode.insertBefore(cell, link); cell.appendChild(link);
      }
      if (s === "away") cell.insertBefore(b, link); else cell.appendChild(b);
    });
  }
  function myTeamsStrip() {
    if (!loggedIn() || favState !== "ok" || !favs || !favs.length) return "";
    var now = Date.now(), rows = [];
    favs.forEach(function (f) {
      var lg = null; try { lg = window.DataLayer.getLeague(f.league); } catch (e) {}
      if (!lg || !lg.games) return;
      lg.games.filter(function (g) { return (g.home.abbr === f.team || g.away.abbr === f.team) && (g.state === "in" || g.state === "pre"); })
        .forEach(function (g) { if (!rows.some(function (x) { return x.L === f.league && x.g.id === g.id; })) rows.push({ L: f.league, g: g, team: f.team }); });
    });
    rows.sort(function (x, y) { return (x.g.state === "in" ? 0 : 1) - (y.g.state === "in" ? 0 : 1) || x.g.date.localeCompare(y.g.date); });
    if (!rows.length) return "";
    return '<section class="mtstrip" aria-label="My Teams"><span class="mt-k">★ My Teams</span><div class="mt-rows">' + rows.slice(0, 8).map(function (x) {
      var g = x.g, live = g.state === "in";
      var d = new Date(g.date), when = live ? "Live" + (g.away.score != null ? " " + g.away.score + "-" + g.home.score : "") : d.toLocaleDateString(undefined, { weekday: "short" }) + " " + (d.getMonth() + 1) + "/" + d.getDate() + " · " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      return '<a class="mt-row' + (live ? " live" : "") + '" href="#/' + x.L + "/game/" + g.id + "/" + (g.state === "pre" ? "prediction" : "plays") + '"><small>' + x.L + "</small><b>" + esc(g.away.abbr) + " @ " + esc(g.home.abbr) + "</b><span>" + esc(when) + "</span></a>";
    }).join("") + "</div></section>";
  }
  function placeStrip() {
    var r = routeInfo(), app = document.getElementById("app"); if (!app) return;
    var old = app.querySelector(".mtstrip");
    if (!LEAGUES.includes(r.L) || r.view !== "odds") { if (old) old.remove(); return; }
    var html = myTeamsStrip();
    if (!html) { if (old) old.remove(); return; }
    if (old) { if (old.outerHTML !== html) old.outerHTML = html; return; }
    app.insertAdjacentHTML("afterbegin", html);
  }
  function paintAccountPanel() {
    var box = document.getElementById("acctExtra"); if (!box) return;
    if (!loggedIn() || favState !== "ok") { box.innerHTML = ""; return; }
    var chips = favs.length ? favs.map(function (f) { return '<button type="button" class="favchip" data-fav="' + esc(f.league + "|" + f.team) + '" title="Remove from My Teams">' + esc(f.team) + ' <small>' + esc(f.league) + "</small> ×</button>"; }).join("") : '<span class="muted">No teams yet. Pick one below or tap ☆ on a game page.</span>';
    var opts = LEAGUES.map(function (L) { var lg = null; try { lg = window.DataLayer.getLeague(L); } catch (e) {} if (!lg || !lg.teams) return ""; return '<optgroup label="' + L + '">' + Object.values(lg.teams).sort(function (a, b) { return a.name.localeCompare(b.name); }).filter(function (t) { return !isFav(L, t.abbr); }).map(function (t) { return '<option value="' + esc(L + "|" + t.abbr) + '">' + esc(t.name) + "</option>"; }).join("") + "</optgroup>"; }).join("");
    var html = '<div class="acct-teams"><b>My Teams</b><div class="favchips">' + chips + '</div><label class="teampick"><span class="sr-only">Add a team</span><select id="favAdd"><option value="">＋ Add a team…</option>' + opts + "</select></label></div>";
    if (box.innerHTML === html && box.firstChild) return;
    box.innerHTML = html;
    box.querySelectorAll(".favchip").forEach(function (c) { c.onclick = function () { var p = c.dataset.fav.split("|"); toggleFav(p[0], p[1]); }; });
    var sel = box.querySelector("#favAdd"); sel.onchange = function () { if (sel.value) { var p = sel.value.split("|"); if (!isFav(p[0], p[1])) toggleFav(p[0], p[1]); } };
  }

  // ======================= Locks · Pro preview =======================
  var wl = { state: "idle", on: false, user: null }; // waitlist status for the logged-in user
  function lockRecord() {
    var R = window.EDGELINE_LIVE_RECORD; if (!R || !R.locks || !R.locks.overall) return null;
    var o = R.locks.overall;
    return { total: o.total || 0, graded: o.graded || 0, pending: o.pending || 0, w: o.w || 0, l: o.l || 0, p: o.p || 0, units: o.units, winPct: o.winPct, roiPct: o.roiPct };
  }
  function unitsTxt(u) { if (u == null) return ""; var n = Math.round(u * 100) / 100; return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "u"; }
  function pctTxt(v) { return v == null ? "" : (Math.round(v * 10) / 10) + "%"; }
  function lastLocks(n) { // last n graded Lock results, newest first, from the tracker only
    var R = window.EDGELINE_LIVE_RECORD; if (!R || !R.picks) return [];
    return R.picks.filter(function (p) { return p.isLock && (p.result === "W" || p.result === "L" || p.result === "P"); })
      .sort(function (a, b) { return (b.gradedAt || b.date).localeCompare(a.gradedAt || a.date); }).slice(0, n);
  }
  function proPicks() { // Pro hook: upcoming Locks saved by the tracker, shown only when the plan is Pro
    var R = window.EDGELINE_LIVE_RECORD; if (!R || !R.picks) return [];
    var now = Date.now();
    return R.picks.filter(function (p) { return p.isLock && !p.result && new Date(p.date).getTime() > now; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  // v22: logged-out visitors can't read the waitlist, but a missing table answers 404 while an existing one answers "permission denied".
  var wlPublic = "unknown"; // unknown | ok | missing
  function checkWaitlistPublic() {
    if (!accountsOn() || loggedIn() || wlPublic !== "unknown") return Promise.resolve();
    wlPublic = "checking";
    return A().rest("/rest/v1/waitlist?select=id&limit=1").then(function () { wlPublic = "ok"; }, function (e) { wlPublic = e.status === 404 ? "missing" : (e.status === 401 || e.status === 403) ? "ok" : "missing"; })
      .then(function () { paintPro(); });
  }
  function checkWaitlist() {
    if (!loggedIn()) { wl = { state: "idle", on: false, user: null }; return checkWaitlistPublic(); }
    var u = A().getUser(); if (!u) return Promise.resolve();
    if (wl.user === u.id && wl.state !== "idle") return Promise.resolve();
    wl = { state: "loading", on: false, user: u.id };
    return A().rest("/rest/v1/waitlist?select=id&user_id=eq." + encodeURIComponent(u.id)).then(function (rows) { wl.state = "ok"; wl.on = !!(rows && rows.length); }, function () { wl.state = "missing"; })
      .then(function () { paintPro(); });
  }
  // v24.4: Locks are FREE for now. The big "Locks · Pro · Preview" box is replaced by one slim line that links to Proof.
  // The Pro tier comes later: set LOCKS_PRO_GATE to true to bring the Pro preview box back (proCardPro below, kept unchanged).
  var LOCKS_PRO_GATE = false;
  function lockLine() {
    var R = window.EDGELINE_LIVE_RECORD; if (!R || !R.locks || !R.locks.overall) return "";
    var rec = lockRecord(); if (!rec) return "";
    var r = rec.w + "-" + rec.l + (rec.p ? "-" + rec.p : "");
    var last = lastLocks(2);
    var parts = ['<span class="lsl-k">Locks</span> <b>' + r + "</b>"];
    if (rec.graded && rec.units != null) parts.push('<b class="' + (rec.units > 0 ? "up" : rec.units < 0 ? "down" : "") + '">' + unitsTxt(rec.units) + "</b>");
    last.forEach(function (p) { parts.push('<span class="lsl-r ' + p.result + '"><b>' + p.result + "</b> " + esc(p.label) + "</span>"); });
    var now = Date.now();
    var up = (R.picks || []).filter(function (p) { return p.isLock && !p.result && new Date(p.date).getTime() > now; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    up.slice(0, 2).forEach(function (p) { parts.push('<span class="lsl-r up"><b>Lock</b> ' + esc(p.label) + "</span>"); });
    var lg = (location.hash.match(/^#\/(NFL|NBA|MLB|NHL)/) || [])[1] || "NFL";
    return '<a class="lockline" href="#/' + lg + '/proof" aria-label="Locks record, opens the Proof page"><span class="lsl-t">' + parts.join('<span class="lsl-d"> · </span>') + '</span><span class="lsl-go">Proof ›</span></a>';
  }
  function proCard() { return LOCKS_PRO_GATE ? proCardPro() : lockLine(); }
  function proCardPro() {
    var rec = lockRecord();
    var stats = "";
    if (rec && rec.graded) {
      var dec = rec.w + rec.l;
      var cells = [['<abbr class="gl" tabindex="0" data-tip="Wins-Losses-Pushes">W-L-P</abbr>', rec.w + "-" + rec.l + "-" + rec.p, ""]];
      if (dec && rec.winPct != null) cells.push(["Win %", pctTxt(rec.winPct), ""]);
      if (rec.units != null) cells.push(["Units", unitsTxt(rec.units), rec.units > 0 ? "up" : rec.units < 0 ? "down" : ""]);
      if (rec.roiPct != null) cells.push(['<abbr class="gl" tabindex="0" data-tip="Return on investment: units won or lost compared with units risked">ROI</abbr>', (rec.roiPct > 0 ? "+" : "") + pctTxt(rec.roiPct), rec.roiPct > 0 ? "up" : rec.roiPct < 0 ? "down" : ""]);
      stats = '<div class="pro-stats">' + cells.map(function (c) { return '<div class="pro-st"><span class="pro-sk">' + c[0] + '</span><b class="' + c[2] + '">' + c[1] + "</b></div>"; }).join("") + "</div>"
        + '<p class="pro-sub">Live Lock record · ' + rec.total + " Lock" + (rec.total === 1 ? "" : "s") + " tracked" + (rec.pending ? " · " + rec.pending + " waiting" : "") + "</p>";
      var last = lastLocks(5);
      if (last.length) stats += '<div class="pro-last"><span class="pro-sk">Last ' + last.length + '</span>' + last.map(function (p) {
        var d = new Date(p.date);
        return '<span class="pro-lr ' + p.result + '" title="' + esc(p.label + " · " + p.away + " @ " + p.home) + '"><b>' + p.result + "</b> " + esc(p.label) + " <small>" + (d.getMonth() + 1) + "/" + d.getDate() + "</small></span>";
      }).join("") + "</div>";
    } else if (rec) {
      stats = '<div class="pro-rec"><span class="pro-wlp sm">Tracking started</span></div><p class="pro-sub">' + rec.total + " Lock" + (rec.total === 1 ? "" : "s") + " saved" + (rec.pending ? " · " + rec.pending + " waiting for the final" : "") + "</p>";
    }
    var picks;
    if (isPro()) {
      var list = proPicks();
      picks = list.length ? '<ul class="pro-list">' + list.map(function (p) { return "<li><b>" + esc(p.label) + "</b> <span>" + esc(p.away) + " @ " + esc(p.home) + "</span> <small>" + esc(p.L) + "</small></li>"; }).join("") + "</ul>" : '<p class="pro-sub">No Locks right now. We only mark a Lock when a pick meets every Lock rule.</p>';
    } else {
      picks = '<div class="pro-locked"><span class="pro-lock" aria-hidden="true">🔒</span><span>Lock picks are part of Pro.</span></div>';
    }
    var includes = '<div class="pro-inc"><span class="pro-sk">Pro will include</span><ul><li>Every Lock pick, as soon as it\'s saved</li><li>The full Lock record, graded game by game</li></ul></div>';
    var btn = "";
    if (accountsOn() && !isPro()) {
      if (loggedIn()) {
        if (wl.state === "ok") btn = wl.on ? '<p class="pro-on">✓ You\'re on the list</p>' : '<button type="button" class="btn pro-btn" id="proNotify">Notify me when Pro opens</button>';
      } else if (wlPublic === "ok") {
        btn = '<form class="pro-form" id="proForm"><label class="sr-only" for="proEmail">Email</label><input type="email" id="proEmail" placeholder="Your email" autocomplete="email" required><button type="submit" class="btn pro-btn">Notify me when Pro opens</button></form>';
      }
    }
    return '<section class="procard" aria-label="Locks Pro preview"><div class="pro-h"><h2>Locks <span class="pro-tag">Pro</span></h2><span class="muted">Preview</span></div>'
      + '<p class="pro-value">Our strictest picks: the model\'s highest-confidence edges, fully tracked.</p>'
      + stats + picks + '<p class="pro-note">Every Lock is graded publicly, wins and losses.</p>' + includes
      + '<p class="pro-note">Pro launches once the live Lock record proves itself.</p>' + btn
      + '<p class="pro-fine">No pick is guaranteed. For entertainment and research; bet responsibly.</p><p class="pro-msg" role="status"></p></section>';
  }
  function joinWaitlist(email, btn, msgEl) {
    var body = { email: email };
    if (loggedIn() && A().getUser()) body.user_id = A().getUser().id;
    if (btn) btn.disabled = true;
    return A().rest("/rest/v1/waitlist", { method: "POST", body: body }).then(function () {
      if (loggedIn()) { wl.state = "ok"; wl.on = true; paintPro(); }
      else if (msgEl) { msgEl.textContent = "Thanks! We'll email you when Pro opens."; msgEl.className = "pro-msg ok"; var f = document.getElementById("proForm"); if (f) f.hidden = true; }
    }, function (e) {
      if (btn) btn.disabled = false;
      var dup = e.status === 409;
      if (dup && loggedIn()) { wl.state = "ok"; wl.on = true; paintPro(); return; }
      if (msgEl) { msgEl.textContent = dup ? "That email is already on the list." : "Couldn't save that right now. Please try again later."; msgEl.className = "pro-msg " + (dup ? "ok" : "err"); }
    });
  }
  function bindPro(card) {
    var b = card.querySelector("#proNotify"); if (b) b.onclick = function () { var u = A().getUser(); if (u && u.email) joinWaitlist(u.email, b, card.querySelector(".pro-msg")); };
    var f = card.querySelector("#proForm"); if (f) f.onsubmit = function (e) { e.preventDefault(); var em = f.querySelector("input").value.trim(); if (em) joinWaitlist(em, f.querySelector("button"), card.querySelector(".pro-msg")); };
  }
  function paintPro() {
    var r = routeInfo(), app = document.getElementById("app"); if (!app) return;
    var old = app.querySelector(".procard, .lockline");
    if (!LEAGUES.includes(r.L) || r.view !== "odds") { if (old) old.remove(); return; }
    var html = proCard();
    if (old && old._sig === html) return;
    var tmp = document.createElement("div"); tmp.innerHTML = html; var card = tmp.firstChild; card._sig = html;
    if (old) old.replaceWith(card);
    else { var mt = app.querySelector(".mtstrip"); if (mt) mt.insertAdjacentElement("afterend", card); else app.insertAdjacentHTML("afterbegin", html); card = app.querySelector(".procard"); }
    bindPro(card);
  }

  // ======================= wiring =======================
  var queued = false;
  function enhance() {
    queued = false;
    try { placeStrip(); } catch (e) {}
    try { paintPro(); } catch (e) {}
    try { decorateGame(); } catch (e) {}
    try { paintAccountPanel(); } catch (e) {}
  }
  function schedule() { if (!queued) { queued = true; setTimeout(enhance, 0); } }
  function authChanged() { loadFavs(); checkWaitlist(); schedule(); }
  function start() {
    setupInstall();
    var app = document.getElementById("app");
    if (app && window.MutationObserver) new MutationObserver(schedule).observe(app, { childList: true });
    if (window.MutationObserver) new MutationObserver(function () { paintAccountPanel(); }).observe(document.body, { childList: true, subtree: true });
    if (A() && A().onChange) A().onChange(authChanged);
    window.addEventListener("hashchange", schedule);
    authChanged();
    schedule();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
