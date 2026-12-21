// v18: EdgeLine accounts (sign up, log in, log out, forgot password) on Supabase free tier.
// Talks to Supabase Auth and the profiles table with plain fetch (no library).
// While js/config.js has empty SUPABASE_URL / SUPABASE_ANON_KEY, this file does nothing and shows nothing.
// Nothing in the app is gated yet. Later, paid Locks can check EdgeLineAuth.getTier() === "pro".
(function () {
  "use strict";
  var cfg = window.EDGELINE_CONFIG || {};
  var URL_ = String(cfg.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  var KEY = String(cfg.SUPABASE_ANON_KEY || "").trim();
  var ON = !!(URL_ && KEY && typeof fetch === "function");
  var SKEY = "edgeline.session";
  var session = null;   // { access_token, refresh_token, expires_at, user }
  var tier = "free";
  var recovery = false; // true after opening a reset-password email link
  var listeners = [];

  function emit() { listeners.forEach(function (f) { try { f(); } catch (e) {} }); paintButton(); }
  function save() { try { if (session) localStorage.setItem(SKEY, JSON.stringify(session)); else localStorage.removeItem(SKEY); } catch (e) {} }
  function load() { try { return JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) { return null; } }

  function api(path, opts) {
    opts = opts || {};
    var h = { apikey: KEY, "Content-Type": "application/json" };
    // v19: publishable keys (sb_publishable_...) are not JWTs, so Authorization carries only the user's access token.
    if (opts.token) h.Authorization = "Bearer " + opts.token;
    if (opts.prefer) h.Prefer = opts.prefer;
    return fetch(URL_ + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) { var err = new Error(msgOf(j, r.status)); err.status = r.status; throw err; }
          return j;
        });
      }, function () { throw new Error("Could not reach the account server. Check your internet and try again."); });
  }
  function msgOf(j, status) {
    var m = (j && (j.msg || j.error_description || j.message || j.error)) || "";
    m = String(m);
    if (/invalid login credentials/i.test(m)) return "Wrong email or password.";
    if (/email not confirmed/i.test(m)) return "Please confirm your email first. Check your inbox for the link.";
    if (/already registered|already been registered/i.test(m)) return "That email already has an account. Log in instead.";
    if (/password should be at least/i.test(m)) return m.replace(/Password/i, "Password");
    if (/rate limit|too many/i.test(m) || status === 429) return "Too many tries. Wait a few minutes and try again.";
    if (/unable to validate email|invalid email/i.test(m)) return "That email address doesn't look right.";
    return m || "Something went wrong. Please try again.";
  }

  function setSession(j) {
    if (!j || !j.access_token) { session = null; tier = "free"; save(); return Promise.resolve(); }
    session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || (Math.floor(Date.now() / 1000) + (j.expires_in || 3600)), user: j.user || (session && session.user) || null };
    save();
    return loadTier();
  }
  function fresh() { // resolves a valid access token (refreshes if it expires within 60 s)
    if (!session) return Promise.resolve(null);
    if (session.expires_at - 60 > Date.now() / 1000) return Promise.resolve(session.access_token);
    return api("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh_token } })
      .then(function (j) { return setSession(j); })
      .then(function () { return session && session.access_token; })
      .catch(function (e) { if (e.status === 400 || e.status === 401) { session = null; tier = "free"; save(); emit(); } return null; });
  }
  function loadTier() {
    tier = "free";
    if (!session || !session.user) return Promise.resolve(tier);
    return fresh().then(function (tok) {
      if (!tok) return tier;
      return api("/rest/v1/profiles?select=tier&id=eq." + encodeURIComponent(session.user.id), { token: tok })
        .then(function (rows) { tier = rows && rows[0] && rows[0].tier === "pro" ? "pro" : "free"; return tier; })
        .catch(function () { return tier; });
    });
  }

  var Auth = {
    isConfigured: function () { return ON; },
    isLoggedIn: function () { return !!(ON && session && session.user); },
    getUser: function () { return ON && session ? session.user : null; },
    getTier: function () { return ON && session ? tier : "free"; },
    onChange: function (f) { if (typeof f === "function") listeners.push(f); },
    signUp: function (email, password) {
      return api("/auth/v1/signup", { method: "POST", body: { email: email, password: password } }).then(function (j) {
        if (j && j.access_token) return setSession(j).then(function () { emit(); return { signedIn: true }; });
        return { signedIn: false }; // email confirmation is on: user must click the link in the email
      });
    },
    signIn: function (email, password) {
      return api("/auth/v1/token?grant_type=password", { method: "POST", body: { email: email, password: password } })
        .then(function (j) { return setSession(j); }).then(function () { emit(); });
    },
    signOut: function () {
      var tok = session && session.access_token;
      session = null; tier = "free"; save(); emit();
      if (tok) api("/auth/v1/logout", { method: "POST", token: tok }).catch(function () {});
      return Promise.resolve();
    },
    resetPassword: function (email) {
      var back = location.protocol === "file:" ? "" : "?redirect_to=" + encodeURIComponent(location.origin + location.pathname);
      return api("/auth/v1/recover" + back, { method: "POST", body: { email: email } });
    },
    updatePassword: function (password) {
      return fresh().then(function (tok) {
        if (!tok) throw new Error("Your reset link has expired. Ask for a new one.");
        return api("/auth/v1/user", { method: "PUT", token: tok, body: { password: password } });
      }).then(function () { recovery = false; emit(); });
    }
  };
  // v21: helpers for My Teams, the Pro waitlist and the account panel.
  Auth.rest = function (path, opts) { // database call; uses the user's token when logged in, otherwise the public key only
    opts = opts || {};
    if (!session) return api(path, opts);
    return fresh().then(function (tok) { opts.token = tok || undefined; return api(path, opts); });
  };
  Auth.openModal = function (m) { if (ON) openModal(m || null); };
  Auth.closeModal = function () { if (ON) closeModal(); };
  window.EdgeLineAuth = Auth;
  if (!ON) return; // not set up: stay invisible

  // ---------- links from emails (confirm sign-up / reset password) come back with #access_token=... ----------
  function takeHashTokens() {
    var h = location.hash || "";
    if (h.indexOf("access_token=") < 0 && h.indexOf("error_description=") < 0) return Promise.resolve(false);
    var p = new URLSearchParams(h.replace(/^#/, ""));
    history.replaceState(null, "", location.pathname + location.search + "#/NFL/odds");
    if (p.get("error_description")) { startMsg = String(p.get("error_description")).replace(/\+/g, " "); return Promise.resolve(true); }
    recovery = p.get("type") === "recovery";
    return setSession({ access_token: p.get("access_token"), refresh_token: p.get("refresh_token"), expires_in: Number(p.get("expires_in")) || 3600 })
      .then(function () { return api("/auth/v1/user", { token: session.access_token }); })
      .then(function (u) { if (session) { session.user = u; save(); } return loadTier(); }).then(function () { return true; })
      .catch(function () { return true; });
  }
  var startMsg = "";

  // ---------- header button ----------
  var btn = null;
  function paintButton() {
    if (!btn) return;
    var inAcct = Auth.isLoggedIn();
    btn.textContent = inAcct ? "Account" : "Log in";
    btn.classList.toggle("on", inAcct);
    btn.setAttribute("aria-label", inAcct ? "Your account" : "Log in or sign up");
  }
  function placeButton() {
    var host = document.getElementById("dataStatus");
    if (!host) return;
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button"; btn.id = "acctBtn"; btn.className = "btn acctbtn";
      btn.onclick = function () { openModal(recovery ? "reset" : null); };
    }
    if (btn.parentNode !== host) host.appendChild(btn);
    paintButton();
  }

  // ---------- account window ----------
  var modal = null, mode = "login";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function build() {
    if (modal) return;
    modal = document.createElement("div");
    modal.className = "acct-back"; modal.hidden = true;
    modal.innerHTML = '<div class="acct-box" role="dialog" aria-modal="true" aria-labelledby="acctTitle"><button type="button" class="acct-x" aria-label="Close">✕</button><div class="acct-body"></div></div>';
    document.body.appendChild(modal);
    modal.addEventListener("click", function (e) { if (e.target === modal || e.target.classList.contains("acct-x")) closeModal(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !modal.hidden) closeModal(); });
  }
  function closeModal() { if (modal) modal.hidden = true; document.body.classList.remove("acct-open"); }
  function openModal(m) {
    build();
    mode = m || (Auth.isLoggedIn() ? "me" : "login");
    modal.hidden = false; document.body.classList.add("acct-open");
    draw(startMsg, startMsg ? "err" : ""); startMsg = "";
  }
  function tabs() {
    if (mode === "me" || mode === "reset") return "";
    return '<div class="acct-tabs" role="tablist"><button type="button" role="tab" data-m="login" class="' + (mode === "login" ? "on" : "") + '">Log in</button><button type="button" role="tab" data-m="signup" class="' + (mode === "signup" ? "on" : "") + '">Sign up</button></div>';
  }
  function draw(msg, kind) {
    var b = modal.querySelector(".acct-body"), h = "";
    if (mode === "me" && Auth.isLoggedIn()) {
      var u = Auth.getUser() || {};
      h = '<h2 id="acctTitle">Your account</h2><dl class="acct-info"><dt>Email</dt><dd>' + esc(u.email || "") + '</dd><dt>Plan</dt><dd><span class="acct-plan ' + (tier === "pro" ? "pro" : "") + '">' + (tier === "pro" ? "Pro" : "Free") + '</span></dd></dl><div id="acctExtra"></div><button type="button" class="btn acct-main" data-a="logout">Log out</button>';
    } else if (mode === "reset") {
      h = '<h2 id="acctTitle">Choose a new password</h2><form data-f="reset"><label>New password<input type="password" name="password" autocomplete="new-password" minlength="6" required></label><button type="submit" class="btn acct-main">Save password</button></form>';
    } else if (mode === "forgot") {
      h = '<h2 id="acctTitle">Reset your password</h2><p class="acct-sub">Enter your email and we\'ll send you a link to choose a new password.</p><form data-f="forgot"><label>Email<input type="email" name="email" autocomplete="email" required></label><button type="submit" class="btn acct-main">Send reset link</button></form><button type="button" class="acct-link" data-m="login">‹ Back to log in</button>';
    } else if (mode === "signup") {
      h = '<h2 id="acctTitle">Create your account</h2>' + tabs() + '<form data-f="signup"><label>Email<input type="email" name="email" autocomplete="email" required></label><label>Password<input type="password" name="password" autocomplete="new-password" minlength="6" required><small>At least 6 characters</small></label><button type="submit" class="btn acct-main">Sign up</button></form>';
    } else {
      mode = "login";
      h = '<h2 id="acctTitle">Log in</h2>' + tabs() + '<form data-f="login"><label>Email<input type="email" name="email" autocomplete="email" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label><button type="submit" class="btn acct-main">Log in</button></form><button type="button" class="acct-link" data-m="forgot">Forgot password?</button>';
    }
    b.innerHTML = h + '<p class="acct-msg' + (kind ? " " + kind : "") + '" role="status">' + esc(msg || "") + "</p>";
    b.querySelectorAll("[data-m]").forEach(function (x) { x.onclick = function () { mode = x.dataset.m; draw(); }; });
    var lo = b.querySelector('[data-a="logout"]'); if (lo) lo.onclick = function () { Auth.signOut().then(function () { mode = "login"; draw("You're logged out.", "ok"); }); };
    var f = b.querySelector("form"); if (f) f.onsubmit = submit;
    var first = b.querySelector("input"); if (first) try { first.focus(); } catch (e) {}
  }
  function submit(e) {
    e.preventDefault();
    var f = e.target, kind = f.dataset.f, email = (f.email && f.email.value.trim()) || "", pw = (f.password && f.password.value) || "";
    var go = f.querySelector('button[type="submit"]'); go.disabled = true;
    var p;
    if (kind === "login") p = Auth.signIn(email, pw).then(function () { mode = "me"; draw(); });
    else if (kind === "signup") p = Auth.signUp(email, pw).then(function (r) { if (r.signedIn) { mode = "me"; draw("Welcome to EdgeLine!", "ok"); } else { mode = "login"; draw("Almost done. Check your email for a link to confirm your account.", "ok"); } });
    else if (kind === "forgot") p = Auth.resetPassword(email).then(function () { draw("If that email has an account, a reset link is on its way.", "ok"); });
    else p = Auth.updatePassword(pw).then(function () { mode = "me"; draw("Your new password is saved.", "ok"); });
    p.catch(function (err) { go.disabled = false; var m = modal.querySelector(".acct-msg"); m.textContent = err.message; m.className = "acct-msg err"; });
  }

  function start() {
    placeButton();
    var host = document.getElementById("dataStatus");
    if (host && window.MutationObserver) new MutationObserver(placeButton).observe(host, { childList: true });
    takeHashTokens().then(function (fromEmail) {
      if (fromEmail) { emit(); if (window.App && window.App.render) window.App.render(); openModal(recovery ? "reset" : (Auth.isLoggedIn() ? "me" : "login")); return; }
      session = load();
      if (session) return fresh().then(function (tok) { if (tok && session && !session.user) return api("/auth/v1/user", { token: tok }).then(function (u) { session.user = u; save(); }); }).then(loadTier).then(emit, emit);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
