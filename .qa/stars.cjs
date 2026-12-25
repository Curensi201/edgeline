
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(3000);
  const rows = await p.evaluate(() => {
    const D = window.DataLayer, out = [];
    for (const L of ["NBA", "NFL", "NHL", "MLB"]) {
      let gs = []; try { gs = D.getGames(L) || []; } catch (e) {}
      for (const g of gs) {
        if (g.state !== "pre") continue;
        let a; try { a = window.__an ? null : null; } catch (e) {}
      }
    }
    return out;
  });
  // gather homepage star texts with links
  const home = await p.evaluate(() => {
    const out = [];
    document.querySelectorAll("#app a[href*='/game/'], #app .hero").forEach(el => {
      const href = el.getAttribute("href") || (el.querySelector("a") || {}).href || "";
      const stars = [...el.querySelectorAll(".stars, .st, .s")].map(s => (s.textContent.match(/★/g) || []).length + "/" + s.querySelectorAll(".off").length).join(",");
      if (stars) out.push(href.replace(/^.*#/, "") + " :: " + el.innerText.replace(/\s+/g, " ").slice(0, 110) + " :: " + stars);
    });
    return out;
  });
  console.log(home.join("\n"));
  await b.close();
})();
