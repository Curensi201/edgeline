
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 3 });
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(2500);
  console.log(await p.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const n = w.currentNode; if (/…/.test(n.nodeValue)) { const e = n.parentElement; out.push(e.tagName + "." + e.className + " '" + n.nodeValue.trim().slice(0, 80) + "' vis=" + (e.offsetParent !== null)); } }
    document.querySelectorAll("*").forEach(e => { const a = getComputedStyle(e, "::after").content, b = getComputedStyle(e, "::before").content; if (/…/.test(a + b)) out.push("pseudo " + e.className); if (getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1) out.push("textoverflow " + e.className + " " + e.textContent.trim().slice(0, 60)); });
    return out.join("\n");
  }));
  const row = await p.$(".gr");
  const rows = await p.$$(".today .gr");
  if (rows[1]) await rows[1].screenshot({ path: ".qa/row.png" });
  console.log("rows", rows.length);
  await b.close();
})();
