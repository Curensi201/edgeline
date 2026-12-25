
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const w of [1280, 390]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto("file:///workspace/edgeline-home/index.html"); await p.waitForTimeout(2000);
  console.log(w, await p.evaluate(() => {
    const out = [];
    const s = document.querySelector(".cols > .side"); if (s) { const c = getComputedStyle(s); out.push("side " + c.display + " pad " + c.padding + " bg " + c.backgroundColor); }
    const t = document.querySelector(".sg .r1 .tm"); if (t) { const c = getComputedStyle(t); out.push("tm " + c.display + " border " + c.borderLeft + " pad " + c.padding + " minH " + c.minHeight + " gap " + c.gap + " rect " + JSON.stringify(t.getBoundingClientRect())); }
    const g = document.querySelector(".sg .r1 .g"); if (g) out.push("g " + getComputedStyle(g).display + " " + JSON.stringify(g.getBoundingClientRect()));
    return out.join("\n");
  }));
  }
  await b.close();
})();
