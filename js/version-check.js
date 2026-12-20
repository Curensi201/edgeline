// v17c: keep the app itself up to date (Home Screen web apps can hold on to old files).
// Checks version.json (never cached). If the published version differs from this page's
// EDGELINE_VERSION, reload with a cache-busting query so the new index.html and assets load.
// Also re-fetches the official record file fresh. Safe offline and from file:// (failures are skipped).
(function () {
  var CHECK_EVERY = 2 * 60 * 1000;   // automatic checks at most once per 2 minutes
  var LOOP_GUARD = 10 * 60 * 1000;   // after a reload, don't reload again for 10 minutes if still mismatched
  var lastCheck = 0;

  function ss(get, key, val) {
    try { if (get) return sessionStorage.getItem(key); sessionStorage.setItem(key, val); } catch (e) { return null; }
  }

  function fetchVersion() {
    if (typeof fetch !== "function" || location.protocol === "file:") return Promise.resolve(null);
    try {
      return fetch("version.json?t=" + Date.now(), { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { return j && j.v ? String(j.v) : null; })
        .catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  // Resolves true if a reload was started.
  function check(force) {
    var now = Date.now();
    if (!force && now - lastCheck < CHECK_EVERY) return Promise.resolve(false);
    lastCheck = now;
    return fetchVersion().then(function (v) {
      var mine = window.EDGELINE_VERSION;
      if (!v || !mine || v === mine) return false;
      var guard = ss(true, "edgeline.reloadGuard");
      if (guard) {
        var parts = guard.split("|");
        if (parts[0] === v && now - Number(parts[1]) < LOOP_GUARD) return false;
      }
      ss(false, "edgeline.reloadGuard", v + "|" + now);
      location.replace(location.pathname + "?r=" + now + location.hash);
      return true;
    }).catch(function () { return false; });
  }

  // Re-fetch the official record file with a cache-busting query, then re-render.
  function reloadRecord() {
    return new Promise(function (resolve) {
      try {
        var s = document.createElement("script");
        s.src = "data/real/live-record.js?t=" + Date.now();
        s.onload = function () { resolve(true); };
        s.onerror = function () { resolve(false); };
        document.head.appendChild(s);
      } catch (e) { resolve(false); }
    });
  }

  function rerender() {
    try { if (window.App && window.App.render) { var y = window.scrollY; window.App.render(); window.scrollTo(0, y); } } catch (e) {}
  }

  // Refresh button: newer app version -> reload into it; otherwise refresh the record and the data.
  function onRefresh(L) {
    return check(true).then(function (reloading) {
      if (reloading) return;
      return reloadRecord().then(function () {
        rerender();
        if (window.AutoUpdate) window.AutoUpdate.refreshNow(L);
      });
    }).catch(function () {});
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    check(false).then(function (reloading) {
      if (!reloading) reloadRecord().then(function (ok) { if (ok) rerender(); });
    });
  });

  window.EdgeLineVersion = { check: check, reloadRecord: reloadRecord, onRefresh: onRefresh };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { check(false); });
  else check(false);
})();
