// v21: EdgeLine service worker. Caches the app shell; data files are always fetched from the network first
// so picks, scores and the record are never stale. Old caches are removed when the version changes.
var VERSION = "v25.2.1";
var CACHE = "edgeline-" + VERSION;
var SHELL = ["./", "./index.html", "./manifest.webmanifest", "./css/styles.css?v=25.2.1", "./icons/icon-192.png", "./icons/icon-512.png"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("edgeline-") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return; // live scores, accounts: leave alone
  var isData = url.pathname.indexOf("/data/") >= 0 || /version.json$/.test(url.pathname);
  if (isData || req.mode === "navigate") {
    // network first, fall back to the last saved copy when offline
    e.respondWith(fetch(req).then(function (r) { if (r && r.ok) { var cp = r.clone(); caches.open(CACHE).then(function (c) { c.put(req.mode === "navigate" ? "./index.html" : req, cp); }); } return r; })
      .catch(function () { return caches.match(req.mode === "navigate" ? "./index.html" : req); }));
    return;
  }
  // app files: cached copy first, refreshed in the background
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (r) { if (r && r.ok) { var cp = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, cp); }); } return r; }).catch(function () { return hit; });
    return hit || net;
  }));
});
