// ============================================================================
// PROOF PAGE UI (v16: pick-first rows)
// Official tracker record only (window.EDGELINE_LIVE_RECORD).
// Plain-English record display, By sport / By bet type breakdowns, and
// clickable pick-by-pick game drill-down.
// ============================================================================
(function (global) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LEAGUES = ["NFL", "NBA", "NHL", "MLB"];
  const MARKETS = [["spread", "Spread"], ["moneyline", "Moneyline"], ["total", "Over/Under"]];
  const TIER_META = {
    recommended: {
      name: "Recommended",
      desc: "Our 4+ star picks with Odds: Good price (picks saved before v22 used 3+ stars).",
      filter: (r) => !!r.recommended,
    },
    locks: {
      name: "Locks",
      desc: "Recommended spread or moneyline pick where our projected score agrees, our team has a rest edge, and player depth is not against it.",
      filter: (r) => r.isLock === true,
    },
    allPicks: {
      name: "All picks",
      desc: "Every spread, moneyline, and over/under pick graded by our model.",
      filter: () => true,
    },
  };

  function isVoid(r) {
    if (r.result === "V") return true;
    return r.market === "spread" && r.line != null && Math.abs(r.line) > ((r.L === "NHL" || r.L === "MLB") ? 4 : 40);
  }

  function getRecord() {
    const R = global.EDGELINE_LIVE_RECORD;
    return R && R.recommended ? R : null;
  }

  function dollars(units) {
    if (units == null || isNaN(units)) return "$0";
    const d = Math.round(Number(units) * 100);
    if (d === 0) return "$0";
    return (d > 0 ? "+$" : "-$") + Math.abs(d).toLocaleString();
  }

  function profitLine(o) {
    if (!o || !o.graded) return '<span class="muted">No graded picks yet</span>';
    const d = Math.round((o.units || 0) * 100);
    const cls = d > 0 ? "up" : d < 0 ? "down" : "muted";
    return '<b class="' + cls + '">' + dollars(o.units) + '</b> if you bet $100 on every pick';
  }

  function bigRecord(o) {
    const w = o.w || 0, l = o.l || 0, p = o.p || 0;
    const parts = [
      '<span class="pf-w">' + w + " " + (w === 1 ? "Win" : "Wins") + "</span>",
      '<span class="pf-l">' + l + " " + (l === 1 ? "Loss" : "Losses") + "</span>",
    ];
    if (p > 0) parts.push('<span class="pf-p">' + p + ' <abbr class="gl" tabindex="0" data-tip="Tie — your bet is refunded">' + (p === 1 ? "Push" : "Pushes") + "</abbr></span>");
    return parts.join('<span class="pf-dot">·</span>');
  }

  function decidedLine(o) {
    const dec = (o.w || 0) + (o.l || 0);
    if (!dec) return o.pending ? o.pending + " waiting on final scores" : "No decided picks yet";
    const pct = Math.round((o.w / dec) * 100);
    return "Won " + o.w + " of " + dec + " decided picks (" + pct + "%)" + (o.pending ? " · " + o.pending + " waiting" : "");
  }

  function fmtDatePT(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      const wd = d.toLocaleDateString("en-US", { weekday: "short" });
      const md = d.toLocaleDateString("en-US", { month: "numeric", day: "numeric" });
      return wd + " " + md;
    } catch {
      return d.toLocaleDateString();
    }
  }

  function fmtUpdatedPT(R) {
    const iso = R.lastGradeAt || R.generatedAt;
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      const wd = d.toLocaleDateString("en-US", { weekday: "short" });
      const md = d.toLocaleDateString("en-US", { month: "numeric", day: "numeric" });
      const tm = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
      return wd + " " + md + " " + tm + (function(){ try { var z = Intl.DateTimeFormat().resolvedOptions().timeZone; var m = { "America/New_York": "ET", "America/Detroit": "ET", "America/Indiana/Indianapolis": "ET", "America/Chicago": "CT", "America/Denver": "MT", "America/Phoenix": "MT", "America/Los_Angeles": "PT", "America/Anchorage": "AKT", "Pacific/Honolulu": "HT" }; if (m[z]) return " " + m[z]; var p = new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZoneName: "short" }).formatToParts(d).find(function (x) { return x.type === "timeZoneName"; }); return p ? " " + p.value : ""; } catch (e) { return ""; } })();
    } catch {
      return d.toLocaleString();
    }
  }

  function plainPick(r) {
    if (r.market === "moneyline") {
      const tm = r.side === "home" ? r.home : r.away;
      return tm + " to win";
    }
    if (r.market === "total") {
      return (r.side === "over" ? "Over " : "Under ") + r.line;
    }
    if (r.market === "spread") {
      const tm = r.side === "home" ? r.home : r.away;
      const ln = r.line > 0 ? "+" + r.line : (r.line === 0 ? "PK" : String(r.line));
      return tm + " " + ln;
    }
    return r.label || "";
  }

  function fmtOdds(n) {
    if (n == null || isNaN(n)) return "";
    return n > 0 ? "+" + n : String(n);
  }

  function filterPicks(R, tier, sport, market) {
    const all = (R.picks || []).filter((r) => !isVoid(r));
    const meta = TIER_META[tier] || TIER_META.recommended;
    return all
      .filter((r) => meta.filter(r))
      .filter((r) => !sport || sport === "all" || r.L === sport)
      .filter((r) => !market || market === "all" || r.market === market)
      // v16: finished (graded) picks first, newest first, so results are easy to find; waiting picks follow, soonest first.
      .sort((a, b) => {
        const ga = a.result ? 0 : 1, gb = b.result ? 0 : 1;
        if (ga !== gb) return ga - gb;
        const c = String(a.date || "").localeCompare(String(b.date || ""));
        return (ga === 0 ? -c : c) || String(b.savedAt || "").localeCompare(String(a.savedAt || ""));
      });
  }

  function tallyPicks(list) {
    let w = 0, l = 0, p = 0, pending = 0, units = 0;
    for (const r of list) {
      if (r.result === "W") { w++; units += r.units || 0; }
      else if (r.result === "L") { l++; units += r.units || 0; }
      else if (r.result === "P") { p++; }
      else pending++;
    }
    return { total: list.length, graded: w + l + p, pending, w, l, p, units: Math.round(units * 100) / 100 };
  }

  function renderTierCard(R, tierKey, ui) {
    const data = R[tierKey];
    if (!data || !data.overall) return "";
    const meta = TIER_META[tierKey];
    const o = data.overall;
    const isSel = (ui.pfTier || "recommended") === tierKey;
    const splitMode = (ui.pfSplit && ui.pfSplit[tierKey]) || "sport";

    // Build breakdown rows (hide 0 graded AND 0 pending)
    let rowsHtml = "";
    if (splitMode === "sport") {
      const items = LEAGUES.map((L) => [L, L, data.byLeague && data.byLeague[L]]).filter(([, , x]) => x && (x.graded > 0 || x.pending > 0));
      rowsHtml = items.length ? items.map(([k, label, x]) => {
        const dec = (x.w || 0) + (x.l || 0);
        const pct = dec ? Math.round((x.w / dec) * 100) + "%" : "—";
        const active = isSel && ui.pfSport === k && (ui.pfMarket || "all") === "all";
        const dCls = (x.units || 0) > 0 ? "up" : (x.units || 0) < 0 ? "down" : "muted";
        return '<button type="button" class="pf-chip' + (active ? " on" : "") + '" data-pf-tier="' + tierKey + '" data-pf-sport="' + k + '" data-pf-market="all">'
          + '<span class="pf-ck">' + esc(label) + '<span class="pf-chev" aria-hidden="true">›</span></span>'
          + '<span class="pf-cv"><b>' + x.w + "W-" + x.l + "L" + (x.p ? "-" + x.p + "P" : "") + "</b>"
          + (dec ? ' <small>' + pct + ' · <span class="' + dCls + '">' + dollars(x.units) + "</span></small>" : ' <small>' + x.pending + " waiting</small>")
          + "</span></button>";
      }).join("") : '<span class="muted">No picks yet.</span>';
    } else {
      const items = MARKETS.map(([k, label]) => [k, label, data.byMarket && data.byMarket[k]]).filter(([, , x]) => x && (x.graded > 0 || x.pending > 0));
      rowsHtml = items.length ? items.map(([k, label, x]) => {
        const dec = (x.w || 0) + (x.l || 0);
        const pct = dec ? Math.round((x.w / dec) * 100) + "%" : "—";
        const active = isSel && ui.pfMarket === k && (ui.pfSport || "all") === "all";
        const dCls = (x.units || 0) > 0 ? "up" : (x.units || 0) < 0 ? "down" : "muted";
        return '<button type="button" class="pf-chip' + (active ? " on" : "") + '" data-pf-tier="' + tierKey + '" data-pf-sport="all" data-pf-market="' + k + '">'
          + '<span class="pf-ck">' + esc(label) + '<span class="pf-chev" aria-hidden="true">›</span></span>'
          + '<span class="pf-cv"><b>' + x.w + "W-" + x.l + "L" + (x.p ? "-" + x.p + "P" : "") + "</b>"
          + (dec ? ' <small>' + pct + ' · <span class="' + dCls + '">' + dollars(x.units) + "</span></small>" : ' <small>' + x.pending + " waiting</small>")
          + "</span></button>";
      }).join("") : '<span class="muted">No picks yet.</span>';
    }

    return '<section class="pf-tier' + (isSel ? " on" : "") + '">'
      + '<div class="pf-tier-head">'
      + '<button type="button" class="pf-tier-btn" data-pf-tier="' + tierKey + '" data-pf-sport="all" data-pf-market="all">'
      + '<div class="pf-tier-top"><span class="pf-tier-name">' + esc(meta.name) + '</span><span class="pf-tier-see">' + (isSel ? "Viewing games ›" : "View games ›") + "</span></div>"
      + '<p class="pf-tier-desc">' + esc(meta.desc) + "</p>"
      + '<div class="pf-big">' + bigRecord(o) + "</div>"
      + '<div class="pf-dec">' + esc(decidedLine(o)) + "</div>"
      + '<div class="pf-prof">' + profitLine(o) + "</div>"
      + "</button>"
      + "</div>"
      + '<div class="pf-splitbar">'
      + '<div class="seg pf-seg" role="group" aria-label="Breakdown for ' + esc(meta.name) + '">'
      + '<button type="button" class="' + (splitMode === "sport" ? "on" : "") + '" data-pf-split="' + tierKey + ':sport">By sport</button>'
      + '<button type="button" class="' + (splitMode === "market" ? "on" : "") + '" data-pf-split="' + tierKey + ':market">By bet type</button>'
      + "</div></div>"
      + '<div class="pf-chips">' + rowsHtml + "</div>"
      + "</section>";
  }

  function renderPicksList(R, ui) {
    const tier = ui.pfTier || "recommended";
    const sport = ui.pfSport || "all";
    const market = ui.pfMarket || "all";
    const lim = ui.pfLimit || 25;

    const list = filterPicks(R, tier, sport, market);
    const t = tallyPicks(list);
    const mktName = market === "all" ? "All bet types" : (MARKETS.find((x) => x[0] === market)?.[1] || market);
    const sportName = sport === "all" ? "All sports" : sport;

    const mktWord = { spread: "Spread", moneyline: "Moneyline", total: "Over/Under" };
    const rowHtml = (r) => {
      const resCls = r.result === "W" ? "win" : r.result === "L" ? "loss" : r.result === "P" ? "push" : "wait";
      const resTxt = r.result === "W" ? "Win" : r.result === "L" ? "Loss" : r.result === "P" ? "Push" : "Waiting";
      const st = r.stars ? "★".repeat(Math.max(1, Math.min(5, r.stars))) : "";
      const score = r.final ? esc(r.final) : (r.awayScore != null && r.homeScore != null ? esc(r.away + " " + r.awayScore + " – " + r.home + " " + r.homeScore) : "");
      // v16: the pick is the headline of each row; date, matchup and score are secondary.
      const odds = fmtOdds(r.odds);
      return '<a class="pf-row pf-row16 pf-rowlink" href="#/' + esc(r.L) + '/game/' + esc(String(r.gid)) + '/matchup" aria-label="Open the ' + esc(r.away + ' at ' + r.home) + ' matchup page">'
        + '<div class="pf-pk">'
        + '<span class="pf-pk-main"><span class="pf-pk-k">Our pick</span><b class="pf-pk-v">' + esc(plainPick(r)) + '</b>'
        + (odds ? '<span class="pf-pk-o">' + esc(odds) + '</span>' : '') + '</span>'
        + '<span class="pf-res pf-res-big ' + resCls + '">' + resTxt + '</span>'
        + '</div>'
        + '<div class="pf-meta">'
        + '<span>' + esc(fmtDatePT(r.date)) + '</span>'
        + '<span class="pf-rlg">' + esc(r.L) + '</span>'
        + '<span class="pf-mmatch">' + esc(r.away + ' @ ' + r.home) + '</span>'
        + '<span class="pf-mmkt">' + esc(mktWord[r.market] || '') + '</span>'
        + (st ? '<span class="pf-rstars" aria-label="' + r.stars + ' stars" data-tip="' + r.stars + ' star' + (r.stars === 1 ? '' : 's') + '" tabindex="0">' + st + '</span>' : '')
        + (r.recommended ? '<span class="pf-mrec">Recommended</span>' : '')
        + (r.isLock ? '<span class="pf-mrec lock">Lock</span>' : '')
        + (score ? '<span class="pf-rscore">Final: ' + score + '</span>' : '')
        + '</div></a>';
    };
    // v17b: two labeled sections. Settled (Win/Loss/Push, newest first), then Pending (not graded yet, soonest first).
    const settled = list.filter((r) => r.result);
    const pending = list.filter((r) => !r.result);
    const shownSettled = settled.slice(0, lim);
    const shownPending = pending.slice(0, Math.max(0, lim - shownSettled.length));
    const secHead = (label, count) => '<div class="pf-sec">' + label + ' <span class="muted">· ' + count + '</span></div>';
    const rows = (shownSettled.length ? secHead("Settled", settled.length) + shownSettled.map(rowHtml).join("") : "")
      + (shownPending.length ? secHead("Pending", pending.length + " waiting") + shownPending.map(rowHtml).join("") : "");

    return '<section class="panel pf-games" id="pfGamesList">'
      + '<div class="pf-ghead"><div>'
      + '<h3>Games behind this record</h3>'
      + '<p class="pf-gsub">' + esc(TIER_META[tier].name + " · " + sportName + " · " + mktName) + " — " + bigRecord(t) + (t.pending ? ' · <span class="muted">' + t.pending + " waiting</span>" : "") + "</p>"
      + "</div></div>"
      + '<div class="pf-filters">'
      + '<select id="pfTierSel" aria-label="Tier">'
      + [["recommended", "Recommended"], ["locks", "Locks"], ["allPicks", "All picks"]].map(([k, n]) => '<option value="' + k + '"' + (tier === k ? " selected" : "") + ">" + n + "</option>").join("")
      + "</select>"
      + '<select id="pfSportSel" aria-label="Sport"><option value="all">All sports</option>'
      + LEAGUES.map((L) => '<option value="' + L + '"' + (sport === L ? " selected" : "") + ">" + L + "</option>").join("")
      + "</select>"
      + '<select id="pfMktSel" aria-label="Bet type"><option value="all">All bet types</option>'
      + MARKETS.map(([k, n]) => '<option value="' + k + '"' + (market === k ? " selected" : "") + ">" + n + "</option>").join("")
      + "</select>"
      + "</div>"
      + (list.length
          ? '<div class="pf-rows">' + rows + "</div>"
            + (list.length > lim ? '<button type="button" class="morebtn" id="pfShowMore">Show more (' + (list.length - lim) + " left)</button>" : "")
          : '<div class="empty sm">No picks match this filter.</div>')
      + "</section>";
  }

  // v25.1: recommended player props record. Hidden until at least one prop has been graded.
  function renderProps(R) {
    const P = R.props, o = P && P.overall; if (!o || !(o.w + o.l + o.p)) return "";
    const done = (P.picks || []).filter((r) => r.result && r.result !== "V").slice(0, 20), w = { W: ["win", "Win"], L: ["loss", "Loss"], P: ["push", "Push"] };
    const lg = LEAGUES.filter((L) => P.byLeague[L] && P.byLeague[L].graded).map((L) => L + " " + P.byLeague[L].w + "-" + P.byLeague[L].l).join(" · ");
    return '<section class="panel pf-props"><h3>Player props record</h3><p class="pf-gsub">Recommended props only, saved before the game and graded from the real box score. Players who did not play are not counted.</p><div class="pf-big">' + bigRecord(o) + '</div><div class="pf-dec">' + esc(decidedLine(o)) + (lg ? " · " + esc(lg) : "") + '</div><div class="pf-prof">' + profitLine(o) + '</div><div class="pfp-rows">' +
      done.map((r) => '<a class="pfp" href="#/' + esc(r.L) + "/player/" + esc(r.pid) + "/" + esc(r.key) + '"><span><b>' + esc(r.player) + "</b> " + esc(r.label) + (r.odds ? " (" + esc(fmtOdds(r.odds)) + ")" : "") + "<small>" + esc(fmtDatePT(r.date)) + " · " + esc(r.away + " @ " + r.home) + " · finished with " + esc(r.actual) + '</small></span><span class="pf-res ' + w[r.result][0] + '">' + w[r.result][1] + "</span></a>").join("") + "</div></section>";
  }

  function renderView(ui) {
    const R = getRecord();
    if (!R) return '<div class="pagehead"><div><h1>Proof</h1></div></div><section class="panel"><div class="empty">Official record file is not loaded.</div></section>';

    const upd = fmtUpdatedPT(R);
    return '<div class="pagehead"><div><h1>Proof</h1>'
      + '<p class="sub">Official live track record across all four sports. Every pick is saved before the game starts and graded from the real final score.' + (upd ? " Updated " + esc(upd) + "." : "") + "</p></div></div>"
      + '<div class="pf-tiers">'
      + renderTierCard(R, "recommended", ui)
      + renderTierCard(R, "locks", ui)
      + renderTierCard(R, "allPicks", ui)
      + "</div>"
      + renderProps(R)
      + renderPicksList(R, ui);
  }

  function renderRailSummary(L) {
    const R = getRecord();
    if (!R) return "";
    const o = R.recommended.overall;
    const dec = (o.w || 0) + (o.l || 0);
    const pct = dec ? Math.round((o.w / dec) * 100) + "%" : "—";
    const dCls = (o.units || 0) > 0 ? "up" : (o.units || 0) < 0 ? "down" : "muted";
    const per = LEAGUES.map((LL) => {
      const x = R.recommended.byLeague && R.recommended.byLeague[LL];
      if (!x || (!x.graded && !x.pending)) return "";
      return '<span class="rl-l' + (LL === L ? " on" : "") + '"><b>' + LL + "</b> " + x.w + "-" + x.l + (x.p ? "-" + x.p : "") + (x.pending ? ' <small>' + x.pending + " waiting</small>" : "") + "</span>";
    }).filter(Boolean).join("");
    return '<section class="rcard"><div class="rc-h"><h2>Track record</h2><a href="#/' + L + '/proof">Proof ›</a></div>'
      + '<div class="rl-main"><div class="rl-k">Official · Recommended picks · all sports</div>'
      + '<div class="rl-compact"><span class="rl-cv">' + (o.w || 0) + "-" + (o.l || 0) + "-" + (o.p || 0) + '</span>'
      + '<span class="rl-cl"><abbr class="gl" tabindex="0" data-tip="Wins">W</abbr>-<abbr class="gl" tabindex="0" data-tip="Losses">L</abbr>-<abbr class="gl" tabindex="0" data-tip="Pushes (ties, bet refunded)">P</abbr></span>'
      + (dec ? '<span class="rl-cd ' + dCls + '">' + dollars(o.units) + '<small> on $100/pick</small></span>' : "") + "</div>"
      + '<div class="rl-s">' + (dec ? "Won " + o.w + " of " + dec + " (" + pct + ")" : "None graded yet") + (o.pending ? " · " + o.pending + " waiting" : "") + "</div></div>"
      + '<div class="rl-per">' + per + "</div>"
      + '<p class="rp-note">Updated ' + esc(fmtUpdatedPT(R)) + ". Saved before start, graded from real final scores.</p></section>";
  }

  function renderPicksBar(L) {
    const R = getRecord();
    if (!R) return "";
    const o = R.recommended.overall;
    const dec = (o.w || 0) + (o.l || 0);
    const dCls = (o.units || 0) > 0 ? "up" : (o.units || 0) < 0 ? "down" : "muted";
    return '<a class="proofbar" href="#/' + L + '/proof">'
      + '<span class="tr-k">Official track record · Recommended</span> '
      + '<b>' + o.w + " Wins · " + o.l + " Losses" + (o.p ? " · " + o.p + " Push" : "") + '</b>'
      + (dec ? ' <span class="' + dCls + '">' + dollars(o.units) + " on $100/pick</span>" : "")
      + '<span class="muted">' + (o.pending ? o.pending + " waiting" : "") + '</span>'
      + '<span class="pb-go">See the proof ›</span></a>';
  }

  global.ProofUI = { renderView, renderRailSummary, renderPicksBar, filterPicks, tallyPicks, plainPick, dollars, getRecord };
})(window);
