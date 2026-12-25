
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
  await p.goto("http://127.0.0.1:8761/index.html#/NBA/game/401910173/prediction"); await p.waitForTimeout(2000);
  console.log(await p.evaluate(() => [...document.querySelectorAll("#app .stars")].slice(0, 5).map(s => s.parentElement.parentElement.innerText.replace(/\s+/g, " ").slice(0, 100) + " || " + s.outerHTML.slice(0, 160)).join("\n")));
  await p.screenshot({ path: ".qa/pred.png" });
  await b.close();
})();
