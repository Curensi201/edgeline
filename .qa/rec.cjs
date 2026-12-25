
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 390, height: 900 } });
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(3000);
  console.log(await p.evaluate(() => { const t = document.getElementById("app").innerText; const i = t.indexOf("TRACK RECORD"); return t.slice(i, i + 160).replace(/\n+/g, " | ") + "\nLOCK: " + /LOCK/.test(t); }));
  await b.close();
})();
