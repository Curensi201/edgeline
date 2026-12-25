
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const w of [390, 1280]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } });
    let errs = [];
    p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 100)); });
    p.on("pageerror", e => errs.push("PAGEERROR " + String(e).slice(0, 200)));
    for (const rt of ["#/today", "#/NBA/game/401910174/matchup", "#/NBA/game/401910173/matchup", "#/NBA/game/401910186/matchup", "#/NBA/proof"]) {
      errs = [];
      await p.goto("http://127.0.0.1:8761/index.html" + rt); await p.reload(); await p.waitForTimeout(2200);
      const info = await p.evaluate(() => {
        const bad = [];
        document.querySelectorAll("#app *").forEach(el => {
          if (el.offsetParent === null) return;
          const cs = getComputedStyle(el);
          if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX === "visible" && el.clientWidth > 0 && !el.closest(".dates, .subnav, .scroll, .strip, .stripin")) bad.push((el.className && el.className.toString().slice(0, 30)) + " " + el.scrollWidth + ">" + el.clientWidth);
        });
        const t = document.getElementById("app").innerText;
        return { docW: document.documentElement.scrollWidth, bad: bad.slice(0, 5), wrong: /Something went wrong/.test(t), ell: (t.match(/…/g) || []).length, na: (t.match(/N\/A/g) || []).length };
      });
      console.log(w, rt, JSON.stringify(info), JSON.stringify([...new Set(errs)]));
    }
    await p.close();
  }
  await b.close();
})();
