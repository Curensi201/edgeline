
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 390, height: 900 } });
  const errs = []; p.on("pageerror", e => errs.push(String(e)));
  await p.goto("file:///workspace/edgeline-home/index.html#/NBA/proof");
  await p.waitForTimeout(2000);
  const rows = await p.$$("a.pf-rowlink");
  const res = [];
  for (const i of [0, 5, rows.length-1]) {
    const href = await rows[i].getAttribute("href");
    await p.goto("file:///workspace/edgeline-home/index.html#/NBA/proof"); await p.waitForTimeout(800);
    const rr = await p.$$("a.pf-rowlink");
    await rr[i].scrollIntoViewIfNeeded(); await rr[i].click(); await p.waitForTimeout(1200);
    const txt = await p.evaluate(() => document.getElementById("app").innerText.slice(0, 160).replace(/\n/g, " | "));
    res.push([href, p.url().split("index.html")[1], txt]);
    // go back
  }
  // all tiers
  const counts = await p.evaluate(() => document.querySelectorAll("a.pf-rowlink").length);
  console.log(JSON.stringify({ n: rows.length, res, errs }, null, 1));
  await b.close();
})();
