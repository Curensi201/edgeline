
  // ======================= v23.4: TODAY HUB (homepage) =======================
  // Cross-sport front page built from the approved v4 mockup. Real data only; a section with nothing
  // real to show is left out. Picks come from the same analyze()/bestPick() the rest of the app uses.
  const PTZ = "America/Los_Angeles";
  const ptKey = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: PTZ });
  const ptDay = (iso) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", timeZone: PTZ }) + " " + new Date(iso).toLocaleDateString("en-US", { month: "numeric", day: "numeric", timeZone: PTZ });
  const ptTime = (iso) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: PTZ }) + " PT";
  const ptClock = (iso) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: PTZ });
  const nick = (t) => (t && (t.short || (t.name || "").split(" ").pop())) || "";
  const starsT = (n) => "★".repeat(Math.max(0, n)) + '<span class="off">' + "★".repeat(Math.max(0, 5 - n)) + "</span>";
  const isRec = (p) => !!p && p.stars >= 4 && !p.noEdge && p.prob != null && p.implied != null && gapNum(p) > 0;
  const trackerPick = (L, gid, p) => { const R = window.ProofUI ? window.ProofUI.getRecord() : null; if (!R || !R.picks) return null; return R.picks.find((r) => r.L === L && String(r.gid) === String(gid) && r.market === p.market && r.side === p.side) || null; };
  const isLockPick = (L, g, p) => { const r = trackerPick(L, g.id, p); return !!(r && r.isLock); };
  const gHref = (L, g, tab) => "#/" + L + "/game/" + g.id + "/" + (tab || "matchup");
  const teamLogoT = (t) => t && t.logo ? '<img src="' + esc(t.logo) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : "";
  // Think Twice: flag when the spread and our projected margin differ by at least this many points.
  const TW_GAP = { NFL: 3, NBA: 4, NHL: 1, MLB: 1.5 };
  function slateDay() { // today's Pacific date if any game is today, else the next date with games
    const todayK = ptKey(new Date().toISOString()); const keys = new Set();
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) if (!isPast(L, g)) keys.add(ptKey(g.date));
    if (keys.has(todayK)) return todayK;
    const nx = [...keys].filter((k) => k >= todayK).sort()[0];
    return nx || todayK;
  }
  function slateGames(dayK, includeLive) {
    const out = [];
    for (const L of LEAGUES) for (const g of ((D.getLeague(L) || {}).games || [])) {
      if (isPast(L, g)) continue;
      if (ptKey(g.date) !== dayK && !(includeLive && g.state === "in")) continue;
      const a = analyze(L, g); if (!a) continue;
      out.push({ L, g, a, best: g.state === "pre" ? bestPick(a) : null });
    }
    return out.sort((x, y) => (x.g.state === "in" ? 0 : 1) - (y.g.state === "in" ? 0 : 1) || x.g.date.localeCompare(y.g.date) || LEAGUES.indexOf(x.L) - LEAGUES.indexOf(y.L));
  }
  const valOf = (p) => p && p.prob != null && p.implied != null ? gapNum(p) : -99;
  function rankRec(rows) {
    const rec = [];
    for (const r of rows) { if (r.g.state !== "pre" || !r.a.picks) continue; for (const p of r.a.picks) if (isRec(p)) rec.push(Object.assign({}, r, { p })); }
    // one entry per game: its best recommended pick
    const byGame = {};
    for (const r of rec) { const k = r.L + "|" + r.g.id; const o = byGame[k]; if (!o || r.p.stars > o.p.stars || (r.p.stars === o.p.stars && valOf(r.p) > valOf(o.p))) byGame[k] = r; }
    return Object.values(byGame).sort((x, y) => y.p.stars - x.p.stars || valOf(y.p) - valOf(x.p) || (y.p.score || 0) - (x.p.score || 0) || x.g.date.localeCompare(y.g.date));
  }
  function projSentence(L, g, p, a) {
    const pr = a.pr; if (!pr || pr.projAway == null || pr.projHome == null) return "";
    const u = UNITW(L);
    if (p.market === "total") {
      const t = rTot(pr), d = r1n(t - p.line);
      if (Math.abs(d) < 0.05) return "Our projected score is " + f1(t) + " " + u + ", right on the " + p.line + " line.";
      return "Our projected score is " + f1(t) + " " + u + ", about " + Math.abs(d) + (d > 0 ? " more" : " fewer") + " than the " + p.line + " line.";
    }
    const m = rMar(pr);
    const who = Math.abs(m) < 0.5 ? "We project a nearly even game" : "We project " + nick(m > 0 ? a.th : a.ta) + " to win by about " + Math.abs(m);
    if (p.market === "moneyline") return who + ".";
    const t = p.side === "home" ? a.th : a.ta;
    const lineTxt = p.line > 0 ? nick(t) + " get " + p.line + " points" : p.line < 0 ? nick(t) + " have to win by more than " + Math.abs(p.line) : "the line is a pick'em";
    return who + ", and " + lineTxt + ".";
  }
  function heroReason(L, g, p, a) {
    const proj = (p.pros || []).find((f) => /projected score/i.test(f.label || ""));
    let s = proj ? proj.note : projSentence(L, g, p, a);
    const extra = (p.pros || []).find((f) => f !== proj && !/line movement|moved/i.test((f.label || "") + " " + (f.note || "")));
    if (extra && extra.note) { const n = extra.note.replace(/\.$/, ""); s = s.replace(/\.$/, "") + ". " + n.charAt(0).toUpperCase() + n.slice(1) + "."; }
    return s;
  }
  // Alive trends that support this pick's side.
  function supportTrends(L, g, a, p) {
    if (!window.TrendsUI) return [];
    let ms = []; try { ms = window.TrendsUI.matchGame(L, g, a) || []; } catch (e) { ms = []; }
    const opp = (s) => s === "home" ? "away" : "home";
    return ms.filter((t) => {
      const side = t.team === g.home.abbr ? "home" : t.team === g.away.abbr ? "away" : null; if (!side) return false;
      if (p.market === "total") return t.market === "OU" && t.dir === p.side;
      if (p.market === "spread") return t.market === "ATS" && ((side === p.side && t.dir === "cover") || (side === opp(p.side) && t.dir === "fail"));
      if (p.market === "moneyline") return t.market === "SU" && ((side === p.side && t.dir === "win") || (side === opp(p.side) && t.dir === "loss"));
      return false;
    });
  }
  const trendShort = (L, t) => {
    const mkt = t.market === "OU" ? (t.dir === "over" ? "Over" : "Under") : (t.market === "ATS" ? (L === "NHL" ? "puck line" : L === "MLB" ? "run line" : "against the spread") : "straight up");
    if (t.market === "OU") return t.team + " games went " + (t.dir === "over" ? t.w + "-" + t.l : t.l + "-" + t.w) + " to the " + mkt + " " + t.label + " (since " + t.since + ")";
    return t.team + " " + t.rec + " " + mkt + " " + t.label + " (since " + t.since + ")";
  };
  function thinkTwice(rows) {
    const out = [];
    for (const r of rows) {
      const { L, g, a } = r; if (g.state !== "pre") continue;
      const o = g.odds; if (!o || o.spreadHome == null || !a.pr || a.pr.projHome == null) continue;
      const lineH = -o.spreadHome, projH = rMar(a.pr), gap = lineH - projH;
      if (Math.abs(gap) < (TW_GAP[L] || 3)) continue;
      // skip games where we recommend the spread ourselves
      if ((a.picks || []).some((p) => p.market === "spread" && isRec(p))) continue;
      // the team the line rates too high: home if gap > 0
      const hiSide = gap > 0 ? "home" : "away", hi = hiSide === "home" ? a.th : a.ta, lo = hiSide === "home" ? a.ta : a.th;
      const hiLine = hiSide === "home" ? o.spreadHome : -o.spreadHome;
      const hiProj = hiSide === "home" ? projH : -projH, loProj = -hiProj;
      const about = (x) => Math.abs(x) < 0.5 ? null : Math.round(Math.abs(x));
      let head, line;
      if (hiLine > 0) {
        head = nick(hi) + " +" + hiLine + " looks too generous";
        line = nick(lo) + (loProj > 0.5 ? " are favored by " + hiLine + ". We have them winning by about " + about(loProj) + "." : loProj < -0.5 ? " are favored by " + hiLine + ". We have " + nick(hi) + " winning by about " + about(hiProj) + "." : " are favored by " + hiLine + ". We see a close to even game.");
      } else if (hiLine < 0) {
        head = nick(hi) + " " + hiLine + " asks for a lot";
        line = nick(hi) + (hiProj > 0.5 ? " are favored by " + Math.abs(hiLine) + ". We have them winning by about " + about(hiProj) + "." : hiProj < -0.5 ? " are favored by " + Math.abs(hiLine) + ". We have " + nick(lo) + " winning by about " + about(loProj) + "." : " are favored by " + Math.abs(hiLine) + ". We see a close to even game.");
      } else {
        head = nick(lo) + " looks underrated at pick'em";
        line = "The line is a pick'em. We have " + nick(lo) + " winning by about " + about(loProj) + ".";
      }
      out.push({ L, g, a, gap: Math.abs(gap), head, line });
    }
    return out.sort((x, y) => y.gap - x.gap).slice(0, 3);
  }
  function buzzItems(rows) {
    const out = [];
    for (const r of rows) {
      const { L, g, a } = r; if (g.state !== "pre" || !a.depth || !a.depth.available) continue;
      const moved = (a.picks || []).filter((p) => p.playerDepth && p.playerDepth.ratingDelta && p.playerDepth.finalStars != null && p.playerDepth.baseStars != null && p.playerDepth.finalStars !== p.playerDepth.baseStars);
      if (!moved.length) continue;
      // the game's headline pick if the depth layer moved it, else the moved pick with the most stars
      const bp = bestPick(a);
      const p = moved.find((x) => bp && x.market === bp.market && x.side === bp.side) || moved.slice().sort((x, y) => Math.max(y.stars, y.playerDepth.baseStars) - Math.max(x.stars, x.playerDepth.baseStars))[0];
      const pd = p.playerDepth, up = pd.finalStars > pd.baseStars;
      const ko = (sd) => ((a.depth[sd] && a.depth[sd].keyOut) || []);
      let pool = [];
      if (p.market === "total") pool = ko("away").concat(ko("home"));
      else {
        // spread/moneyline: the players missing from the team the depth moved against
        const favSide = a.depth.homeEdge > 0 ? "home" : "away", dogSide = favSide === "home" ? "away" : "home";
        pool = ko(dogSide).length ? ko(dogSide) : ko(favSide);
      }
      const starsOut = pool.filter((k) => k.isStar);
      const names = (starsOut.length ? starsOut : pool.slice(0, 2)).map((k) => k.name);
      if (!names.length) continue;
      const teams = [...new Set((starsOut.length ? starsOut : pool.slice(0, 2)).map((k) => pool === ko("away") ? a.ta.abbr : pool === ko("home") ? a.th.abbr : (ko("away").includes(k) ? a.ta.abbr : a.th.abbr)))];
      const teamTxt = p.market === "total" ? (teams.length === 1 ? " for " + nick(teams[0] === a.ta.abbr ? a.ta : a.th) : "") : " for " + nick(teams[0] === a.ta.abbr ? a.ta : a.th);
      const who = names.length === 1 ? names[0] : names.slice(0, 2).join(" and ") + (names.length > 2 ? " and others" : "");
      const bet = p.market === "total" ? a.ta.abbr + " @ " + a.th.abbr + " " + (p.side === "over" ? "Over " : "Under ") + p.line
        : p.market === "moneyline" ? nick(p.side === "home" ? a.th : a.ta) + " moneyline" + (p.side === "home" ? " against " + nick(a.ta) : " at " + nick(a.th))
        : a.ta.abbr + " @ " + a.th.abbr + " " + pickLabel(L, g, p, a);
      out.push({ L, g, a, p, up, from: pd.baseStars, to: pd.finalStars, who, plural: names.length > 1, teamTxt, bet, rec: isRec(p) || pd.baseStars >= 4 });
    }
    return out.sort((x, y) => (y.rec - x.rec) || Math.max(y.from, y.to) - Math.max(x.from, x.to) || x.g.date.localeCompare(y.g.date)).slice(0, 5);
  }
  function todayStrip(rows, dayK) {
    const live = rows.filter((r) => r.g.state === "in"), up = rows.filter((r) => r.g.state !== "in");
    const all = live.concat(up); if (!all.length) return "";
    const lgs = [...new Set(all.map((r) => r.L))];
    const card = ({ L, g }) => {
      const lv = g.state === "in";
      const tm = (s) => '<div class="r">' + teamLogoT(g[s]) + "<b>" + esc(g[s].abbr) + "</b>" + (lv && g[s].score != null ? "<em>" + esc(String(g[s].score)) + "</em>" : "") + "</div>";
      return '<a class="sc" href="' + gHref(L, g, lv ? "plays" : "matchup") + '"><div class="d' + (lv ? " f" : "") + '">' + (lv ? '<i class="livedot"></i>LIVE · ' : "") + L + " · " + ptTime(g.date) + "</div>" + tm("away") + tm("home") + "</a>";
    };
    return '<div class="stripwrap"><div class="sl"><span>' + (live.length ? "Live & upcoming" : "Upcoming") + " · " + ptDay(dayK + "T20:00:00Z") + "</span><b>" + all.length + " game" + (all.length === 1 ? "" : "s") + (lgs.length === 1 ? " · " + lgs[0] : "") + " · times PT</b></div><div class=\"strip\">" + all.map(card).join("") + "</div></div>";
  }
  function todayRecord() {
    const R = window.ProofUI ? window.ProofUI.getRecord() : null; if (!R) return "";
    const o = R.recommended.overall || {};
    const per = LEAGUES.map((L) => { const x = R.recommended.byLeague && R.recommended.byLeague[L]; if (!x || !x.graded) return ""; return "<span><b>" + L + "</b> " + x.w + "-" + x.l + (x.p ? "-" + x.p : "") + "</span>"; }).filter(Boolean).join("");
    const dCls = (o.units || 0) < 0 ? " neg" : "";
    return '<a class="trec" href="#/proof" aria-label="Track record, open the Proof page"><div class="tr1"><span class="k">Track record</span><span class="v">' + (o.w || 0) + "-" + (o.l || 0) + "-" + (o.p || 0) + '</span><span class="wl" title="Wins-Losses-Pushes">W-L-P</span>' + (o.graded ? '<span class="d' + dCls + '">' + window.ProofUI.dollars(o.units) + "</span>" : "") + '<span class="go">See all ›</span></div>'
      + (per ? '<div class="tr2">' + per + "<span>Recommended picks · all sports</span></div>" : "") + "</a>";
  }
  function todayHero(h) {
    if (!h) return "";
    const { L, g, a, p } = h, lock = isLockPick(L, g, p);
    const tm = (s) => { const t = s === "home" ? a.th : a.ta; return "<div>" + teamLogoT(t) + esc(nick(t)) + " <small>" + esc(gRec(g, s, t)) + "</small></div>"; };
    const lab = pickLabel(L, g, p, a);
    const pr = a.pr;
    const lineTxt = p.market === "total" ? (p.side === "over" ? "o" : "u") + p.line : p.market === "moneyline" ? (p.side === "home" ? a.th : a.ta).abbr + " ML" : pickLabel(L, g, p, a);
    return '<a class="hero" href="' + gHref(L, g, "prediction") + '">'
      + teamLogoT(p.market !== "total" && p.side === "away" ? a.ta : a.th).replace("<img ", '<img class="bg1" ') + teamLogoT(a.ta).replace("<img ", '<img class="bg2" ')
      + '<div class="hk"><div class="k">Pick of the day' + (lock ? ' <span class="locktag">Lock</span>' : "") + '</div><div class="dt">' + L + " · " + ptDay(g.date) + " · " + ptTime(g.date) + "</div></div>"
      + '<div class="hrow"><div class="ht">' + tm("away") + tm("home") + "</div>"
      + '<div class="hb"><div class="b">' + esc(lab) + (p.odds != null ? " <small>(" + odds(p.odds) + ")</small>" : "") + '</div><div class="stars">' + starsT(p.stars) + '<span class="rt">' + RATING(p) + (VERDICT(p) ? " · " + VERDICT(p) : "") + "</span></div></div></div>"
      + '<div class="why">' + esc(heroReason(L, g, p, a)) + "</div>"
      + (pr && pr.projAway != null ? '<div class="proj"><div><small>Our projected score</small><b>' + esc(a.ta.abbr) + " " + f1(pr.projAway) + " · " + esc(a.th.abbr) + " " + f1(pr.projHome) + '</b></div><div><small>Line</small><b>' + esc(lineTxt) + "</b></div></div>" : "")
      + "</a>";
  }
  function todayTops(list) {
    if (!list.length) return "";
    return '<div class="sec"><h2>' + "Top picks" + '</h2><span>Recommended · 4★+</span></div><div class="tops">' + list.map(({ L, g, a, p }) => {
      const tr = supportTrends(L, g, a, p)[0];
      return '<a class="tp" href="' + gHref(L, g, "prediction") + '"><div class="lg">' + teamLogoT(a.ta) + teamLogoT(a.th) + '</div><div class="m"><div class="g">' + esc(a.ta.abbr) + " @ " + esc(a.th.abbr) + " · " + L + " · " + ptTime(g.date) + (isLockPick(L, g, p) ? ' · <b class="locktag">Lock</b>' : "") + '</div><div class="p">' + esc(pickLabel(L, g, p, a)) + (p.odds != null ? " <small>(" + odds(p.odds) + ")</small>" : "") + '</div><div class="w">' + esc(projSentence(L, g, p, a)) + "</div>"
        + (tr ? '<div class="ttr"><span class="tk">Trend</span>' + esc(trendShort(L, tr)) + "</div>" : "") + '</div><div class="s"><div class="st">' + starsT(p.stars) + "</div><small>" + esc(VERDICT(p) || RATING(p)) + "</small></div></a>";
    }).join("") + "</div>";
  }
  function todayThink(tw) {
    if (!tw.length) return "";
    return '<div class="sec tt"><h2>Think Twice</h2><span>Lines worth a second look</span></div><div class="trap">' + tw.map((t) => '<a class="tr" href="' + gHref(t.L, t.g, "matchup") + '"><div class="ic">?</div><div class="tb"><div class="g">' + esc(t.a.ta.abbr) + " @ " + esc(t.a.th.abbr) + " · " + t.L + " · " + ptTime(t.g.date) + '</div><div class="th">' + esc(t.head) + "</div><p>" + esc(t.line) + ' <span class="cue">See why ›</span></p></div></a>').join("") + "</div>";
  }
  function todayBuzz(bz) {
    if (!bz.length) return "";
    return '<div class="sec"><h2>The Buzz</h2><span>Injuries that moved our stars</span></div><div class="buzz">' + bz.map((b) => '<a class="bz" href="' + gHref(b.L, b.g, "injuries") + '"><span class="ic2' + (b.up ? " up" : "") + '">' + (b.up ? "↑" : "↓") + "</span><p><b>" + esc(b.who) + (b.plural ? " are out" : " is out") + "</b>" + esc(b.teamTxt) + ", so we " + (b.up ? "raised " : "dropped ") + esc(b.bet) + ' <span class="ch' + (b.up ? " up" : "") + '">' + b.from + "★ → " + b.to + '★</span></p><span class="lk" aria-hidden="true">›</span></a>').join("") + "</div>";
  }
  const GVKEY = "edgeline.gamesView.v1";
  function gamesView() {
    try { const s = localStorage.getItem(GVKEY); if (s === "cards" || s === "list" || s === "signals") return s; } catch (e) {}
    return window.matchMedia && window.matchMedia("(max-width:600px)").matches ? "list" : "cards";
  }
  function todayList(rows) {
    return '<div class="gl"><div class="gh"><span>Time PT</span><span>Game</span><span>Our best side</span><span style="text-align:right">Stars</span></div>' + rows.map(({ L, g, a, best }) => {
      const hi = isRec(best);
      const live = g.state === "in";
      const t = live ? '<i class="livedot"></i>Live' : ptClock(g.date);
      const side = live ? (g.away.score != null ? esc(g.away.abbr) + " " + esc(String(g.away.score)) + " – " + esc(g.home.abbr) + " " + esc(String(g.home.score)) : "In progress") : best ? esc(pickLabel(L, g, best, a)) : "";
      return '<a class="gr ' + (hi ? "hi" : "lo") + '" href="' + gHref(L, g, "matchup") + '"><span class="t">' + t + '</span><span class="g">' + teamLogoT(a.ta) + esc(a.ta.abbr) + "<span>@</span>" + teamLogoT(a.th) + esc(a.th.abbr) + '</span><span class="b">' + side + '</span><span class="s">' + (!live && best ? starsT(best.stars) : "") + "</span></a>";
    }).join("") + "</div>";
  }
  function todayCards(rows) {
    return '<div class="gcards">' + rows.map(({ L, g, a, best }) => {
      const live = g.state === "in", hi = isRec(best);
      const tm = (s) => { const t = s === "home" ? a.th : a.ta; return '<div class="gg"' + tcStyle(L, t) + '><div class="t">' + teamLogoT(t) + "<b>" + esc(t.name) + "</b><small>" + esc(gRec(g, s, t)) + "</small></div>" + (live && g[s].score != null ? '<div class="sc live-sc">' + esc(String(g[s].score)) + "</div>" : "") + "</div>"; };
      const pk = live ? '<div class="gp"><span class="lbl">Live</span><b>' + esc(g.statusText || "In progress") + "</b></div>" : best ? '<div class="gp' + (hi ? "" : " lo") + '"><span class="lbl">Our pick</span><b>' + esc(pickLabel(L, g, best, a)) + "</b> " + (best.odds != null ? '<span class="muted">(' + odds(best.odds) + ")</span> " : "") + '<span class="st">' + starsT(best.stars) + '</span><span class="rt">' + RATING(best) + "</span></div>" : "";
      return '<a class="gc" href="' + gHref(L, g, "matchup") + '"><div class="gc-top"><span class="gd">' + ptDay(g.date) + '</span><span class="gt">' + (live ? '<i class="livedot"></i>LIVE' : ptTime(g.date)) + '</span><span class="mb">' + L + " · Matchup ›</span></div>" + tm("away") + tm("home") + pk + '<div class="pad"></div></a>';
    }).join("") + "</div>";
  }
  function signalsList(rows, tw) {
    const items = [];
    for (const r of rows) {
      if (r.g.state !== "pre") continue;
      let ms = []; try { ms = window.TrendsUI ? window.TrendsUI.matchGame(r.L, r.g, r.a) || [] : []; } catch (e) {}
      const flag = (tw || []).find((t) => t.L === r.L && String(t.g.id) === String(r.g.id));
      if (!ms.length && !flag) continue;
      items.push({ r, ms, flag });
    }
    if (!items.length) return '<div class="sigp"><div class="empty">No current trends or Think Twice flags for these games.</div></div>';
    return '<div class="sigp">' + items.map(({ r, ms, flag }) => {
      const { L, g, a, best } = r, hi = isRec(best);
      return '<a class="sg" href="' + gHref(L, g, "matchup") + '"><div class="r1"><span class="g">' + teamLogoT(a.ta) + esc(a.ta.abbr) + " @ " + teamLogoT(a.th) + esc(a.th.abbr) + '<span class="tm">' + L + " · " + ptTime(g.date) + '</span></span>' + (best ? '<span class="pk' + (hi ? "" : " lo") + '"><b>' + esc(pickLabel(L, g, best, a)) + '</b> <span class="st">' + starsT(best.stars) + "</span></span>" : "") + "</div>"
        + ms.slice(0, 3).map((t) => '<div class="tl"><span class="tk">Trend</span>' + esc(trendShort(L, t)) + "</div>").join("")
        + (flag ? '<div class="tw"><span>Think Twice</span><b>' + esc(flag.head) + "</b> · " + esc(flag.line) + "</div>" : "") + "</a>";
    }).join("") + "</div>";
  }
  function todayFinals() {
    const hasScore = (v) => v != null && v !== "" && isFinite(Number(v));
    const all = [];
    for (const L of LEAGUES) {
      const lg = D.getLeague(L); if (!lg) continue;
      const R0 = window.ProofUI ? window.ProofUI.getRecord() : null;
      const graded = {};
      for (const r of ((R0 && R0.picks) || [])) if (r.L === L && r.result && r.result !== "V" && r.homeScore != null && r.awayScore != null) graded[String(r.gid)] = r;
      const seen = new Set();
      for (const g of (lg.games || [])) {
        if (/CANCEL|POSTPONE/i.test(g.statusText || "")) continue;
        if (srcState(g) === "post" && hasScore(g.home.score) && hasScore(g.away.score)) { all.push({ L, g }); seen.add(String(g.id)); }
        else if (graded[String(g.id)] && !seen.has(String(g.id))) { const r = graded[String(g.id)]; const o = Object.assign({}, g, { home: Object.assign({}, g.home), away: Object.assign({}, g.away) }); o.home.score = r.homeScore; o.away.score = r.awayScore; all.push({ L, g: o }); }
      }
    }
    if (!all.length) return "";
    const lastK = all.map((x) => ptKey(x.g.date)).sort().pop();
    const list = all.filter((x) => ptKey(x.g.date) === lastK).sort((x, y) => y.g.date.localeCompare(x.g.date));
    const card = ({ L, g }) => {
      const picks = finalPicksFor(L, g.id); const r = picks[0];
      const hs = Number(g.home.score), as = Number(g.away.score);
      const lg = D.getLeague(L);
      const row = (s) => { const t = (lg.teams && lg.teams[g[s].id]) || g[s]; const won = s === "home" ? hs > as : as > hs; return '<div class="r' + (won ? " w" : "") + '">' + teamLogoT(t) + "<b>" + esc(g[s].abbr) + "</b><em>" + esc(String(g[s].score)) + "</em></div>"; };
      const resWord = r ? (r.result === "W" ? "Win" : r.result === "L" ? "Loss" : r.result === "P" ? "Push" : "Waiting") : "";
      return '<a class="fn" href="' + gHref(L, g, "plays") + '"><div class="d">' + L + " · Final</div>" + row("away") + row("home") + (r ? '<div class="pk">Our pick ' + esc(window.ProofUI.plainPick(r)) + ' <b class="' + esc(r.result) + '">' + resWord + "</b></div>" : "") + "</a>";
    };
    return '<div class="sec"><h2>Final</h2><span>' + ptDay(list[0].g.date) + '</span></div><div class="fins">' + list.map(card).join("") + "</div>";
  }
  function viewToday() {
    const dayK = slateDay();
    const rows = slateGames(dayK, true);
    const rec = rankRec(rows);
    const hero = rec[0] || null;
    const tops = rec.slice(1, 4);
    const tw = thinkTwice(rows);
    const bz = buzzItems(rows);
    const view = gamesView();
    const lgs = [...new Set(rows.map((r) => r.L))];
    let h = '<div class="today"><div class="wrap">';
    h += todayStrip(rows, dayK);
    h += todayRecord();
    h += '<div class="cols"><div class="main">';
    h += todayHero(hero);
    h += todayTops(tops);
    h += '<div class="sigslot desk">' + "</div>";
    h += '</div><div class="side">';
    h += todayThink(tw);
    h += todayBuzz(bz);
    h += "</div></div>";
    if (rows.length) {
      h += '<div class="sec"><h2>Games</h2><span>' + (lgs.length === 1 ? lgs[0] + " · " : "") + ptDay(dayK + "T20:00:00Z") + " · " + rows.length + " game" + (rows.length === 1 ? "" : "s") + "</span></div>";
      h += '<div class="seg" id="tgSeg" role="group" aria-label="Games layout">' + [["cards", "Cards"], ["list", "List"], ["signals", "Signals"]].map(([k, n]) => '<button type="button" data-k="' + k + '" class="' + (view === k ? "on" : "") + '">' + n + "</button>").join("") + "</div>";
      h += view === "list" ? todayList(rows) : view === "signals" ? signalsList(rows, tw) : todayCards(rows);
    }
    h += todayFinals();
    h += '<div class="ft">Every pick is tracked in public, wins and losses. No pick is guaranteed. 21+.</div>';
    return h + "</div></div>";
  }
