
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(3000);
  console.log(await p.evaluate(() => document.querySelector(".hero .stars").outerHTML));
  const ids = await p.evaluate(() => [...new Set([...document.querySelectorAll("#app a[href*='/game/']")].map(a => a.getAttribute("href").split("/game/")[1].split("/")[0]))]);
  const cards = await p.evaluate(() => { const o = {}; document.querySelectorAll("#app a.gc").forEach(a => { o[a.getAttribute("href").split("/game/")[1].split("/")[0]] = a.innerText.replace(/\s+/g, " "); }); return o; });
  for (const id of ids) {
    await p.goto("http://127.0.0.1:8761/index.html#/NBA/game/" + id + "/matchup"); await p.waitForTimeout(900);
    const t = await p.evaluate(() => {
      const f = (el) => { let n = 0; for (const node of el.childNodes) { if (node.nodeType === 3) n += (node.nodeValue.match(/★/g) || []).length; } el.querySelectorAll("*").forEach(c => { if (!c.classList.contains("off") && ![...c.querySelectorAll(".off")].length && c.children.length === 0 && !c.closest(".off")) {} }); return n; };
      const out = [];
      document.querySelectorAll("#app .stars").forEach(s => { if (s.closest(".today")) return; const par = s.parentElement.parentElement; out.push(par.innerText.replace(/\s+/g, " ").slice(0, 90) + " [" + s.outerHTML.replace(/class="[^"]*"/g, "").slice(0, 80) + "]"); });
      return out.slice(0, 4).join("\n    ");
    });
    console.log(id, "CARD:", (cards[id] || "").slice(-60));
    console.log("    " + t);
  }
  await b.close();
})();
