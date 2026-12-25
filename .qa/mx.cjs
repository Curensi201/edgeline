
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const w of [390, 1280]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto("http://127.0.0.1:8761/index.html#/NBA/game/401910174/matchup"); await p.waitForTimeout(2500);
  console.log(w, await p.evaluate(() => { const h = document.querySelector(".mxhead"); return [...h.children].map(c => c.tagName + "." + c.className + " col=" + getComputedStyle(c).gridColumn + " row=" + getComputedStyle(c).gridRow).join("\n") + "\naccountsOn? " + (window.EdgeLineAccounts ? "" : ""); }));
  }
  await b.close();
})();
