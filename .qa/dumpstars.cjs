
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
const fs = require("fs");
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await b.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const src = fs.readFileSync("/workspace/edgeline-home/js/app.js", "utf8");
  let hit = 0;
  await p.route("**/js/app.js*", async (route) => {
    hit++;
    const body = src.replace("window.App = { render, capture,", "window.__an = analyze; window.App = { render, capture,");
    await route.fulfill({ status: 200, contentType: "application/javascript", body });
  });
  p.on("pageerror", e => console.log("ERR", String(e)));
  await p.goto("http://127.0.0.1:8761/index.html#/today"); await p.waitForTimeout(3000);
  console.log("hit", hit, await p.evaluate(() => typeof window.__an));
  console.log(await p.evaluate(() => {
    const D = window.DataLayer; const out = ["D=" + typeof D + " games=" + (D && D.getGames ? (D.getGames("NBA")||[]).length : "?")];
    for (const L of ["NBA", "NFL", "NHL", "MLB"]) {
      let gs = []; try { gs = ((D.getLeague(L) || {}).games || []); } catch (e) { continue; }
      for (const g of gs) { out.push(L + " " + g.state + " " + g.date);
        if (g.state === "post") continue;
        const a = window.__an(L, g); if (!a || !a.picks) continue;
        for (const q of a.picks) {
          const pd = q.playerDepth || {}, pb = q.publicBets || {};
          out.push([L, g.away.abbr + "@" + g.home.abbr, q.market, q.side, q.line, "stars=" + q.stars, "base=" + q.baseStars, "pdD=" + pd.ratingDelta, "pdBase=" + pd.baseStars, "pdFin=" + pd.finalStars, "pbApplied=" + pb.appliedDelta, "pbD=" + pb.ratingDelta, "pbBefore=" + pb.starsBeforePublic, "noEdge=" + !!q.noEdge, "lean=" + q.leanStars].join(" "));
        }
      }
    }
    return out.join("\n");
  }));
  await b.close();
})();
