
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("file:///workspace/edgeline-home/index.html#/NBA/odds");
  await p.waitForTimeout(2000);
  const out = await p.evaluate(() => {
    const rows = [];
    for (const L of ["NFL","NBA","NHL"]) for (const {g,a,p} of App.allPicks(L)) {
      rows.push([L, g.date, a.ta.abbr+"@"+a.th.abbr, p.market, p.side, p.line, p.odds, p.stars, p.baseStars, p.noEdge, +(p.prob-p.implied).toFixed(4), p.score && +p.score.toFixed(3), "pa="+a.pr.projAway+" ph="+a.pr.projHome, "sh="+g.odds.spreadHome, "tot="+g.odds.total, (p.playerDepth&&p.playerDepth.ratingDelta), (p.publicBets&&p.publicBets.ratingDelta), p.pros && p.pros[0] && p.pros[0].note].join(" | "));
    }
    return rows;
  });
  console.log(out.join("\n"));
  await b.close();
})();
