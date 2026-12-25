
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const w of [390, 1280]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: w < 600 ? 2 : 1.5 });
    await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(2500);
    const el = await p.$(".today .trap");
    const box = await el.boundingBox();
    await p.screenshot({ path: ".qa/tw_" + w + ".png", clip: { x: 0, y: box.y - 40, width: w, height: box.height + 50 }, fullPage: true });
    const hero = await p.$(".today .hero"); const hb = await hero.boundingBox();
    await p.screenshot({ path: ".qa/hero_" + w + ".png", clip: { x: 0, y: hb.y - 5, width: w, height: hb.height + 10 }, fullPage: true });
    const bz = await p.$(".today .buzz"); const bb = await bz.boundingBox();
    await p.screenshot({ path: ".qa/bz_" + w + ".png", clip: { x: 0, y: bb.y - 40, width: w, height: bb.height + 50 }, fullPage: true });
    await p.close();
  }
  await b.close();
})();
