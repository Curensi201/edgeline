
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
const [,, v, w, hash] = process.argv;
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: +w, height: 900 }, deviceScaleFactor: +w < 600 ? 2 : 1.5 });
  await p.goto("http://127.0.0.1:8761/index.html");
  await p.evaluate((v) => { if (v === "-") localStorage.removeItem("edgeline.gamesView.v1"); else localStorage.setItem("edgeline.gamesView.v1", v); }, v);
  await p.goto("http://127.0.0.1:8761/index.html" + hash); await p.reload(); await p.waitForTimeout(2500);
  const on = await p.evaluate(() => [...document.querySelectorAll(".today .seg button.on, #gvSeg button.on")].map(b => b.textContent.trim()).join(","));
  console.log(v, w, hash, "selected:", on);
  const full = await p.screenshot({ fullPage: true });
  require("fs").writeFileSync(".qa/gv_" + v + "_" + w + ".png", full);
  await b.close();
})();
