// ============================================================================
// PUBLIC BETTING SPLITS + PLUS/MINUS STACKING LAYER (NFL, NBA, NHL, MLB)
//
// Data: data/real/public-bets.js, written on the box by tools/fetch-public-bets.mjs
//   Primary : DraftKings Sportsbook betting splits (published free by DK Network).
//             % of bets = share of wagers, Handle % = share of money. One sportsbook.
//   Fallback: Action Network consensus splits (only if the DraftKings page can't be read).
//
// The core model math in js/model.js is NOT changed. This layer runs after the model
// and after player depth (js/player-depth.js), and can move a pick's stars up or down.
//
// Rules for the side WE picked, in the market of the pick:
//   PLUS  : money % - bets % >= PLUS_MONEY_OVER_BETS (10) AND money % > PLUS_MIN_MONEY (50)
//           -> bigger bettors lean our way. +1 star (only when the price has value, and max 5).
//   MINUS : bets % <= MINUS_MAX_SHARE (35) AND money % <= MINUS_MAX_SHARE (35)
//           AND money % <= bets %  -> the public, by tickets and by money, is clearly against us.
//           -1 star (min 1), a plain reason against the pick, and the pick cannot be a Lock.
//   NEUTRAL otherwise, or when there is no data for that market.
//
// Stacking with player depth:
//   net = player-depth star change + public-betting star change, capped at +/- NET_CAP (2).
//   final stars = clamp(model stars + net, 1, 5). If the two layers disagree they cancel out.
// ============================================================================
(function (root) {
  const THRESHOLDS = {
    PLUS_MONEY_OVER_BETS: 10, // money share must beat bet share by at least this many points
    PLUS_MIN_MONEY: 50,       // and money share on our side must be above this
    MINUS_MAX_SHARE: 35,      // both bets and money on our side at or below this = clearly against
    NET_CAP: 2,               // max total star change from player depth + public betting together
    MAX_AGE_HOURS: 36,        // older snapshots are not shown and do not change stars
  };

  // Source abbreviations -> ESPN abbreviations, per league (only where they differ).
  const MAP = {
    NFL: { JAC: "JAX", LA: "LAR", NY: "NYG", WAS: "WSH" },
    NBA: { LA: "LAL", GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", PHO: "PHX", NOR: "NOP" },
    NHL: { WAS: "WSH", LAK: "LA", NJD: "NJ", SJS: "SJ", TBL: "TB", VEG: "VGK", CLS: "CBJ" },
    MLB: { AZ: "ARI", CWS: "CHW", SDP: "SD", SFG: "SF", KCR: "KC", TBR: "TB", WSN: "WSH", OAK: "ATH" },
  };
  const norm = (L, ab) => { const a = String(ab || "").toUpperCase(); return (MAP[L] && MAP[L][a]) || a; };

  function data() { return root.PUBLIC_BETS || null; }

  function isFresh(d, now) {
    if (!d || !d.fetchedAt) return false;
    const age = ((now ? new Date(now) : new Date()).getTime() - new Date(d.fetchedAt).getTime()) / 36e5;
    return age <= THRESHOLDS.MAX_AGE_HOURS && age > -2;
  }

  // Find the splits for an app game (matched by league + both team abbreviations + start time within 20h).
  function forGame(L, g, now) {
    const d = data();
    if (!d || !d.leagues || !d.leagues[L] || !g) return null;
    if (!isFresh(d, now)) return null;
    const lg = d.leagues[L];
    const aw = norm(L, g.away && g.away.abbr), hm = norm(L, g.home && g.home.abbr);
    const t = new Date(g.date).getTime();
    const hit = (lg.games || []).find((x) => norm(L, x.away) === aw && norm(L, x.home) === hm && (!x.start || Math.abs(new Date(x.start).getTime() - t) < 20 * 36e5));
    if (!hit || !hit.markets || !Object.keys(hit.markets).length) return null;
    const usable = usableMarkets(hit.markets);
    if (!Object.keys(usable).length) return null;
    const src = d.sources && d.sources[lg.source] ? d.sources[lg.source] : null;
    return {
      league: L,
      sourceKey: lg.source,
      sourceName: lg.source === "dk" ? "DraftKings Sportsbook" : "Action Network (consensus)",
      sourceNote: lg.source === "dk" ? "one sportsbook: DraftKings" : "Action Network consensus (fallback)",
      sourceUrl: src ? src.url : null,
      updatedAt: lg.sourceUpdatedAt || d.fetchedAt,
      fetchedAt: d.fetchedAt,
      game: hit,
      markets: usable,
    };
  }

  // A market's splits count as real data only when:
  //   - both sides have bets % and money %,
  //   - neither side is 0% bets AND 0% money (a 100/0 split on a market with very few bets is
  //     treated as not posted / too thin, never as "the public is clearly against"),
  //   - bets % add up to about 100 and money % add up to about 100 (within 2 points).
  function marketOk(m) {
    if (!m) return false;
    const sides = Object.values(m);
    if (sides.length !== 2) return false;
    for (const s of sides) {
      if (!s || s.bets == null || s.money == null) return false;
      if (s.bets === 0 && s.money === 0) return false;
    }
    const sb = sides[0].bets + sides[1].bets, sm = sides[0].money + sides[1].money;
    return Math.abs(sb - 100) <= 2 && Math.abs(sm - 100) <= 2;
  }
  // Copy of the splits with unusable markets removed (used by the panel and the layer).
  function usableMarkets(markets) {
    const out = {};
    for (const k of Object.keys(markets || {})) if (marketOk(markets[k])) out[k] = markets[k];
    return out;
  }

  // Evaluate one pick against the splits for its market.
  function evaluatePick(p, pb) {
    const none = { available: false, direction: "neutral", rawDelta: 0, betsPct: null, moneyPct: null, note: "" };
    if (!pb || !p) return none;
    const m = pb.markets[p.market];
    if (!m || !marketOk(m)) return none;
    const s = m[p.side];
    if (!s || (s.bets == null && s.money == null)) return none;
    const bets = s.bets, money = s.money;
    const T = THRESHOLDS;
    let direction = "neutral";
    if (bets != null && money != null) {
      if (money - bets >= T.PLUS_MONEY_OVER_BETS && money > T.PLUS_MIN_MONEY) direction = "plus";
      else if (bets <= T.MINUS_MAX_SHARE && money <= T.MINUS_MAX_SHARE && money <= bets) direction = "minus";
    }
    return { available: true, direction, betsPct: bets, moneyPct: money, line: s.line ?? null, rawDelta: direction === "plus" ? 1 : direction === "minus" ? -1 : 0 };
  }

  const sideName = (p, g) => p.market === "total" ? (p.side === "over" ? "Over" : "Under") + (p.line != null ? " " + p.line : "") : ((p.side === "home" ? g.home : g.away).abbr + (p.market === "spread" ? " " + fmtLine(p.line) : ""));
  const otherName = (p, g) => p.market === "total" ? (p.side === "over" ? "Under" : "Over") : ((p.side === "home" ? g.away : g.home).abbr);
  function fmtLine(x) { if (x == null) return ""; const n = +x; return n > 0 ? "+" + n : n === 0 ? "PK" : String(n); }

  function plainPlus(p, g, e) {
    return "bigger bettors lean " + sideName(p, g) + ": " + e.moneyPct + "% of the money vs " + e.betsPct + "% of the bets";
  }
  function plainMinus(p, g, e) {
    return "the public is clearly against " + sideName(p, g) + ": only " + e.betsPct + "% of bets and " + e.moneyPct + "% of money are on it";
  }

  // Apply the layer to picks that already went through player depth.
  function applyToPicks(picks, pb, g) {
    if (!Array.isArray(picks)) return picks;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    for (const p of picks) {
      const base = p.baseStars != null ? p.baseStars : p.stars;
      p.baseStars = base;
      const depthDelta = p.playerDepth && p.playerDepth.ratingDelta ? p.playerDepth.ratingDelta : 0;
      const e = evaluatePick(p, pb);
      let applied = 0;
      let note = "";
      if (e.available && e.direction === "plus") {
        if (p.noEdge) note = "Public betting agrees (" + plainPlus(p, g, e) + "), but stars stay capped because the price has no value.";
        else applied = 1;
      } else if (e.available && e.direction === "minus") {
        applied = -1;
      }
      const netRaw = depthDelta + applied;
      const net = clamp(netRaw, -THRESHOLDS.NET_CAP, THRESHOLDS.NET_CAP);
      const finalStars = clamp(base + net, 1, 5);
      const before = p.stars; // stars after player depth
      p.stars = finalStars;
      const change = finalStars - before; // what public betting actually changed on top of player depth
      if (e.available && e.direction === "plus" && applied === 1) {
        note = change > 0 ? "Raised by public betting: " + plainPlus(p, g, e) + "." : "Public betting agrees (" + plainPlus(p, g, e) + "), but the stars were already at the limit.";
      } else if (e.available && e.direction === "minus") {
        note = change < 0 ? "Lowered by public betting: " + plainMinus(p, g, e) + "." : "Public betting points against this pick (" + plainMinus(p, g, e) + ").";
      } else if (e.available && !note) {
        note = "Public betting is not clearly for or against this pick: " + e.betsPct + "% of bets and " + e.moneyPct + "% of money on " + sideName(p, g) + ".";
      }
      p.publicBets = {
        available: e.available,
        direction: e.available ? e.direction : "neutral",
        rawDelta: e.available ? e.rawDelta : 0,
        ratingDelta: change,
        appliedDelta: applied,
        depthDelta,
        netDelta: finalStars - base,
        baseStars: base,
        starsBeforePublic: before,
        finalStars,
        betsPct: e.betsPct,
        moneyPct: e.moneyPct,
        blocksLock: e.available && e.direction === "minus",
        source: pb ? pb.sourceName : null,
        updatedAt: pb ? pb.updatedAt : null,
        note,
        summary: e.available ? (e.direction === "plus" ? plainPlus(p, g, e) : e.direction === "minus" ? plainMinus(p, g, e) : note) : "",
      };
      if (Array.isArray(p.pros)) p.pros = p.pros.filter((x) => x.key !== "publicBets");
      if (Array.isArray(p.cons)) p.cons = p.cons.filter((x) => x.key !== "publicBets");
      if (e.available && e.direction === "plus" && Array.isArray(p.pros)) p.pros.push({ key: "publicBets", label: "Public betting (+)", weight: 0, src: "real", available: true, note: plainPlus(p, g, e) });
      if (e.available && e.direction === "minus" && Array.isArray(p.cons)) p.cons.unshift({ key: "publicBets", label: "Public betting (−)", weight: 0, src: "real", available: true, note: plainMinus(p, g, e) });
    }
    return picks;
  }

  const api = { THRESHOLDS, marketOk, usableMarkets, forGame, evaluatePick, applyToPicks, isFresh, normAbbr: norm };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PublicBets = api;
})(typeof window !== "undefined" ? window : globalThis);
