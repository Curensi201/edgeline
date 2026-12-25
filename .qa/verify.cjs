
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
const fs = require("fs");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const src = fs.readFileSync("/workspace/edgeline-home/js/app.js", "utf8");
  await p.route("**/js/app.js*", async (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: src.replace("window.App = { render, capture,", "window.__an = analyze; window.__best = bestPick; window.App = { render, capture,") }));
  const errs = []; p.on("pageerror", e => errs.push(String(e)));
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(3000);
  const data = await p.evaluate(() => {
    const D = window.DataLayer, games = {};
    for (const L of ["NBA", "NFL", "NHL", "MLB"]) for (const g of ((D.getLeague(L) || {}).games || [])) {
      if (g.state === "post") continue;
      const a = window.__an(L, g); if (!a) continue;
      const bp = window.__best(a);
      games[g.id] = { L, teams: g.away.abbr + "@" + g.home.abbr, best: bp ? bp.market + ":" + bp.side + " " + bp.stars : null, picks: (a.picks || []).map(q => ({ k: q.market + ":" + q.side, label: q.market === "total" ? (q.side === "over" ? "Over " : "Under ") + q.line : q.market === "moneyline" ? (q.side === "home" ? a.th : a.ta).abbr + " ML" : (q.side === "home" ? a.th : a.ta).abbr + " " + (q.line > 0 ? "+" : "") + q.line, stars: q.stars })) };
    }
    const f = (el) => { let n = 0; const walk = (node) => { if (node.nodeType === 3) n += (node.nodeValue.match(/★/g) || []).length; else if (node.nodeType === 1 && !node.classList.contains("off")) node.childNodes.forEach(walk); }; el.childNodes.forEach(walk); return n; };
    const shown = [];
    document.querySelectorAll("#app a[href*='/game/'], #app .hero").forEach(el => {
      const cls = el.className.split(" ")[0];
      if (cls === "sc" || cls === "fn") return;
      let href = el.getAttribute("href") || ""; if (!href) { const x = el.querySelector("a[href*='/game/']"); href = x ? x.getAttribute("href") : ""; }
      const id = (href.split("/game/")[1] || "").split("/")[0];
      const sts = [...el.querySelectorAll(".stars, .st, .s")].filter(s => /★/.test(s.textContent)).map(f);
      const chip = [...el.querySelectorAll(".ch, .bzc, .chip")].map(c => c.textContent.trim()).join(",");
      shown.push({ cls, id, text: el.innerText.replace(/\s+/g, " ").slice(0, 150), stars: sts, chip });
    });
    return { games, shown };
  });
  // list view stars
  const listStars = {};
  console.log("errs", errs);
  const rows = [];
  for (const s of data.shown) {
    const g = data.games[s.id];
    let expect = null, note = "";
    if (!g) { rows.push(s.cls + " " + s.id + " no game"); continue; }
    if (s.cls === "gc" || s.cls === "sg") { expect = g.best; }
    else if (s.cls === "bz") {
      const pk = g.picks.find(q => s.text.includes(q.label));
      expect = pk ? pk.k + " " + pk.stars : "?";
      const m = s.chip.match(/(\d)★ → (\d)★/); note = m ? " chip after " + m[2] + (pk && +m[2] === pk.stars ? " OK" : " MISMATCH") : "";
    } else {
      const pk = g.picks.find(q => s.text.includes(q.label)) || g.picks.find(q => q.label.replace(" ML", "") && s.text.includes(q.label.split(" ")[0]));
      expect = pk ? pk.k + " " + pk.stars : g.best;
    }
    const exp = expect ? +String(expect).split(" ").pop() : null;
    const ok = s.stars.every(x => x === exp);
    rows.push((ok ? "OK   " : "DIFF ") + s.cls.padEnd(5) + " " + g.L + " " + g.teams.padEnd(9) + " shown=" + s.stars.join("/") + " expected=" + expect + note + "  | " + s.text.slice(0, 70));
  }
  console.log(rows.join("\n"));
  await b.close();
})();
