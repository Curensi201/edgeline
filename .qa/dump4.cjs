
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("file:///workspace/edgeline-home/index.html#/NBA/odds");
  await p.waitForTimeout(2000);
  const out = await p.evaluate(() => {
    const rows = [];
    for (const L of ["NFL","NBA"]) for (const {g,a,p} of App.allPicks(L)) {
      if (p.stars>=4 && !p.noEdge) rows.push(L+" "+a.ta.abbr+"@"+a.th.abbr+" "+p.market+" "+p.side+"\n   pros: "+p.pros.map(x=>x.label+": "+x.note).join(" || "));
    }
    return rows.join("\n");
  });
  console.log(out);
  await b.close();
})();
