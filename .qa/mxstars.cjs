
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(2500);
  const cards = await p.evaluate(() => { const f = (el) => { let n = 0; const walk = (node) => { if (node.nodeType === 3) n += (node.nodeValue.match(/★/g) || []).length; else if (node.nodeType === 1 && !node.classList.contains("off")) node.childNodes.forEach(walk); }; el.childNodes.forEach(walk); return n; }; const o = []; document.querySelectorAll("#app a.gc").forEach(a => { const s = [...a.querySelectorAll("*")].find(x => x.children.length === 0 && /★/.test(x.textContent) && x.parentElement.querySelector(".off")) ? [...a.querySelectorAll("*")].find(x => /★/.test(x.textContent) && x.querySelector(".off")) : null; o.push([a.getAttribute("href"), s ? f(s) : null, (a.innerText.match(/OUR PICK\s*\n?([^\n]+)/) || [])[1]]); }); return o; });
  for (const [href, st, pick] of cards) {
    const base = href.replace(/\/matchup$/, "");
    const res = [];
    for (const tab of ["matchup", "prediction"]) {
      await p.goto("http://127.0.0.1:8761/index.html" + base + "/" + tab); await p.waitForTimeout(800);
      res.push(tab + "=" + await p.evaluate(() => { const f = (el) => { let n = 0; const walk = (node) => { if (node.nodeType === 3) n += (node.nodeValue.match(/★/g) || []).length; else if (node.nodeType === 1 && !node.classList.contains("off")) node.childNodes.forEach(walk); }; el.childNodes.forEach(walk); return n; }; return [...document.querySelectorAll("#app .stars")].slice(0, 1).map(f).join(""); }));
    }
    console.log((pick || "").padEnd(20), "card=" + st, res.join(" "), res.every(r => +r.split("=")[1] === st) ? "OK" : "DIFF");
  }
  await b.close();
})();
