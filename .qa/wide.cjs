
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  for (const rt of process.argv.slice(3)) {
  await p.goto(process.argv[2] + rt); await p.waitForTimeout(2000);
  console.log(rt, await p.evaluate(() => {
    const out = [];
    document.querySelectorAll("body *").forEach(el => { const r = el.getBoundingClientRect(); if (r.right > document.documentElement.clientWidth + 1 && r.width > 0 && getComputedStyle(el).position !== "fixed") out.push(el.tagName + "." + (el.className||"").toString().slice(0,40) + " right=" + Math.round(r.right) + " left=" + Math.round(r.left)); });
    const gr = document.querySelector(".today .gr");
    return JSON.stringify({ doc: document.documentElement.scrollWidth, out: out.slice(0, 8) });
  }));
  }
  const q = await b.newPage({ viewport: { width: 390, height: 900 } });
  await q.goto(process.argv[2]); await q.waitForTimeout(2000);
  console.log(await q.evaluate(() => { const gr = document.querySelector(".today .gr.hi"); return [...gr.children].map(c => c.className + " w=" + c.getBoundingClientRect().width.toFixed(1) + " sw=" + c.scrollWidth + " cw=" + c.clientWidth).join(" | ") + " row sw=" + gr.scrollWidth + " cw=" + gr.clientWidth + " cols=" + getComputedStyle(gr).gridTemplateColumns; }));
  await b.close();
})();
