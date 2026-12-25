
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("file:///workspace/edgeline-home/index.html"); await p.waitForTimeout(2000);
  console.log(await p.evaluate(() => { const e = document.querySelector(".sigprev"); if (!e) return "none"; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.display + " " + JSON.stringify(r) + " " + e.innerHTML.length + " parent=" + e.parentElement.className; }));
  console.log(await p.evaluate(() => [...document.querySelectorAll(".cols .main > *")].map(x => x.className + ":" + Math.round(x.getBoundingClientRect().height)).join(", ") + " || side: " + [...document.querySelectorAll(".cols .side > *")].map(x => x.className + ":" + Math.round(x.getBoundingClientRect().height)).join(", ")));
  await b.close();
})();
