// ============================================================================
// TREND FINDER UI & UPCOMING-GAME MATCHER (v15)
// Reads window.EDGELINE_TRENDS (precomputed from real historical results).
// Informational only — never feeds into Model or stars.
// ============================================================================
(function (global) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const DIVS = {
    NFL: {
      BUF:"AFCE",MIA:"AFCE",NE:"AFCE",NYJ:"AFCE",
      BAL:"AFCN",CIN:"AFCN",CLE:"AFCN",PIT:"AFCN",
      HOU:"AFCS",IND:"AFCS",JAX:"AFCS",TEN:"AFCS",
      DEN:"AFCW",KC:"AFCW",LV:"AFCW",LAC:"AFCW",
      DAL:"NFCE",NYG:"NFCE",PHI:"NFCE",WSH:"NFCE",
      CHI:"NFCN",DET:"NFCN",GB:"NFCN",MIN:"NFCN",
      ATL:"NFCS",CAR:"NFCS",NO:"NFCS",TB:"NFCS",
      ARI:"NFCW",LAR:"NFCW",SF:"NFCW",SEA:"NFCW",
    },
    NBA: {
      BOS:"Atl",BKN:"Atl",NY:"Atl",PHI:"Atl",TOR:"Atl",
      CHI:"Cen",CLE:"Cen",DET:"Cen",IND:"Cen",MIL:"Cen",
      ATL:"SE",CHA:"SE",MIA:"SE",ORL:"SE",WSH:"SE",
      DEN:"NW",MIN:"NW",OKC:"NW",POR:"NW",UTAH:"NW",
      GS:"Pac",LAC:"Pac",LAL:"Pac",PHX:"Pac",SAC:"Pac",
      DAL:"SW",HOU:"SW",MEM:"SW",NO:"SW",SA:"SW",
    },
    NHL: {
      BOS:"Atl",BUF:"Atl",DET:"Atl",FLA:"Atl",MTL:"Atl",OTT:"Atl",TB:"Atl",TOR:"Atl",
      CAR:"Met",CBJ:"Met",NJ:"Met",NYI:"Met",NYR:"Met",PHI:"Met",PIT:"Met",WSH:"Met",
      CHI:"Cen",COL:"Cen",DAL:"Cen",MIN:"Cen",NSH:"Cen",STL:"Cen",UTA:"Cen",WPG:"Cen",
      ANA:"Pac",CGY:"Pac",EDM:"Pac",LA:"Pac",SEA:"Pac",SJ:"Pac",VAN:"Pac",VGK:"Pac",
    },
    MLB: {
      BAL:"ALE",BOS:"ALE",NYY:"ALE",TB:"ALE",TOR:"ALE",
      CHW:"ALC",CLE:"ALC",DET:"ALC",KC:"ALC",MIN:"ALC",
      ATH:"ALW",HOU:"ALW",LAA:"ALW",SEA:"ALW",TEX:"ALW",
      ATL:"NLE",MIA:"NLE",NYM:"NLE",PHI:"NLE",WSH:"NLE",
      CHC:"NLC",CIN:"NLC",MIL:"NLC",PIT:"NLC",STL:"NLC",
      ARI:"NLW",COL:"NLW",LAD:"NLW",SD:"NLW",SF:"NLW",
    },
  };
  const CONFS = {
    NBA: { Atl:"E",Cen:"E",SE:"E",NW:"W",Pac:"W",SW:"W" },
    NHL: { Atl:"E",Met:"E",Cen:"W",Pac:"W" },
  };
  const DIM_LABEL = {
    week: "Week of season",
    month: "Month",
    opponent: "Matchup",
    rest: "Rest & schedule",
    weekday: "Day of week",
    time: "Time of day",
    fav_dog: "Favorite / Dog",
    division: "Division",
    home_road: "Home / Road",
    prev: "After win / loss",
    weather: "Weather",
    venue: "Venue & altitude",
  };
  const MKT_LABEL = (L, m) => m === "SU" ? "Straight up" : m === "OU" ? "Over / Under" : (L === "NHL" ? "Puck line" : L === "MLB" ? "Run line" : "ATS");

  function etParts(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hour12: false
      }).formatToParts(d);
      const get = (t) => parts.find((p) => p.type === t)?.value;
      const m = Number(get("month"));
      const day = Number(get("day"));
      return {
        wd: get("weekday"),
        month: m,
        hourET: Number(get("hour")) % 24,
        ymd: get("year") + "-" + String(m).padStart(2, "0") + "-" + String(day).padStart(2, "0"),
      };
    } catch {
      return null;
    }
  }

  function daysBetween(d1, d2) {
    const a = Date.parse(d1 + "T12:00:00Z"), b = Date.parse(d2 + "T12:00:00Z");
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.round((b - a) / 86400000);
  }

  function getLeagueData(L) {
    return (global.EDGELINE_TRENDS && global.EDGELINE_TRENDS.leagues && global.EDGELINE_TRENDS.leagues[L]) || null;
  }

  // v24.4 standing rule: a trend shows only when it stands out: over 60% in its direction on at least 10 games.
  const stands = (t) => (t.n || 0) >= 10 && (t.pct == null || t.pct > 60);
  function matchGame(L, g, a) {
    const ld = getLeagueData(L);
    if (!ld || !ld.trends || !g) return [];
    const away = g.away && g.away.abbr, home = g.home && g.home.abbr;
    if (!away || !home) return [];
    const ep = etParts(g.date);
    const divMap = DIVS[L] || {};
    const divGame = !!(divMap[home] && divMap[home] === divMap[away]);
    const confMap = CONFS[L];
    const nonConf = !!(confMap && divMap[home] && divMap[away] && confMap[divMap[home]] !== confMap[divMap[away]]);
    const interleague = L === "MLB" && divMap[home] && divMap[away] && divMap[home].slice(0, 2) !== divMap[away].slice(0, 2);

    const o = g.odds || null;
    const spreadHome = o && o.spreadHome != null ? Number(o.spreadHome) : null;
    const mlHome = o && o.mlHome != null ? Number(o.mlHome) : null;
    const mlAway = o && o.mlAway != null ? Number(o.mlAway) : null;

    const tl = ld.teamLast || {};
    const lastH = tl[home], lastA = tl[away];
    // Only apply rest/prev from teamLast if this is the team's next scheduled game (no earlier game in snapshot)
    const allLgGames = (global.DataLayer && global.DataLayer.getLeague && (global.DataLayer.getLeague(L) || {}).games) || [];
    const hasEarlier = (abbr, lastObj) => {
      if (!g.date) return false;
      const tCur = Date.parse(g.date);
      const tLast = lastObj && lastObj.date ? Date.parse(lastObj.date + "T23:59:59Z") : 0;
      return allLgGames.some((og) => og.id !== g.id && og.date && Date.parse(og.date) < tCur && Date.parse(og.date) > tLast && ((og.home && og.home.abbr === abbr) || (og.away && og.away.abbr === abbr)));
    };
    const nextForH = !hasEarlier(home, lastH), nextForA = !hasEarlier(away, lastA);
    const restH = ep && lastH && lastH.date ? daysBetween(lastH.date, ep.ymd) : null;
    const restA = ep && lastA && lastA.date ? daysBetween(lastA.date, ep.ymd) : null;
    const thresh = L === "NFL" ? 14 : L === "NBA" ? 15 : L === "MLB" ? 5 : 3;

    const matches = [];
    for (const t of ld.trends) {
      if (t.team !== home && t.team !== away) continue;
      const isHome = t.team === home;
      const opp = isHome ? away : home;
      const m = t.match;
      if (!m) continue;
      let ok = false;

      if (m.dim === "week") {
        ok = L === "NFL" && g.week != null && Number(m.val) === Number(g.week);
      } else if (m.dim === "month" && ep) {
        if (L === "NFL") {
          const mk = (ep.month === 12 || ep.month === 1) ? "dec-jan" : String(ep.month);
          ok = String(m.val) === mk;
        } else {
          ok = Number(m.val) === ep.month;
        }
      } else if (m.dim === "weekday" && ep) {
        ok = m.val === ep.wd;
      } else if (m.dim === "time" && ep) {
        if (L === "NFL") {
          if (m.val === "night") ok = ep.hourET >= 19;
          else if (m.val === "early") ok = ep.hourET <= 14;
          else if (m.val === "late") ok = ep.hourET > 14 && ep.hourET < 19;
        } else if (L === "MLB") {
          ok = (m.val === "day" && ep.hourET < 17) || (m.val === "night" && ep.hourET >= 17);
        } else {
          ok = m.val === "day" && ep.hourET < 17;
        }
      } else if (m.dim === "division") {
        ok = (m.val === "div" && divGame) || (m.val === "nonconf" && nonConf) || (m.val === "interleague" && interleague);
      } else if (m.dim === "home_road") {
        ok = !g.neutral && ((isHome && m.val === "home") || (!isHome && m.val === "road"));
      } else if (m.dim === "fav_dog") {
        let isFav = null;
        const mySpread = spreadHome != null ? (isHome ? spreadHome : -spreadHome) : null;
        const myMl = isHome ? mlHome : mlAway;
        const oppMl = isHome ? mlAway : mlHome;
        if (L === "NFL" || L === "NBA") {
          if (mySpread != null && mySpread !== 0) isFav = mySpread < 0;
        } else if (myMl != null && oppMl != null && myMl !== oppMl) {
          isFav = myMl < oppMl;
        }
        if (isFav === true) {
          if (m.val === "fav") ok = true;
          else if (m.val === "hfav") ok = isHome && !g.neutral;
          else if (m.val === "rfav") ok = !isHome && !g.neutral;
          else if (m.val === "bigfav") ok = L === "NFL" && mySpread != null && mySpread <= -7;
        } else if (isFav === false) {
          if (m.val === "dog") ok = true;
          else if (m.val === "hdog") ok = isHome && !g.neutral;
          else if (m.val === "rdog") ok = !isHome && !g.neutral;
          else if (m.val === "bigdog") ok = L === "NFL" && mySpread != null && mySpread >= 7;
        }
      } else if (m.dim === "rest") {
        const myR = (isHome ? nextForH : nextForA) ? (isHome ? restH : restA) : null;
        const opR = (isHome ? nextForA : nextForH) ? (isHome ? restA : restH) : null;
        if (myR != null && myR > 0 && myR <= 21) {
          if (L === "NFL") {
            if (m.val === "bye") ok = myR >= 13;
            else if (m.val === "short") ok = myR <= 6;
            else if (m.val === "rest_adv") ok = opR != null && opR > 0 && opR <= 21 && (myR - opR >= 2);
          } else if (L === "NBA" || L === "NHL") {
            if (m.val === "b2b") ok = myR === 1;
            else if (m.val === "rested") ok = myR >= 3 && myR <= 6;
            else if (m.val === "rest_adv") ok = opR != null && opR > 0 && opR <= 21 && (myR - opR >= 2);
          } else if (L === "MLB") {
            if (m.val === "offday") ok = myR >= 2 && myR <= 4;
          }
        }
      } else if (m.dim === "prev") {
        const myLast = (isHome ? nextForH : nextForA) ? (isHome ? lastH : lastA) : null;
        const myR = (isHome ? nextForH : nextForA) ? (isHome ? restH : restA) : null;
        if (myLast && myR != null && myR > 0 && myR <= 21) {
          if (m.val === "after_win") ok = myLast.won === true;
          else if (m.val === "after_loss") ok = myLast.won === false;
          else if (m.val === "after_blowout_win") ok = myLast.margin >= thresh;
          else if (m.val === "after_blowout_loss") ok = myLast.margin <= -thresh;
        }
      } else if (m.dim === "venue") {
        if (m.val === "indoor") ok = !!(g.venue && g.venue.indoor === true);
        else if (m.val === "outdoor") ok = !!(g.venue && g.venue.indoor === false);
        else if (m.val === "altitude") ok = !isHome && !g.neutral && (((L === "NFL" || L === "NBA") && home === "DEN") || ((L === "NHL" || L === "MLB") && home === "COL"));
      } else if (m.dim === "weather" && a && a.wx && a.wx.src === "real" && !(g.venue && g.venue.indoor)) {
        if (m.val === "cold") ok = a.wx.temp != null && a.wx.temp <= 40;
        else if (m.val === "hot") ok = a.wx.temp != null && a.wx.temp >= 80;
        else if (m.val === "windy") ok = a.wx.gust != null && a.wx.gust >= 15;
      } else if (m.dim === "opponent") {
        ok = m.val === opp;
      }

      if (ok) matches.push(t);
    }

    // Deduplicate symmetric opponent trends (prefer the winning side or higher score)
    const dedup = [];
    const seenOpp = new Set();
    for (const t of matches) {
      if (t.dim === "opponent") {
        const pair = [t.team, t.val].sort().join("-") + "|" + t.market;
        if (seenOpp.has(pair)) continue;
        seenOpp.add(pair);
      }
      dedup.push(t);
    }
    return dedup.filter(stands); // v24.4: only trends that stand out (over 60% on 10+ games)
  }

  // v17: plain-words markers for current trends: this season's record and the last 5 times it came up.
  const SEASON_WORD = { NFL: "This season", NBA: "This season", NHL: "This season", MLB: "2026 season" };
  function recentPill(L, t) {
    let h = "";
    if (t.current && t.current.rec) {
      h += '<span class="tr-rec held" data-tip="' + (L === "MLB" ? "Record in the 2026 season, in this situation" : "Record this season, in this situation") + '">' + SEASON_WORD[L] + " " + esc(t.current.rec) + "</span>";
    }
    if (t.last5 && t.last5.rec && t.last5.n) {
      h += '<span class="tr-rec last" data-tip="Record the last ' + t.last5.n + ' times this situation came up">Last ' + t.last5.n + ": " + esc(t.last5.rec) + "</span>";
    }
    return h;
  }

  function trendCardHtml(L, t, teamLinkFn) {
    const isPos = t.dir === "win" || t.dir === "cover" || t.dir === "over";
    const mkt = MKT_LABEL(L, t.market);
    const dim = DIM_LABEL[t.dim] || t.dim;
    const tag = t.streak ? '<span class="tr-tag streak">Streak</span>' : '<span class="tr-tag">' + esc(dim) + "</span>";
    const spanTxt = t.since === t.through ? String(t.since) : (t.since + "–" + t.through);
    return '<article class="tr-card">'
      + '<div class="tr-top"><span class="tr-mkt">' + esc(mkt) + "</span>" + tag + recentPill(L, t) + '<span class="tr-span">' + esc(spanTxt) + "</span></div>"
      + '<p class="tr-txt">' + esc(t.text) + "</p>"
      + '<div class="tr-meta"><b class="tr-recnum ' + (isPos ? "up" : "down") + '">' + esc(t.rec) + "</b>"
      + '<span class="muted">' + t.n + " decided games</span>"
      + (teamLinkFn ? '<span class="tr-tm">' + teamLinkFn(L, t.team) + "</span>" : "")
      + "</div></article>";
  }

  function renderCardBadges(L, g, a) {
    if (!g || g.state === "post") return "";
    const ms = matchGame(L, g, a);
    if (!ms.length) return "";
    const top = ms.slice(0, 2);
    return '<div class="gc-trends">' + top.map((t) => {
      const mkt = t.market === "OU" ? (t.dir === "over" ? "Over" : "Under") : (t.market === "ATS" ? (L === "NHL" ? "Puck line" : L === "MLB" ? "Run line" : "ATS") : "SU");
      const short = t.market === "OU"
        ? (t.team + " games " + (t.dir === "over" ? t.w + "-" + t.l : t.l + "-" + t.w) + " to " + mkt + " " + t.label + " (since " + t.since + ")")
        : (t.team + " " + t.rec + " " + mkt + " " + t.label + " (since " + t.since + ")");
      return '<div class="gc-tr"><span class="gc-tr-k">Trend</span><span class="gc-tr-v">' + esc(short) + "</span></div>";
    }).join("") + "</div>";
  }

  // v24.2: redesigned "Trends that apply to this game" panel (approved mockup).
  const wl = (rec) => { const m = String(rec || "").match(/^(\d+)-(\d+)/); return m ? [+m[1], +m[2]] : null; };
  // record in the trend's own direction
  function dirRec(t) {
    if (t.market === "OU" && t.dir === "under") return t.l + "-" + t.w + (t.p ? "-" + t.p : "");
    return t.rec;
  }
  // current/last5 "hits" = times it went the trend's way; the stored rec is Over-Under / team W-L, so use hits.
  function recentDir(t, rec, obj) {
    if (obj && obj.hits != null) { const n = obj.decided != null ? obj.decided : obj.n; if (n != null) return [obj.hits, n - obj.hits]; }
    const x = wl(rec); if (!x) return null;
    if (t.market === "OU" && t.dir === "under") return [x[1], x[0]];
    if ((t.market === "SU" && t.dir === "loss") || (t.market === "ATS" && t.dir === "fail")) return [x[1], x[0]];
    return x;
  }
  const isCold = (t) => { const x = t.last5 && t.last5.n >= 5 ? recentDir(t, t.last5.rec, t.last5) : null; return !!x && x[0] <= 1 && x[0] + x[1] >= 5; };
  function trendSideWord(L, t) {
    if (t.market === "OU") return t.dir === "over" ? "Over" : "Under";
    if (t.market === "SU") return t.dir === "win" ? t.team + " to win" : t.team + " to lose";
    return t.team + (t.dir === "cover" ? " to cover" : " to miss the spread");
  }
  // does the trend agree with our pick in the matching market?
  function trendVsPick(L, g, a, t) {
    const picks = (a && a.picks) || [];
    let want = null, mk = null;
    if (t.market === "OU") { mk = "total"; want = t.dir; }
    else if (t.market === "SU") { mk = "moneyline"; }
    else { mk = "spread"; }
    const p = picks.find((x) => x.market === mk);
    if (!p) return null;
    let agrees;
    if (t.market === "OU") agrees = p.side === want;
    else {
      const teamSide = p.market === "moneyline" || p.market === "spread" ? p.side : null;
      const teamAbbr = teamSide === "home" ? g.home.abbr : g.away.abbr;
      const trendForTeam = t.market === "SU" ? t.dir === "win" : t.dir === "cover";
      agrees = (teamAbbr === t.team) === trendForTeam;
    }
    const lab = p.market === "total" ? (p.side === "over" ? "Over " : "Under ") + p.line : (p.side === "home" ? g.home.abbr : g.away.abbr) + (p.market === "spread" && p.line != null ? " " + (p.line > 0 ? "+" : "") + p.line : p.market === "moneyline" ? " ML" : "");
    return { agrees, lab, stars: p.stars };
  }
  function renderGamePanel(L, g, a, limit) {
    const ms = matchGame(L, g, a);
    if (!ms.length) return "";
    const rate = (t) => (t.pct != null ? t.pct : 50) / 100;
    const strength = (t) => rate(t) * Math.sqrt(t.n || 0) * 10 + (t.n || 0) * 0.05;
    const list = ms.slice().sort((x, y) => (isCold(x) - isCold(y)) || (strength(y) - strength(x))).slice(0, Math.max(limit || 3, 4));
    const rel = list.map((t) => trendVsPick(L, g, a, t));
    const ag = list.filter((t, i) => rel[i] && rel[i].agrees).length, dis = list.filter((t, i) => rel[i] && !rel[i].agrees).length;
    let story = "";
    if (ag + dis > 0) {
      const top = list[0], topRel = rel[0];
      const parts = [];
      if (dis && !ag) parts.push((list.length === 1 ? "The trend points" : dis === list.length ? "All " + dis + " trends point" : dis + " of " + list.length + " trends point") + " against our picks");
      else if (ag && !dis) parts.push((list.length === 1 ? "The trend points" : ag === list.length ? "All " + ag + " trends point" : ag + " of " + list.length + " trends point") + " our way");
      else parts.push(ag + " trend" + (ag === 1 ? "" : "s") + " point" + (ag === 1 ? "s" : "") + " our way and " + dis + " point" + (dis === 1 ? "s" : "") + " against our picks");
      story = parts[0] + ". The strongest is " + top.teamName + " " + dirRec(top) + " (" + top.pct + "%) " + top.label + (isCold(top) ? "" : "") + (topRel ? ", which " + (topRel.agrees ? "agrees with" : "goes against") + " our " + topRel.lab + " pick" : "") + ".";
      const coldN = list.filter(isCold).length;
      if (coldN) story += " " + (coldN === 1 ? "1 trend has" : coldN + " trends have") + " gone cold lately.";
    }
    const tagCls = (x) => x[0] > x[1] ? " win" : x[0] < x[1] ? " lose" : "";
    const cards = list.map((t, i) => {
      const cur = t.current && t.current.rec ? recentDir(t, t.current.rec, t.current) : null;
      const l5 = t.last5 && t.last5.rec ? recentDir(t, t.last5.rec, t.last5) : null;
      const cold = isCold(t);
      const r = rel[i];
      const meta = [];
      if (cur) meta.push('<span class="tgm' + tagCls(cur) + '">' + SEASON_WORD[L] + " " + cur[0] + "-" + cur[1] + "</span>");
      if (l5 && !cold) meta.push('<span class="tgm' + tagCls(l5) + '">Last ' + t.last5.n + ": " + l5[0] + "-" + l5[1] + "</span>");
      if (cold) meta.push('<span class="tgm cold">Cold lately · ' + l5[0] + "-" + l5[1] + " last " + t.last5.n + "</span>");
      // v24.4: "Smaller sample" note removed (the game count is already shown)
      const relTag = r ? '<span class="tgm ' + (r.agrees ? "win" : "against") + '">' + (r.agrees ? "Agrees with" : "Goes against") + " our " + esc(r.lab) + " pick</span>" : "";
      const txt = t.market === "OU" && t.dir === "under" ? t.text : t.text;
      return '<div class="tg' + (cold ? " cold" : "") + '"><div class="tg-rec">' + esc(dirRec(t)) + "<small>" + t.pct + "% · " + t.n + (t.market === "OU" ? " decided games" : " games") + "</small></div>"
        + '<div class="tg-b"><div class="tg-t">' + esc(txt) + '</div><div class="tg-meta">' + meta.join("") + "</div></div>"
        + (relTag ? '<div class="tg-rel">' + relTag + "</div>" : "") + "</div>";
    }).join("");
    return '<section class="panel mxp tr-match-panel tg-panel"><div class="tg-h"><h3>Trends that apply to this game</h3><span>Strongest first · informational only</span></div>'
      + (story ? '<div class="tg-story">' + esc(story) + "</div>" : "")
      + cards
      + '<p class="tr-foot"><a href="#/' + L + '/trends">Browse all ' + L + ' trends ›</a></p></section>';
  }

  function renderView(L, ui, helpers) {
    const ld = getLeagueData(L);
    if (!ld || !ld.trends) return '<div class="empty">Trends have not been built yet for ' + esc(L) + ".</div>";

    const fTeam = ui.trTeam || "all";
    const fMkt = ui.trMkt || "all";
    const fDim = ui.trDim || "all";
    const fHeld = !!ui.trHeld;
    const lim = ui.trLimit || 30;

    let list = ld.trends.filter(stands); // v24.4
    if (fTeam !== "all") list = list.filter((t) => t.team === fTeam);
    if (fMkt === "streak") list = list.filter((t) => t.streak);
    else if (fMkt !== "all") list = list.filter((t) => t.market === fMkt);
    if (fDim !== "all") list = list.filter((t) => t.dim === fDim);

    const teams = Array.from(new Map(ld.trends.map((t) => [t.team, t.teamName])).entries()).sort((a, b) => a[1].localeCompare(b[1]));
    const dims = Array.from(new Set(ld.trends.map((t) => t.dim))).sort();
    const oddsNote = ld.seasons.odds
      ? (" · " + MKT_LABEL(L, "ATS") + " & O/U: " + ld.seasons.odds[0] + "–" + ld.seasons.odds[1] + " (" + ld.gamesWithOdds.toLocaleString() + " games)")
      : "";

    const teamLinkFn = helpers && helpers.teamLinkByAbbr ? helpers.teamLinkByAbbr : null;

    let h = '<div class="pagehead"><div><h1>' + L + ' Trends</h1>'
      + '<p class="sub">Current trends only: patterns still holding this season, from ' + ld.gamesScanned.toLocaleString() + ' games (' + ld.seasons.su[0] + '–' + ld.seasons.su[1] + ' straight up' + oddsNote + '). Ranked by strength and sample size.</p></div></div>'
      + '<div class="tr-controls">'
      + '<div class="seg" id="trMktSeg" role="group" aria-label="Trend type">'
      + [["all", "All"], ["streak", "Streaks"], ["SU", "Straight up"], ["ATS", MKT_LABEL(L, "ATS")], ["OU", "Over / Under"]]
          .map(([k, n]) => '<button data-k="' + k + '" class="' + (fMkt === k ? "on" : "") + '">' + esc(n) + "</button>").join("")
      + "</div>"
      + '<div class="tr-selects">'
      + '<select id="trTeamSel" aria-label="Filter by team"><option value="all">All teams</option>'
      + teams.map(([ab, nm]) => '<option value="' + esc(ab) + '"' + (fTeam === ab ? " selected" : "") + ">" + esc(nm) + "</option>").join("")
      + "</select>"
      + '<select id="trDimSel" aria-label="Filter by situation"><option value="all">All situations</option>'
      + dims.map((d) => '<option value="' + esc(d) + '"' + (fDim === d ? " selected" : "") + ">" + esc(DIM_LABEL[d] || d) + "</option>").join("")
      + "</select>"
      + "</div></div>"
      + '<p class="note">Only trends that are still holding this season (the 2026 season for MLB) are shown. Informational only — trends do not feed into our model or star ratings, and past streaks do not guarantee future results.</p>';

    if (!list.length) {
      h += '<div class="empty">No current trends match these filters. Try widening the team or situation filter.</div>';
    } else {
      h += '<div class="tr-count muted">Showing ' + Math.min(list.length, lim) + ' of ' + list.length + ' current trends</div>'
        + '<div class="tr-grid">' + list.slice(0, lim).map((t) => trendCardHtml(L, t, teamLinkFn)).join("") + "</div>";
      if (list.length > lim) h += '<button class="morebtn" data-lim="trLimit">Show more trends (' + (list.length - lim) + ' left)</button>';
    }
    return h;
  }

  global.TrendsUI = { matchGame, renderCardBadges, renderGamePanel, renderView, DIM_LABEL, MKT_LABEL };
})(window);
