
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 3 });
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(2500);
  console.log(await p.evaluate(() => {
    const r = document.querySelectorAll(".today .gr")[2];
    const f = (e) => { const b = e.getBoundingClientRect(); const c = getComputedStyle(e); return (e.className || e.tagName) + " [" + b.left.toFixed(1) + "," + b.right.toFixed(1) + "] ov=" + c.overflow + " pad=" + c.paddingRight + " ls=" + c.letterSpacing; };
    let s = f(r) + "\n";
    let e = r.parentElement; for (let i = 0; i < 3 && e; i++) { s += f(e) + "\n"; e = e.parentElement; }
    r.querySelectorAll("*").forEach(c => { s += "  " + f(c) + "\n"; });
    r.scrollIntoView({ block: "center" });
    return s;
  }));
  await p.waitForTimeout(300);
  const box = await p.evaluate(() => { const r = document.querySelectorAll(".today .gr")[2]; const b = r.parentElement.getBoundingClientRect(); return { x: 0, y: b.top - 4, width: 390, height: b.height + 8 }; });
  await p.screenshot({ path: ".qa/row3.png", clip: box });
  await b.close();
})();
