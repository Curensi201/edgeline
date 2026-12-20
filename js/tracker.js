// ============================================================================
// PICK TRACKER  —  an honest track record, kept in this browser (localStorage).
// - Saves the model's Solid/Strong team picks (3+ stars, positive expected value) while the game is
//   still upcoming. The last version before kickoff is the one that counts; it is frozen at kickoff.
// - Grades a saved pick only from the real ESPN final score of that game.
// - Never invents results: picks that were not saved before kickoff are not in the record.
// v7: also keeps the line/price when the pick was FIRST made, the reasons listed on the pick, and the real
//     closing line (DraftKings close from ESPN's game summary) once the game is final, for closing-line value.
//     If ESPN has no closing line for a game, the pick says so; nothing is filled in.
// ============================================================================
(function (global) {
  const KEY = "edgeline.picks.v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } };
  const save = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
  const payout = (o) => o == null ? 100 / 110 : o < 0 ? 100 / -o : o / 100;
  const implied = (o) => o == null ? null : o < 0 ? -o / (-o + 100) : 100 / (o + 100);
  const num = (v) => { if (v == null || v === "") return null; const n = parseFloat(String(v).replace(/^[ou]/, "").replace("+", "")); return isNaN(n) ? null : n; };
  // list = [{ L, g, p, label }] from the app (g = game, p = model pick)
  function capture(list) {
    const db = load(); const now = Date.now(); let changed = false;
    for (const { L, g, p, label } of list) {
      if (g.state !== "pre" || new Date(g.date).getTime() <= now) continue;
      if (p.stars < 3 || p.noEdge || p.line === undefined) continue;
      if (isVoid({ market: p.market, line: p.line, L })) continue;
      const id = L + "|" + g.id + "|" + p.market; const old = db[id];
      if (old && old.result) continue;
      const nowIso = new Date().toISOString();
      const reasons = (p.pros || []).slice(0, 6).map((f) => ({ k: f.key, l: f.label }));
      const first = old && old.side === p.side && old.first ? old.first : { line: p.line, odds: p.odds ?? -110, at: nowIso };
      const rec = { id, L, gid: g.id, date: g.date, away: g.away.abbr, home: g.home.abbr, market: p.market, side: p.side, line: p.line, odds: p.odds ?? -110,
        conf: p.confidence, stars: p.stars, label, prob: p.prob, implied: p.implied, reasons, first, savedAt: old ? old.savedAt : nowIso, updatedAt: nowIso };
      const rk = (x) => (x.reasons || []).map((r) => r.k).join(",");
      if (!old || old.side !== rec.side || old.line !== rec.line || old.odds !== rec.odds || old.stars !== rec.stars || rk(old) !== rk(rec) || !old.first) { db[id] = rec; changed = true; }
    }
    // a pick that dropped below 3 stars before kickoff is removed (it is no longer a recommended pick)
    const live = new Set(list.filter((x) => x.p.stars >= 3 && !x.p.noEdge).map((x) => x.L + "|" + x.g.id + "|" + x.p.market));
    for (const x of list) { const id = x.L + "|" + x.g.id + "|" + x.p.market; if (db[id] && !db[id].result && !live.has(id) && x.g.state === "pre" && new Date(x.g.date).getTime() > now) { delete db[id]; changed = true; } }
    if (changed) save(db);
  }
  function gradeOne(r, hs, as) {
    const hm = hs - as; let res;
    if (r.market === "spread") { const m = (r.side === "home" ? hm : -hm) + r.line; res = m > 0 ? "W" : m < 0 ? "L" : "P"; }
    else if (r.market === "moneyline") { const m = r.side === "home" ? hm : -hm; res = m > 0 ? "W" : m < 0 ? "L" : "P"; }
    else { const t = hs + as; res = t === r.line ? "P" : (t > r.line) === (r.side === "over") ? "W" : "L"; }
    r.result = res; r.units = res === "W" ? Math.round(payout(r.odds) * 100) / 100 : res === "L" ? -1 : 0; r.final = r.away + " " + as + " – " + r.home + " " + hs; r.gradedAt = new Date().toISOString();
  }
  // games: { [L]: games[] } from the data layer. Grades any saved pick whose game is final.
  function grade(getGames) {
    const db = load(); let changed = false;
    for (const r of Object.values(db)) {
      if (r.result) continue;
      const g = (getGames(r.L) || []).find((x) => x.id === r.gid);
      if (g && g.state === "post" && g.home.score != null && g.away.score != null) { gradeOne(r, +g.home.score, +g.away.score); changed = true; }
    }
    if (changed) save(db);
    return changed;
  }
  // Real closing line for the picked side from ESPN's summary pickcenter (DraftKings "close"). null if not there.
  function closeFor(r, pc) {
    const p = pc && pc[0]; if (!p) return null;
    const ps = p.pointSpread, tot = p.total, ml = p.moneyline; let line = null, odds = null;
    if (r.market === "spread") { const s = r.side; line = num(ps?.[s]?.close?.line); odds = num(ps?.[s]?.close?.odds); if (line == null && p.spread != null) { line = s === "home" ? num(p.spread) : -num(p.spread); odds = num((s === "home" ? p.homeTeamOdds : p.awayTeamOdds)?.spreadOdds); } }
    else if (r.market === "moneyline") { odds = num(ml?.[r.side]?.close?.odds) ?? num((r.side === "home" ? p.homeTeamOdds : p.awayTeamOdds)?.moneyLine); }
    else { line = num(tot?.[r.side]?.close?.line) ?? num(p.overUnder); odds = num(tot?.[r.side]?.close?.odds) ?? num(r.side === "over" ? p.overOdds : p.underOdds); }
    if (r.market !== "moneyline" && line == null) return null;
    if (r.market === "moneyline" && odds == null) return null;
    return { line, odds, book: (p.provider && p.provider.name) || "ESPN", src: "ESPN game summary (closing line)" };
  }
  // After a game is final: one ESPN summary call per saved pick's game, to grade it (if the feed dropped it)
  // and to read the real closing line. Limited to a few calls per run (free API, be polite).
  async function lookupFinals(getGames, fetchJSON, max) {
    const db = load(); let n = 0, changed = false; const P = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", MLB: "baseball/mlb" };
    const byGame = {};
    for (const r of Object.values(db)) {
      if (r.result && r.closeChecked) continue;
      const g = (getGames(r.L) || []).find((x) => x.id === r.gid);
      const started = Date.now() - new Date(r.date).getTime();
      if (g ? g.state !== "post" : started < 6 * 3600e3) continue;
      if (r.lastLookup && Date.now() - new Date(r.lastLookup).getTime() < 2 * 3600e3) continue;
      (byGame[r.L + "|" + r.gid] = byGame[r.L + "|" + r.gid] || []).push(r);
    }
    for (const [k, recs] of Object.entries(byGame)) {
      if (n >= (max || 3)) break; n++;
      const [L, gid] = k.split("|"); const at = new Date().toISOString();
      recs.forEach((r) => { r.lastLookup = at; }); changed = true;
      try {
        const j = await fetchJSON("https://site.api.espn.com/apis/site/v2/sports/" + P[L] + "/summary?event=" + gid);
        const c = j && j.header && j.header.competitions && j.header.competitions[0];
        if (!(c && c.status && c.status.type && c.status.type.completed)) continue;
        const h = c.competitors.find((x) => x.homeAway === "home"), a = c.competitors.find((x) => x.homeAway === "away");
        for (const r of recs) {
          if (!r.result && h && a) gradeOne(r, +h.score, +a.score);
          r.close = closeFor(r, j.pickcenter); r.closeChecked = true; r.closeAt = at;
        }
      } catch (e) {}
    }
    if (changed) save(db);
    return changed;
  }
  // Closing-line value: did the market move toward our pick after we FIRST made it?
  // Spread/total: points gained vs the close. Moneyline (or same line): price, in percentage points of break-even.
  function clv(r) {
    if (!r.close) return null;
    const base = r.first || { line: r.line, odds: r.odds };
    let pts = null, kind = "pts";
    if (r.market === "spread" && r.close.line != null) pts = base.line - r.close.line;
    if (r.market === "total" && r.close.line != null) pts = r.side === "over" ? r.close.line - base.line : base.line - r.close.line;
    if (r.market === "moneyline" || pts === 0) { const a = implied(base.odds), b = implied(r.close.odds); if (a != null && b != null) { pts = Math.round((b - a) * 1000) / 10; kind = "price"; } }
    if (pts == null) return null;
    return { pts: Math.round(pts * 10) / 10, kind, beat: pts > 0, same: pts === 0, from: base };
  }
  // v7: v6 saved some NHL/MLB "puck line" picks using the moneyline number as the line (e.g. "PIT +142").
  // Those picks were never real bets, so they are voided: kept in storage, shown as voided, never counted.
  const isVoid = (r) => r.market === "spread" && r.line != null && Math.abs(r.line) > ((r.L === "NHL" || r.L === "MLB") ? 4 : 40);
  function summary(L) {
    const every = Object.values(load()).filter((r) => !L || r.L === L).sort((a, b) => b.date.localeCompare(a.date));
    const voided = every.filter(isVoid), all = every.filter((r) => !isVoid(r));
    const graded = all.filter((r) => r.result), pending = all.filter((r) => !r.result);
    const w = graded.filter((r) => r.result === "W").length, l = graded.filter((r) => r.result === "L").length, p = graded.filter((r) => r.result === "P").length;
    const units = Math.round(graded.reduce((s, r) => s + r.units, 0) * 100) / 100;
    const withClv = graded.map((r) => ({ r, c: clv(r) })).filter((x) => x.c);
    const clvSum = { n: withClv.length, beat: withClv.filter((x) => x.c.beat).length, same: withClv.filter((x) => x.c.same).length, missing: graded.filter((r) => r.closeChecked && !r.close).length, waiting: graded.filter((r) => !r.closeChecked).length };
    return { all, graded, pending, voided, w, l, p, units, clv: clvSum, first: all.length ? all.reduce((m, r) => r.savedAt < m ? r.savedAt : m, all[0].savedAt) : null };
  }
  // Report card: for each reason listed on a graded pick, how those picks did.
  function reasonCard(recs) {
    const out = {};
    for (const r of recs) { if (!r.result || !r.reasons) continue; for (const x of r.reasons) { const o = out[x.k] || (out[x.k] = { k: x.k, label: x.l, n: 0, w: 0, l: 0, p: 0, units: 0 }); o.n++; o[r.result === "W" ? "w" : r.result === "L" ? "l" : "p"]++; o.units += r.units || 0; } }
    return Object.values(out).map((o) => ({ ...o, units: Math.round(o.units * 100) / 100, pct: o.w + o.l ? o.w / (o.w + o.l) : null })).sort((a, b) => b.n - a.n);
  }
  function exportRows(L) {
    return summary(L).all.map((r) => { const c = clv(r); return { date: r.date, league: r.L, game: r.away + " @ " + r.home, pick: r.label, market: r.market, side: r.side, line: r.line, odds: r.odds, stars: r.stars,
      saved_at: r.savedAt, last_update_before_kickoff: r.updatedAt, first_line: r.first ? r.first.line : "", first_odds: r.first ? r.first.odds : "", close_line: r.close ? r.close.line : "", close_odds: r.close ? r.close.odds : "",
      clv: c ? c.pts + (c.kind === "price" ? " price pts" : " pts") : (r.closeChecked ? "close not available" : ""), result: r.result || "pending", units: r.result ? r.units : "", final_score: r.final || "", reasons: (r.reasons || []).map((x) => x.l).join("; ") }; });
  }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }
  const raw = () => load();
  global.Tracker = { isVoid, capture, grade, gradeMissing: lookupFinals, lookupFinals, summary, clv, reasonCard, exportRows, raw, clear, MIN_SAMPLE: 30, MIN_REPORT: 20 };
})(window);
