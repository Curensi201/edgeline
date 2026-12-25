
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const [base, w] of [["http://127.0.0.1:8761/index.html", 390], ["http://127.0.0.1:8762/index.html", 390], ["http://127.0.0.1:8762/index.html", 1280]]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto(base + "#/today"); await p.waitForTimeout(2500);
  console.log(base, w, await p.evaluate(() => {
    const out = [];
    document.querySelectorAll(".today .gr").forEach(r => {
      const rr = r.getBoundingClientRect();
      r.querySelectorAll("*").forEach(c => { const cr = c.getBoundingClientRect(); if (cr.width && (cr.right > rr.right + 0.5 || cr.left < rr.left - 0.5)) out.push((c.className||c.tagName) + " right " + cr.right.toFixed(1) + " row " + rr.right.toFixed(1)); });
    });
    const na = [];
    const wk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (wk.nextNode()) if (/N\/A/.test(wk.currentNode.nodeValue)) { const e = wk.currentNode.parentElement; na.push(e.tagName + "." + e.className + " vis=" + (e.offsetParent !== null) + " '" + wk.currentNode.nodeValue.trim().slice(0,60) + "'"); }
    return "clip:" + JSON.stringify(out.slice(0, 5)) + " NA:" + JSON.stringify(na);
  }));
  await p.close();
  }
  await b.close();
})();
