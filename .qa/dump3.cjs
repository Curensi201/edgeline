
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("file:///workspace/edgeline-home/index.html#/NBA/odds");
  await p.waitForTimeout(2000);
  const out = await p.evaluate(() => {
    const rows = [];
    for (const L of ["NFL","NBA","NHL"]) for (const {g,a,p} of App.allPicks(L)) {
      const pd = p.playerDepth||{};
      if (!pd.ratingDelta) continue;
      const d = a.depth;
      const ko = (sd) => ((d && d[sd] && d[sd].keyOut) || []).map(k=>k.name+(k.isStar?"*":"")+"("+k.weight+")").join(", ");
      const ms = window.TrendsUI ? TrendsUI.matchGame(L,g,a).map(t=>t.team+" "+t.market+" "+t.dir+" "+t.label) : [];
      rows.push([L, g.date.slice(5,16), a.ta.abbr+"@"+a.th.abbr, p.market, p.side, p.line, p.baseStars+"->"+p.stars, "pd "+pd.ratingDelta+" pb "+((p.publicBets||{}).ratingDelta), pd.finalStars, "A:"+ko("away"), "H:"+ko("home"), "tot "+(d&&d.totalEdge)].join(" | "));
    }
    const tr=[];
    for (const L of ["NFL","NBA"]) for (const g of DataLayer.getLeague(L).games) { if (g.state!=="pre") continue; const ms = TrendsUI.matchGame(L,g,null); if (ms.length) tr.push(L+" "+g.away.abbr+"@"+g.home.abbr+": "+ms.map(t=>t.team+" "+t.market+" "+t.dir+" "+t.label+" | "+t.text).join(" ;; ")); }
    return rows.join("\n") + "\n=====TRENDS\n" + tr.join("\n");
  });
  console.log(out);
  await b.close();
})();
