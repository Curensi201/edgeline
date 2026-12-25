
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
const base = process.argv[2];
const routes = ["", "#/today", "#/NBA/odds", "#/NFL/odds", "#/NHL/odds", "#/MLB/odds", "#/NBA/picks", "#/NBA/proppicks", "#/NBA/props", "#/NBA/proof", "#/NBA/standings", "#/NBA/rankings", "#/NBA/advanced", "#/NBA/trends", "#/NBA/records", "#/NBA/brief", "#/sources", "#/NBA/team/2",
  "#/NBA/game/401910174/matchup", "#/NBA/game/401910174/prediction", "#/NBA/game/401910174/injuries", "#/NBA/game/401910174/movement", "#/NHL/game/401892983/matchup", "#/NFL/game/401873128/matchup"];
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const width of [390, 1280]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    let errs = [];
    p.on("console", m => { if (m.type()==="error") errs.push(m.text().slice(0,140)); });
    p.on("pageerror", e => errs.push("PAGEERROR " + String(e).slice(0,200)));
    p.on("response", r => { if (r.status() >= 400 && !/supabase/.test(r.url())) errs.push(r.status() + " " + r.url().slice(-80)); });
    for (const rt of routes) {
      errs = [];
      const views = rt.endsWith("/odds") ? ["cards", "list", "signals"] : [null];
      for (const v of views) {
        if (v) await p.evaluate((v) => { try { localStorage.setItem("edgeline.gamesView.v1", v); } catch (e) {} }, v).catch(()=>{});
        await p.goto(base + rt); await p.reload(); await p.waitForTimeout(1800);
        const info = await p.evaluate(() => {
          const bad = [];
          document.querySelectorAll("#app *, #scoreStrip *").forEach(el => {
            if (el.offsetParent === null) return;
            const cs = getComputedStyle(el);
            if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX === "visible" && el.clientWidth > 0 && !el.closest(".dates, .subnav, .scroll, .strip, .stripin")) bad.push((el.className && el.className.toString().slice(0,30)) + " " + el.scrollWidth + ">" + el.clientWidth + " '" + (el.textContent||"").trim().slice(0,40) + "'");
          });
          const t = document.getElementById("app").innerText;
          return { docW: document.documentElement.scrollWidth, bad: bad.slice(0, 6), wrong: /Something went wrong/.test(t), ell: (t.match(/…/g)||[]).length, na: (t.match(/N\/A/g)||[]).length };
        });
        console.log(width, rt || "(home)", v || "", JSON.stringify(info), errs.length ? JSON.stringify([...new Set(errs)]) : "");
      }
    }
    await p.close();
  }
  await b.close();
})();
