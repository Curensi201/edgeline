
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright");
const [,, base, out, width, hash, full] = process.argv;
(async () => {
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: +width, height: 900 }, deviceScaleFactor: +width < 600 ? 2 : 1.5 });
  const errs = [];
  p.on("console", m => { if (m.type()==="error") errs.push(m.text()); });
  p.on("pageerror", e => errs.push("PAGEERROR " + String(e)));
  p.on("response", r => { if (r.status() >= 400) errs.push(r.status() + " " + r.url()); });
  await p.goto(base + (hash || ""));
  await p.waitForTimeout(3500);
  await p.screenshot({ path: out, fullPage: full !== "vp" });
  const info = await p.evaluate(() => {
    const bad = [];
    document.querySelectorAll("body *").forEach(el => {
      if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") return;
      const cs = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX === "visible" && el.clientWidth > 0 && !el.closest(".strip, .stripin, .dates, .subnav, .scroll")) bad.push((el.className && el.className.toString().slice(0,40)) + " " + el.scrollWidth + ">" + el.clientWidth + " " + (el.textContent||"").trim().slice(0,50));
    });
    return { overflow: bad.slice(0, 20), docW: document.documentElement.scrollWidth, txt: document.getElementById("app").innerText.slice(0, 200), ell: (document.body.innerText.match(/…|\.\.\./g)||[]).length, na: (document.body.innerText.match(/N\/A/g)||[]).length };
  });
  console.log(JSON.stringify({ errs, info }));
  await b.close();
})();
