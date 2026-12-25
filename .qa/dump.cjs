
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on("console", m => { if (m.type()==="error") errs.push(m.text()); }); p.on("pageerror", e => errs.push(String(e)));
  await p.goto("file:///workspace/edgeline-home/index.html#/NBA/odds");
  await p.waitForTimeout(2500);
  const out = await p.evaluate(() => {
    const res = [];
    for (const L of ["NFL","NBA","MLB","NHL"]) {
      const lg = DataLayer.getLeague(L);
      res.push([L, (lg.games||[]).length, (lg.games||[]).filter(g=>g.state==="pre").length, (lg.games||[]).filter(g=>g.state==="in").length]);
    }
    const all = App.allPicks("NBA");
    return {res, n: all.length, sample: all[0] && Object.keys(all[0]), p0: all[0]};
  });
  console.log(JSON.stringify(out).slice(0,3000), errs);
  await b.close();
})();
