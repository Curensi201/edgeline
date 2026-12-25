
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
const filled = (el) => { const all = (el.textContent.match(/★/g) || []).length; const off = [...el.querySelectorAll(".off")].reduce((n, o) => n + (o.textContent.match(/★/g) || []).length, 0); return (all - off) + "★"; };
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(3000);
  const home = await p.evaluate(() => {
    const f = (el) => { const all = (el.textContent.match(/★/g) || []).length; const off = [...el.querySelectorAll(".off")].reduce((n, o) => n + (o.textContent.match(/★/g) || []).length, 0); return (all - off); };
    const out = [];
    document.querySelectorAll("#app a[href*='/game/'], #app .hero").forEach(el => {
      let href = el.getAttribute("href") || ""; if (!href) { const x = el.querySelector("a[href*='/game/']"); href = x ? x.getAttribute("href") : ""; }
      const st = [...el.querySelectorAll(".stars, .st, .s")].filter(s => /★/.test(s.textContent)).map(f).join(",");
      const ch = [...el.querySelectorAll(".ch, .bzc, .chip")].map(c => c.textContent.trim()).join(",");
      out.push(href + " :: " + el.className + " :: " + el.innerText.replace(/\s+/g, " ").slice(0, 120) + " :: stars " + st + (ch ? " chip " + ch : ""));
    });
    return out;
  });
  console.log(home.join("\n"));
  await b.close();
})();
