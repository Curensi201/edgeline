
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 390, height: 900 } });
  const errs = []; p.on("pageerror", e => errs.push(String(e)));
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(3000);
  console.log(await p.evaluate(() => {
    const out = [];
    const rec = document.querySelector(".today .trc"); if (rec) out.push("RECORD: " + rec.innerText.replace(/\n+/g, " | "));
    const hero = document.querySelector(".today .hero"); out.push("HERO: " + (hero ? hero.innerText.replace(/\n+/g, " | ") : "(hidden)"));
    document.querySelectorAll(".today .tp").forEach(t => out.push("TOP: " + t.innerText.replace(/\n+/g, " | ")));
    document.querySelectorAll(".today .trap .tr, .today .tr").forEach(t => out.push("TW: " + t.innerText.replace(/\n+/g, " | ")));
    document.querySelectorAll(".today .bz").forEach(t => out.push("BUZZ: " + t.innerText.replace(/\n+/g, " | ") + " -> " + t.getAttribute("href")));
    return out.join("\n");
  }));
  console.log("errs", errs);
  await b.close();
})();
