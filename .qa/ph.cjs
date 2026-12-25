
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 390, height: 900 } });
  await p.goto("file:///workspace/edgeline-home/index.html#/NBA/proof");
  await p.waitForTimeout(2000);
  console.log(await p.evaluate(() => [...document.querySelectorAll("a.pf-rowlink")].slice(0,3).map(a => a.outerHTML.slice(0, 260)).join("\n")));
  await b.close();
})();
