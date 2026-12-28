// v23: simple keyword search. Plain, case-insensitive text matching over data already loaded in the page.
// No network calls, no AI. Finds teams, players and game dates, and opens the matching page.
(function () {
  "use strict";
  var LEAGUES = ["NFL", "NBA", "MLB", "NHL"];
  var MAX = 8;
  var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  var WDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  var WFULL = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

  var box, input, list, results = [], active = -1;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function dkey(iso) { var d = new Date(iso); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function keyOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); }
  function snap() { return (window.ESPN_SNAPSHOT && window.ESPN_SNAPSHOT.leagues) || {}; }
  function leagueOf(L) { return snap()[L] || null; }
  function teamsOf(L) { var l = leagueOf(L); return l && l.teams ? Object.keys(l.teams).map(function (k) { return l.teams[k]; }).filter(Boolean) : []; }
  function gamesOf(L) { var l = leagueOf(L); return (l && l.games) || []; }
  function teamByAbbr(L, ab) { return teamsOf(L).filter(function (t) { return t.abbr === ab; })[0] || null; }
  function dayLabel(k) { return new Date(k + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" }); }
  function isFinal(g) { return g.state === "post"; }

  // ---------- players already loaded in the page ----------
  function players() {
    var map = {};
    function add(L, name, teamAbbr, teamId, src) {
      if (!name) return;
      var key = L + "|" + norm(name);
      var p = map[key] || (map[key] = { L: L, name: name, team: null, teamId: null, props: false });
      if (!p.team && teamAbbr) p.team = teamAbbr;
      if (!p.teamId && teamId) p.teamId = teamId;
      if (src === "props") p.props = true;
    }
    var PP = (window.PLAYER_PROPS && window.PLAYER_PROPS.leagues) || {};
    LEAGUES.forEach(function (L) {
      var pl = (PP[L] && PP[L].players) || {};
      Object.keys(pl).forEach(function (id) { add(L, pl[id].name, pl[id].team, null, "props"); });
      gamesOf(L).forEach(function (g) {
        ["home", "away"].forEach(function (side) {
          var tid = g[side] && g[side].id, tab = g[side] && g[side].abbr;
          var inj = g.injuries && g.injuries[side];
          if (Array.isArray(inj)) inj.forEach(function (x) { add(L, x && x.name, tab, tid); });
          var ld = g.leaders && g.leaders[side];
          if (Array.isArray(ld)) ld.forEach(function (x) { add(L, x && x.player, tab, tid); });
          var pb = g.probables && g.probables[side];
          if (Array.isArray(pb)) pb.forEach(function (x) { add(L, x && x.name, tab, tid); });
        });
      });
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  // ---------- dates: simple string rules ----------
  // Returns a list of date keys (YYYY-MM-DD) the text names, or null if the text is not a date.
  function dateKeys(q) {
    var now = new Date(), y = now.getFullYear();
    if (q === "today") return [keyOf(now)];
    if (q === "tomorrow") return [keyOf(addDays(now, 1))];
    if (q === "yesterday") return [keyOf(addDays(now, -1))];
    var wd = -1;
    for (var i = 0; i < 7; i++) if (q.length >= 3 && (WDAYS[i].indexOf(q) === 0 || WFULL[i].indexOf(q) === 0)) wd = i;
    if (wd >= 0) {
      // the next 7 days that fall on that weekday, plus the most recent past one in the loaded games
      var out = [], d = new Date(now.getTime());
      while (d.getDay() !== wd) d = addDays(d, 1);
      out.push(keyOf(d));
      var back = addDays(now, -1);
      for (var b = 0; b < 7; b++) { if (back.getDay() === wd) { out.push(keyOf(back)); break; } back = addDays(back, -1); }
      return out;
    }
    var m = q.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
    if (m) return [mk(+m[1], +m[2], m[3] ? +m[3] : null, y)];
    m = q.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?$/);
    if (m) { var mi = MONTHS.indexOf(m[1].slice(0, 3)); if (mi >= 0 && m[1].length >= 3) return [mk(mi + 1, +m[2], null, y)]; }
    m = q.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?$/);
    if (m) { var mj = MONTHS.indexOf(m[2].slice(0, 3)); if (mj >= 0) return [mk(mj + 1, +m[1], null, y)]; }
    return null;
  }
  function mk(mo, da, yr, y) {
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    if (yr != null && yr < 100) yr += 2000;
    return (yr || y) + "-" + pad(mo) + "-" + pad(da);
  }

  // ---------- search ----------
  function search(raw) {
    var q = norm(raw);
    if (!q) return [];
    var out = [], dates = dateKeys(q);
    if (dates) {
      dates.forEach(function (k) {
        if (!k) return;
        LEAGUES.forEach(function (L) {
          var gs = gamesOf(L).filter(function (g) { return dkey(g.date) === k; });
          if (!gs.length) return;
          var names = gs.slice(0, 3).map(function (g) { return g.away.abbr + " @ " + g.home.abbr; }).join(", ") + (gs.length > 3 ? " +" + (gs.length - 3) : "");
          out.push({ type: "Game", L: L, label: dayLabel(k) + " · " + gs.length + " game" + (gs.length === 1 ? "" : "s"), sub: names, k: k, sort: 0 });
        });
      });
      return out.slice(0, MAX);
    }
    // teams
    var teams = [];
    LEAGUES.forEach(function (L) {
      teamsOf(L).forEach(function (t) {
        var ab = norm(t.abbr), nm = norm(t.name), sh = norm(t.short), city = nm.slice(0, Math.max(0, nm.length - sh.length)).trim();
        var rank = -1;
        if (ab === q) rank = 0;
        else if (sh.indexOf(q) === 0 || nm.indexOf(q) === 0 || (city && city.indexOf(q) === 0)) rank = 1;
        else if (q.length >= 3 && (nm.indexOf(q) >= 0 || sh.indexOf(q) >= 0)) rank = 3;
        if (rank >= 0) teams.push({ type: "Team", L: L, label: t.name, sub: t.abbr, id: t.id, sort: rank });
      });
    });
    // players
    var pls = [];
    if (q.length >= 2) players().forEach(function (p) {
      var n = norm(p.name), parts = n.split(" ");
      var rank = -1;
      if (n.indexOf(q) === 0 || parts.some(function (w) { return w.indexOf(q) === 0; })) rank = 2;
      else if (q.length >= 3 && n.indexOf(q) >= 0) rank = 4;
      if (rank >= 0) pls.push({ type: "Player", L: p.L, label: p.name, sub: p.team || "", teamId: p.teamId, team: p.team, props: p.props, sort: rank });
    });
    // individual games by team text, e.g. "kc" also lists KC games
    var gs = [];
    if (q.length >= 2) LEAGUES.forEach(function (L) {
      gamesOf(L).forEach(function (g) {
        var txt = [g.away.abbr, g.away.name, g.home.abbr, g.home.name].map(norm);
        var hit = txt.some(function (s, i) { return i % 2 === 0 ? s === q : (s.indexOf(q) === 0 || s.split(" ").some(function (w) { return w.indexOf(q) === 0; })); });
        if (hit) gs.push({ type: "Game", L: L, label: g.away.abbr + " @ " + g.home.abbr + " · " + dayLabel(dkey(g.date)), sub: isFinal(g) ? "Final" : g.state === "in" ? "Live" : "", id: g.id, date: g.date, sort: 5 });
      });
    });
    gs.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    out = teams.concat(pls, gs).sort(function (a, b) { return a.sort - b.sort; });
    return out.slice(0, MAX);
  }

  // ---------- routing ----------
  function open(r) {
    if (!r) return;
    close();
    input.value = "";
    var A = window.App;
    if (r.type === "Team") { location.hash = "#/" + r.L + "/team/" + r.id; return; }
    if (r.type === "Player") {
      if (A && A.showPlayer) { A.showPlayer(r.L, r.label); return; }
      var t = r.teamId ? { id: r.teamId } : (r.team ? teamByAbbr(r.L, r.team) : null);
      location.hash = t ? "#/" + r.L + "/team/" + t.id : "#/" + r.L + "/props";
      return;
    }
    if (r.type === "Game") {
      if (r.k) { if (A && A.showDay) A.showDay(r.L, r.k); else location.hash = "#/" + r.L + "/odds"; return; }
      location.hash = "#/" + r.L + "/game/" + r.id + "/matchup";
    }
  }

  // ---------- dropdown ----------
  function render() {
    if (!list) return;
    var q = input.value.trim();
    if (!q) { close(); return; }
    results = search(q);
    active = results.length ? 0 : -1;
    list.innerHTML = results.length ? results.map(function (r, i) {
      return '<li role="option" id="gsOpt' + i + '" data-i="' + i + '" class="' + (i === active ? "on" : "") + '" aria-selected="' + (i === active) + '"><span class="gs-type">' + r.type + '</span><span class="gs-main"><span class="gs-label">' + esc(r.label) + '</span>' + (r.sub ? ' <span class="gs-sub">' + esc(r.sub) + "</span>" : "") + '</span><span class="gs-lg">' + r.L + "</span></li>";
    }).join("") : '<li class="gs-none">No matches</li>';
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  function close() { if (list) { list.hidden = true; input.setAttribute("aria-expanded", "false"); } active = -1; }
  function mark() {
    list.querySelectorAll("li[data-i]").forEach(function (li) { var on = +li.dataset.i === active; li.classList.toggle("on", on); li.setAttribute("aria-selected", on); if (on) li.scrollIntoView({ block: "nearest" }); });
  }

  function mount() {
    var top = document.querySelector("header.top");
    if (!top || document.getElementById("gsearch")) return;
    box = document.createElement("div");
    box.className = "gsearch";
    box.id = "gsearch";
    box.innerHTML = '<input id="gsearchIn" type="search" placeholder="Search team, player, date" aria-label="Search teams, players or game dates" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="gsearchList" aria-autocomplete="list">'
      + '<ul id="gsearchList" class="gsearch-list" role="listbox" hidden></ul>';
    top.insertAdjacentElement("afterend", box);
    place();
    window.addEventListener("resize", place);
    input = box.querySelector("input");
    list = box.querySelector("ul");
    input.addEventListener("input", render);
    input.addEventListener("focus", function () { if (input.value.trim()) render(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (list.hidden) render();
        if (!results.length) return;
        e.preventDefault();
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
        mark();
      } else if (e.key === "Enter") {
        if (list.hidden) render();
        if (results.length) { e.preventDefault(); open(results[active >= 0 ? active : 0]); input.blur(); }
      } else if (e.key === "Escape") { close(); input.blur(); }
    });
    list.addEventListener("mousedown", function (e) { e.preventDefault(); }); // keep focus so the tap lands
    list.addEventListener("click", function (e) {
      var li = e.target.closest("li[data-i]");
      if (li) open(results[+li.dataset.i]);
    });
    document.addEventListener("click", function (e) { if (!box.contains(e.target)) close(); });
  }
  // v25.2.8: on wider screens the search sits in the top bar, between the Live chip and Refresh.
  // On phones (<=720px) it keeps its own full-width line under the header.
  var mq = window.matchMedia("(max-width: 720px)");
  function place() {
    if (!box) return;
    var top = document.querySelector("header.top");
    var ds = document.getElementById("dataStatus");
    if (!mq.matches && ds) {
      var rb = document.getElementById("refreshBtn");
      if (box.parentNode !== ds || (rb && box.nextElementSibling !== rb)) { if (rb) ds.insertBefore(box, rb); else ds.appendChild(box); }
      box.classList.add("in-bar");
    } else if (top && box.previousElementSibling !== top) {
      top.insertAdjacentElement("afterend", box);
      box.classList.remove("in-bar");
    } else if (top) box.classList.remove("in-bar");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  window.EdgeLineSearch = { search: search, place: place };
})();
