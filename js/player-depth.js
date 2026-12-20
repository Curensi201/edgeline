// ============================================================================
// PLAYER-LEVEL DEPTH ANALYSIS (NFL, NBA, NHL, MLB) — 100% free public data
// Sources:
//   - NFL, NBA, NHL: ESPN public site API (injuries, team leaders, NHL goalies/probables)
//   - MLB: MLB Stats API (probablePitcher, lineups, season stats) + ESPN injuries
//
// Plus/Minus Stacking Layer:
//   - Never modifies js/model.js projected score math.
//   - Evaluates real player-level factors as plus (+), minus (-), or neutral (0)
//     for each pick (spread, moneyline, total).
//   - A pick only earns extra confidence (+1 star, up to 5) when player depth
//     agrees with the model AND the bet has positive value.
//   - When player depth points against the pick, stars are lowered (-1, min 1),
//     a plain-English caution is added, and Lock eligibility is blocked.
// ============================================================================
(function (root) {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const normName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const num = (v) => {
    if (v === undefined || v === null || v === "") return null;
    const n = parseFloat(String(v).replace("+", ""));
    return isNaN(n) ? null : n;
  };

  const NFL_KEY_POS = new Set(["QB", "RB", "WR", "TE", "OT", "G", "C", "OL", "CB", "S", "FS", "SS", "LB", "ILB", "OLB", "MLB", "DE", "DT", "EDGE", "DL"]);
  const MLB_BAT_POS = new Set(["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "OF", "DH", "IF"]);

  function statusTier(status) {
    const s = String(status || "").toLowerCase();
    if (!s) return "other";
    if (/^(out|injured reserve|ir|suspended|pup|nfi|inactive|10-day il|15-day il|60-day il|il)/.test(s) || /injured reserve|60-day|10-day|15-day/.test(s)) return "out";
    if (/^doubtful/.test(s)) return "doubtful";
    if (/^(questionable|day-to-day|dtd|probable)/.test(s)) return "questionable";
    return "other";
  }

  function shortStatus(status) {
    const t = statusTier(status);
    if (t === "out") return /reserve|ir/i.test(String(status || "")) ? "IR" : "Out";
    if (t === "doubtful") return "Doubtful";
    if (t === "questionable") return /day/i.test(String(status || "")) ? "Day-to-Day" : "Questionable";
    return String(status || "").trim() || "Listed";
  }

  function buildLeaderLookup(leaders) {
    const byId = new Map();
    const byName = new Map();
    const unique = [];
    const seen = new Set();
    for (const l of leaders || []) {
      if (!l || !l.player) continue;
      const key = l.playerId ? "id:" + l.playerId : "nm:" + normName(l.player);
      let entry = byId.get(String(l.playerId || "")) || byName.get(normName(l.player));
      if (!entry) {
        entry = { id: l.playerId ? String(l.playerId) : null, name: l.player, pos: l.pos || null, cats: [] };
        if (entry.id) byId.set(entry.id, entry);
        byName.set(normName(entry.name), entry);
      }
      const statTxt = l.display ? (l.label ? l.display + " " + shortCat(l.cat, l.label) : l.display) : (l.label || l.cat || "");
      if (statTxt && !entry.cats.includes(statTxt)) entry.cats.push(statTxt);
      if (!seen.has(key)) { seen.add(key); unique.push(entry); }
    }
    return { byId, byName, unique };
  }

  function shortCat(cat, label) {
    const c = String(cat || "").toLowerCase();
    if (c === "pointspergame") return "PPG";
    if (c === "reboundspergame") return "RPG";
    if (c === "assistspergame") return "APG";
    if (c === "passingyards") return "pass yds";
    if (c === "rushingyards") return "rush yds";
    if (c === "receivingyards") return "rec yds";
    if (c === "sacks") return "sacks";
    if (c === "totaltackles") return "tackles";
    if (c === "goals") return "goals";
    if (c === "assists") return "assists";
    if (c === "points") return "pts";
    return label ? label.toLowerCase() : "";
  }

  function matchLeader(inj, lookup) {
    if (!inj) return null;
    if (inj.id && lookup.byId.has(String(inj.id))) return lookup.byId.get(String(inj.id));
    if (inj.name && lookup.byName.has(normName(inj.name))) return lookup.byName.get(normName(inj.name));
    return null;
  }

  // ---- NFL / NBA / NHL injury + leader analysis per team ----
  function analyzeTeamInjuries(L, abbr, injuries, leaders) {
    const lookup = buildLeaderLookup(leaders);
    const keyOut = [];
    const questionable = [];
    const injuredKeys = new Set();
    let impact = 0;
    let totalImpact = 0;

    for (const inj of injuries || []) {
      if (!inj || !inj.name) continue;
      const tier = statusTier(inj.status);
      if (tier === "other") continue;
      const pos = String(inj.pos || "").toUpperCase();
      const leader = matchLeader(inj, lookup);
      const isLeader = !!leader;
      const sev = tier === "out" ? 1.0 : tier === "doubtful" ? 0.75 : 0.30;
      const kId = inj.id ? "id:" + inj.id : "nm:" + normName(inj.name);
      injuredKeys.add(kId);

      let weight = 0;
      let roleNote = null;
      if (L === "NFL") {
        const hasPassLeader = (leaders || []).some((l) => String(l.cat || "").toLowerCase() === "passingyards");
        if (pos === "QB" && (isLeader || !hasPassLeader)) {
          weight = 3.5 * sev;
          roleNote = "starting QB";
          if (sev >= 0.75) totalImpact -= 0.45;
        } else if (pos === "QB") {
          weight = 0.25 * sev;
          roleNote = "backup QB";
        } else if (isLeader) {
          weight = 2.0 * sev;
          roleNote = "team leader (" + leader.cats.slice(0, 2).join(", ") + ")";
          if (sev >= 0.75 && ["RB", "WR", "TE"].includes(pos)) totalImpact -= 0.20;
        } else if (NFL_KEY_POS.has(pos)) {
          weight = 0.85 * sev;
        } else {
          weight = 0.40 * sev;
        }
      } else if (L === "NBA") {
        if (isLeader) {
          weight = 2.8 * sev;
          roleNote = "team leader (" + leader.cats.slice(0, 2).join(", ") + ")";
          if (sev >= 0.75) totalImpact -= 0.35;
        } else {
          weight = 0.75 * sev;
          if (sev >= 0.75) totalImpact -= 0.05;
        }
      } else if (L === "NHL") {
        if (pos === "G") {
          weight = 1.6 * sev;
          roleNote = "goalie";
        } else if (isLeader) {
          weight = 2.2 * sev;
          roleNote = "team leader (" + leader.cats.slice(0, 2).join(", ") + ")";
          if (sev >= 0.75) totalImpact -= 0.25;
        } else {
          weight = 0.65 * sev;
        }
      } else if (L === "MLB") {
        if (isLeader) {
          weight = 1.6 * sev;
          roleNote = "team leader";
        } else if (MLB_BAT_POS.has(pos)) {
          weight = 0.65 * sev;
        } else {
          weight = 0.45 * sev;
        }
      }

      impact -= weight;
      const item = {
        name: inj.name,
        pos: pos || null,
        status: shortStatus(inj.status),
        detail: inj.detail || null,
        isStar: isLeader || (L === "NFL" && pos === "QB" && roleNote === "starting QB"),
        roleNote,
        weight: Math.round(weight * 100) / 100,
      };
      if (tier === "out" || tier === "doubtful") keyOut.push(item);
      else questionable.push(item);
    }

    keyOut.sort((a, b) => b.weight - a.weight);
    questionable.sort((a, b) => b.weight - a.weight);

    // Active team leaders (not listed Out/Doubtful/IR)
    const starsActive = [];
    for (const l of lookup.unique) {
      const kId = l.id ? "id:" + l.id : "nm:" + normName(l.name);
      const isOut = keyOut.some((x) => normName(x.name) === normName(l.name));
      const isQ = questionable.some((x) => normName(x.name) === normName(l.name));
      if (!isOut) {
        starsActive.push({
          name: l.name,
          pos: l.pos || null,
          stat: l.cats.slice(0, 2).join(", ") || null,
          status: isQ ? "Questionable" : "Active",
        });
      }
    }

    const factors = [];
    for (const p of keyOut.slice(0, 3)) {
      const who = p.name + (p.pos ? " (" + p.pos + ")" : "");
      const why = p.roleNote ? p.status + " — " + p.roleNote : p.status + (p.detail ? " (" + p.detail + ")" : "");
      factors.push({ label: who, detail: why, sign: "-", weight: p.weight });
    }
    if (keyOut.length > 3) {
      factors.push({ label: "+" + (keyOut.length - 3) + " more " + abbr + " out", detail: keyOut.length + " total players out or doubtful", sign: "-", weight: 0.5 });
    }
    if (!keyOut.length && starsActive.length) {
      const top = starsActive[0];
      factors.push({ label: top.name + (top.pos ? " (" + top.pos + ")" : ""), detail: "Key leader active, clean injury report", sign: "+", weight: 0.5 });
    } else if (questionable.length && keyOut.length < 2) {
      const qStars = questionable.filter((x) => x.isStar);
      if (qStars.length) {
        factors.push({ label: qStars[0].name + (qStars[0].pos ? " (" + qStars[0].pos + ")" : ""), detail: qStars[0].status + (qStars[0].detail ? " (" + qStars[0].detail + ")" : ""), sign: "-", weight: qStars[0].weight });
      }
    }

    return { abbr, impact, totalImpact, keyOut, questionable, starsActive, starter: null, lineup: null, factors };
  }

  // ---- NHL Goalie Matchup Layer ----
  function pickPrimaryGoalie(g, side) {
    const list = (g.goalies && g.goalies[side]) || [];
    const probs = (g.probables && g.probables[side]) || [];
    const probG = probs.find((p) => p.pos === "G" || /goalie/i.test(String(p.role || "")));
    if (probG) {
      const hit = list.find((x) => (probG.id && x.id === probG.id) || normName(x.name) === normName(probG.name));
      if (hit) return Object.assign({}, hit, { status: probG.status || hit.status || "Probable" });
      return { id: probG.id, name: probG.name, status: probG.status || "Probable", gaa: null, svPct: null, wins: null, losses: null, otl: null, gp: null };
    }
    if (list.length) {
      const sorted = list.slice().sort((a, b) => (b.gp || 0) - (a.gp || 0));
      return Object.assign({}, sorted[0], { status: sorted[0].status || "Expected" });
    }
    return null;
  }

  function applyNhlGoalies(g, away, home) {
    const gA = pickPrimaryGoalie(g, "away");
    const gH = pickPrimaryGoalie(g, "home");
    away.starter = gA;
    home.starter = gH;
    let totalAdj = 0;

    const fmtG = (x) => {
      if (!x) return null;
      const parts = [];
      if (x.status) parts.push(x.status);
      if (x.svPct != null) parts.push(x.svPct.toFixed(3).replace(/^0/, "") + " SV%");
      if (x.gaa != null) parts.push(x.gaa.toFixed(2) + " GAA");
      if (x.wins != null && x.losses != null) parts.push(Math.round(x.wins) + "-" + Math.round(x.losses) + (x.otl != null ? "-" + Math.round(x.otl) : ""));
      return parts.join(" · ");
    };

    if (gA && gH && gA.svPct != null && gH.svPct != null && (gA.gp == null || gA.gp >= 4) && (gH.gp == null || gH.gp >= 4)) {
      const svDiff = gH.svPct - gA.svPct; // positive favors home
      const gaaDiff = (gA.gaa != null && gH.gaa != null) ? (gA.gaa - gH.gaa) : 0; // positive favors home
      const edgePts = clamp(svDiff * 110 + gaaDiff * 0.65, -3.5, 3.5);
      if (Math.abs(edgePts) >= 0.9) {
        if (edgePts > 0) {
          home.impact += edgePts;
          home.factors.unshift({ label: "Goalie edge: " + gH.name, detail: fmtG(gH), sign: "+", weight: Math.round(edgePts * 100) / 100 });
          away.factors.unshift({ label: "Goalie: " + gA.name, detail: fmtG(gA), sign: "-", weight: Math.round(edgePts * 100) / 100 });
        } else {
          away.impact += Math.abs(edgePts);
          away.factors.unshift({ label: "Goalie edge: " + gA.name, detail: fmtG(gA), sign: "+", weight: Math.round(Math.abs(edgePts) * 100) / 100 });
          home.factors.unshift({ label: "Goalie: " + gH.name, detail: fmtG(gH), sign: "-", weight: Math.round(Math.abs(edgePts) * 100) / 100 });
        }
      } else {
        away.factors.unshift({ label: "Goalie: " + gA.name, detail: fmtG(gA), sign: "0", weight: 0 });
        home.factors.unshift({ label: "Goalie: " + gH.name, detail: fmtG(gH), sign: "0", weight: 0 });
      }
      // Totals lean from combined goalie quality
      const avgSv = (gA.svPct + gH.svPct) / 2;
      if (avgSv >= 0.914) totalAdj = -0.45;
      else if (avgSv <= 0.896) totalAdj = 0.45;
    } else {
      if (gA) away.factors.unshift({ label: "Goalie: " + gA.name, detail: fmtG(gA) || "Projected starter", sign: "0", weight: 0 });
      if (gH) home.factors.unshift({ label: "Goalie: " + gH.name, detail: fmtG(gH) || "Projected starter", sign: "0", weight: 0 });
    }
    return totalAdj;
  }

  // ---- MLB Starting Pitcher & Lineup Layer ----
  function applyMlbDepth(g, away, home) {
    const md = g.mlbDepth;
    if (!md) return 0;
    const pA = md.away?.pitcher || null;
    const pH = md.home?.pitcher || null;
    away.starter = pA;
    home.starter = pH;
    away.lineup = md.away?.lineup || null;
    home.lineup = md.home?.lineup || null;
    let totalAdj = 0;

    const fmtP = (p) => {
      if (!p || !p.name) return "Starter TBD";
      const parts = [];
      if (p.era != null) parts.push(p.era.toFixed(2) + " ERA");
      if (p.whip != null) parts.push(p.whip.toFixed(2) + " WHIP");
      if (p.wins != null && p.losses != null) parts.push(p.wins + "-" + p.losses);
      if (p.note) parts.push(p.note);
      return parts.join(" · ") || "Probable starter";
    };

    if (pA && pH && pA.era != null && pH.era != null) {
      const eraDiff = pA.era - pH.era; // positive favors home
      const whipDiff = (pA.whip != null && pH.whip != null) ? (pA.whip - pH.whip) : 0;
      const edgePts = clamp(eraDiff * 1.35 + whipDiff * 2.5, -3.5, 3.5);
      if (Math.abs(edgePts) >= 0.85) {
        if (edgePts > 0) {
          home.impact += edgePts;
          home.factors.unshift({ label: "Starter edge: " + pH.name, detail: fmtP(pH), sign: "+", weight: Math.round(edgePts * 100) / 100 });
          away.factors.unshift({ label: "Starter: " + pA.name, detail: fmtP(pA), sign: "-", weight: Math.round(edgePts * 100) / 100 });
        } else {
          away.impact += Math.abs(edgePts);
          away.factors.unshift({ label: "Starter edge: " + pA.name, detail: fmtP(pA), sign: "+", weight: Math.round(Math.abs(edgePts) * 100) / 100 });
          home.factors.unshift({ label: "Starter: " + pH.name, detail: fmtP(pH), sign: "-", weight: Math.round(Math.abs(edgePts) * 100) / 100 });
        }
      } else {
        away.factors.unshift({ label: "Starter: " + pA.name, detail: fmtP(pA), sign: "0", weight: 0 });
        home.factors.unshift({ label: "Starter: " + pH.name, detail: fmtP(pH), sign: "0", weight: 0 });
      }
      const avgEra = (pA.era + pH.era) / 2;
      if (avgEra <= 3.55) totalAdj = -0.45;
      else if (avgEra >= 4.75) totalAdj = 0.45;
    } else {
      if (pA && pA.name) away.factors.unshift({ label: "Starter: " + pA.name, detail: fmtP(pA), sign: "0", weight: 0 });
      else if (pH && pH.name) { away.impact -= 1.2; away.factors.unshift({ label: "Starter TBD", detail: "No probable pitcher announced", sign: "-", weight: 1.2 }); }
      if (pH && pH.name) home.factors.unshift({ label: "Starter: " + pH.name, detail: fmtP(pH), sign: "0", weight: 0 });
      else if (pA && pA.name) { home.impact -= 1.2; home.factors.unshift({ label: "Starter TBD", detail: "No probable pitcher announced", sign: "-", weight: 1.2 }); }
    }

    // Highlight confirmed top batters in lineup
    for (const [sdObj, abbr] of [[away, away.abbr], [home, home.abbr]]) {
      if (sdObj.lineup && sdObj.lineup.length) {
        const top = sdObj.lineup.slice(0, 4).map((b) => b.name + (b.ops != null ? " (" + b.ops.toFixed(3).replace(/^0/, "") + " OPS)" : ""));
        sdObj.factors.push({ label: abbr + " lineup (" + sdObj.lineup.length + " posted)", detail: "Top order: " + top.slice(0, 3).join(", "), sign: "+", weight: 0.3 });
      }
    }
    return totalAdj;
  }

  // ---- Main Game Analyzer ----
  function analyzeGame(L, g) {
    if (!g) return null;
    const awayAbbr = (g.away && g.away.abbr) || "AWAY";
    const homeAbbr = (g.home && g.home.abbr) || "HOME";
    const hasInj = !!(g.injuries && ((g.injuries.away && g.injuries.away.length) || (g.injuries.home && g.injuries.home.length)));
    const hasLead = !!(g.leaders && ((g.leaders.away && g.leaders.away.length) || (g.leaders.home && g.leaders.home.length)));
    const hasGoalies = !!(g.goalies && ((g.goalies.away && g.goalies.away.length) || (g.goalies.home && g.goalies.home.length)));
    const hasProb = !!(g.probables && ((g.probables.away && g.probables.away.length) || (g.probables.home && g.probables.home.length)));
    const hasMlb = !!g.mlbDepth;

    if (!hasInj && !hasLead && !hasGoalies && !hasProb && !hasMlb) {
      return {
        league: L,
        available: false,
        homeEdge: 0,
        totalEdge: 0,
        direction: "neutral",
        away: { abbr: awayAbbr, impact: 0, keyOut: [], questionable: [], starsActive: [], starter: null, lineup: null, factors: [] },
        home: { abbr: homeAbbr, impact: 0, keyOut: [], questionable: [], starsActive: [], starter: null, lineup: null, factors: [] },
        summary: "No player-level depth report available yet for this game.",
        source: L === "MLB" ? "MLB Stats API + ESPN" : "ESPN game summary",
      };
    }

    const away = analyzeTeamInjuries(L, awayAbbr, g.injuries ? g.injuries.away : [], g.leaders ? g.leaders.away : []);
    const home = analyzeTeamInjuries(L, homeAbbr, g.injuries ? g.injuries.home : [], g.leaders ? g.leaders.home : []);

    let extraTotal = 0;
    if (L === "NHL") extraTotal = applyNhlGoalies(g, away, home);
    if (L === "MLB") extraTotal = applyMlbDepth(g, away, home);

    const diff = home.impact - away.impact; // positive favors HOME
    const homeEdge = clamp(diff / 5.5, -1, 1);
    const totalEdge = clamp((away.totalImpact + home.totalImpact) / 1.5 + extraTotal, -1, 1);
    const direction = homeEdge >= 0.25 ? "home" : homeEdge <= -0.25 ? "away" : "neutral";

    // Plain-English 1-sentence game summary
    let summary;
    if (direction === "neutral") {
      summary = "Player depth is roughly even between " + awayAbbr + " and " + homeAbbr + ".";
    } else {
      const fav = direction === "home" ? home : away;
      const dog = direction === "home" ? away : home;
      const parts = [];
      const topStarOut = dog.keyOut.find((x) => x.isStar);
      if (L === "NHL" && fav.starter && dog.starter && fav.starter.svPct != null && dog.starter.svPct != null && (fav.starter.svPct - dog.starter.svPct) >= 0.010) {
        parts.push(fav.starter.name + " (" + fav.starter.svPct.toFixed(3).replace(/^0/, "") + " SV%) holds the goalie edge over " + dog.starter.name + " (" + dog.starter.svPct.toFixed(3).replace(/^0/, "") + " SV%)");
      } else if (L === "MLB" && fav.starter && dog.starter && fav.starter.era != null && dog.starter.era != null && (dog.starter.era - fav.starter.era) >= 0.65) {
        parts.push(fav.starter.name + " (" + fav.starter.era.toFixed(2) + " ERA) has the starting pitcher edge over " + dog.starter.name + " (" + dog.starter.era.toFixed(2) + " ERA)");
      }
      if (topStarOut) {
        parts.push(dog.abbr + " is missing " + topStarOut.name + " (" + topStarOut.status + ")");
      } else if (dog.keyOut.length > fav.keyOut.length) {
        parts.push(dog.abbr + " has " + dog.keyOut.length + " player" + (dog.keyOut.length === 1 ? "" : "s") + " out vs " + fav.keyOut.length + " for " + fav.abbr);
      }
      summary = "Player depth favors " + fav.abbr + (parts.length ? ": " + parts.join("; ") + "." : ".");
    }

    const source = L === "MLB"
      ? (hasMlb ? "MLB Stats API (pitchers & lineups) + ESPN injuries" : "ESPN game summary")
      : L === "NHL"
        ? "ESPN game summary (goalies, injuries & leaders)"
        : "ESPN game summary (injuries & team leaders)";

    return {
      league: L,
      available: true,
      homeEdge: Math.round(homeEdge * 1000) / 1000,
      totalEdge: Math.round(totalEdge * 1000) / 1000,
      direction,
      away,
      home,
      summary,
      source,
    };
  }

  // ---- Plus/Minus Stacking Layer on Top of Model Picks ----
  function applyToPicks(picks, depth, game) {
    if (!Array.isArray(picks) || !picks.length) return picks;
    const awayAbbr = (game && game.away && game.away.abbr) || "AWAY";
    const homeAbbr = (game && game.home && game.home.abbr) || "HOME";

    for (const p of picks) {
      const baseStars = p.baseStars != null ? p.baseStars : p.stars;
      p.baseStars = baseStars;

      if (!depth || !depth.available) {
        p.playerDepth = {
          direction: "neutral",
          ratingDelta: 0,
          baseStars,
          finalStars: baseStars,
          alignedScore: 0,
          summary: "No player-level depth report available yet.",
          note: "Player depth data is not posted yet for this game.",
          awayFactors: [],
          homeFactors: [],
        };
        continue;
      }

      const aligned = p.market === "total"
        ? (p.side === "over" ? depth.totalEdge : -depth.totalEdge)
        : (p.side === "home" ? depth.homeEdge : -depth.homeEdge);

      let direction = "neutral";
      let ratingDelta = 0;
      let finalStars = baseStars;
      let note = "";

      if (aligned >= 0.25) {
        direction = "plus";
        if (!p.noEdge && baseStars < 5) {
          ratingDelta = 1;
          finalStars = Math.min(5, baseStars + 1);
          note = "Boosted +1 star: " + (p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary);
        } else if (p.noEdge) {
          note = "Player depth agrees (" + (p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary) + "), but stars stay capped because the betting price has no value.";
        } else {
          note = "Player depth agrees with this top-rated pick: " + (p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary);
        }
      } else if (aligned <= -0.25) {
        direction = "minus";
        if (baseStars > 1) {
          ratingDelta = -1;
          finalStars = Math.max(1, baseStars - 1);
          note = "Lowered -1 star: " + (p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary);
        } else {
          note = "Caution: " + (p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary);
        }
      } else {
        note = p.market === "total"
          ? "Player depth does not strongly push this total Over or Under."
          : "Player depth is balanced between " + awayAbbr + " and " + homeAbbr + ".";
      }

      p.stars = finalStars;

      // Add to pros or cons (avoid duplicates if called twice)
      if (Array.isArray(p.pros)) p.pros = p.pros.filter((x) => x.key !== "playerDepth");
      if (Array.isArray(p.cons)) p.cons = p.cons.filter((x) => x.key !== "playerDepth");

      if (direction === "plus" && Array.isArray(p.pros)) {
        p.pros.unshift({
          key: "playerDepth",
          label: "Player depth (+)",
          weight: 0.15,
          src: "real",
          available: true,
          score: Math.round(aligned * 100) / 100,
          contribution: Math.round(aligned * 0.15 * 1000) / 1000,
          note: p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary,
        });
      } else if (direction === "minus" && Array.isArray(p.cons)) {
        p.cons.unshift({
          key: "playerDepth",
          label: "Player depth (−)",
          weight: 0.15,
          src: "real",
          available: true,
          score: Math.round(aligned * 100) / 100,
          contribution: Math.round(aligned * 0.15 * 1000) / 1000,
          note: p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary,
        });
      }

      p.playerDepth = {
        direction,
        ratingDelta,
        baseStars,
        finalStars,
        alignedScore: Math.round(aligned * 100) / 100,
        summary: p.market === "total" ? totalDepthNote(p.side, depth) : depth.summary,
        note,
        awayFactors: depth.away.factors.slice(0, 4).map((f) => f.label + " — " + f.detail),
        homeFactors: depth.home.factors.slice(0, 4).map((f) => f.label + " — " + f.detail),
      };
    }
    return picks;
  }

  function totalDepthNote(side, depth) {
    if (depth.totalEdge <= -0.25) {
      return "Key offensive absences or strong starters lean toward fewer points/goals (favors Under" + (side === "over" ? ", works against Over" : "") + ").";
    }
    if (depth.totalEdge >= 0.25) {
      return "Starting matchup leans toward higher scoring (favors Over" + (side === "under" ? ", works against Under" : "") + ").";
    }
    return "Player depth is neutral on the total.";
  }

  // ---- MLB Stats API Free Fetcher (works in browser & Node 18+) ----
  async function fetchMlbScheduleDepth(dateStr, fetchJsonFn) {
    const get = fetchJsonFn || (async (u) => {
      const r = await fetch(u);
      return r.ok ? r.json() : null;
    });
    const url = "https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=" + encodeURIComponent(dateStr) + "&hydrate=probablePitcher(note),lineups,team,linescore";
    const sched = await get(url);
    const games = (sched && sched.dates && sched.dates[0] && sched.dates[0].games) || [];
    if (!games.length) return { date: dateStr, offseason: true, games: [] };

    const seasonYear = String(dateStr).slice(0, 4);
    const personIds = new Set();
    for (const g of games) {
      const ap = g.teams?.away?.probablePitcher?.id;
      const hp = g.teams?.home?.probablePitcher?.id;
      if (ap) personIds.add(ap);
      if (hp) personIds.add(hp);
      for (const b of (g.lineups?.awayPlayers || []).slice(0, 5)) if (b.id) personIds.add(b.id);
      for (const b of (g.lineups?.homePlayers || []).slice(0, 5)) if (b.id) personIds.add(b.id);
    }

    const peopleMap = new Map();
    const idArr = [...personIds];
    // Batch in chunks of 60 to stay well within URL length limits
    for (let i = 0; i < idArr.length; i += 60) {
      const chunk = idArr.slice(i, i + 60).join(",");
      const pj = await get("https://statsapi.mlb.com/api/v1/people?personIds=" + chunk + "&hydrate=stats(group=[pitching,hitting],type=[season],season=" + seasonYear + ")");
      for (const p of (pj && pj.people) || []) peopleMap.set(p.id, p);
    }

    const pitcherInfo = (pp) => {
      if (!pp || !pp.id) return null;
      const full = peopleMap.get(pp.id);
      const st = (full && full.stats || []).find((s) => s.group?.displayName === "pitching")?.splits?.[0]?.stat || null;
      return {
        id: String(pp.id),
        name: pp.fullName || full?.fullName || null,
        note: pp.note || null,
        era: st ? num(st.era) : null,
        whip: st ? num(st.whip) : null,
        wins: st ? num(st.wins) : null,
        losses: st ? num(st.losses) : null,
        ip: st ? num(st.inningsPitched) : null,
      };
    };

    const lineupInfo = (arr) => {
      if (!Array.isArray(arr) || !arr.length) return null;
      return arr.map((b, idx) => {
        const full = peopleMap.get(b.id);
        const st = (full && full.stats || []).find((s) => s.group?.displayName === "hitting")?.splits?.[0]?.stat || null;
        return {
          order: idx + 1,
          id: b.id ? String(b.id) : null,
          name: b.fullName || null,
          pos: b.primaryPosition?.abbreviation || null,
          avg: st ? num(st.avg) : null,
          ops: st ? num(st.ops) : null,
          hr: st ? num(st.homeRuns) : null,
        };
      });
    };

    const outGames = games.map((g) => ({
      gamePk: g.gamePk,
      gameDate: g.gameDate,
      status: g.status?.detailedState || null,
      awayTeam: g.teams?.away?.team?.name || null,
      awayAbbr: g.teams?.away?.team?.abbreviation || null,
      homeTeam: g.teams?.home?.team?.name || null,
      homeAbbr: g.teams?.home?.team?.abbreviation || null,
      away: {
        pitcher: pitcherInfo(g.teams?.away?.probablePitcher),
        lineup: lineupInfo(g.lineups?.awayPlayers),
      },
      home: {
        pitcher: pitcherInfo(g.teams?.home?.probablePitcher),
        lineup: lineupInfo(g.lineups?.homePlayers),
      },
    }));

    return { date: dateStr, offseason: false, games: outGames };
  }

  function attachMlbDepth(espnGames, mlbResult) {
    if (!Array.isArray(espnGames) || !mlbResult || !Array.isArray(mlbResult.games)) return 0;
    let matched = 0;
    for (const g of espnGames) {
      const hit = mlbResult.games.find((m) =>
        (m.awayAbbr && g.away?.abbr && m.awayAbbr.toUpperCase() === g.away.abbr.toUpperCase() && m.homeAbbr && g.home?.abbr && m.homeAbbr.toUpperCase() === g.home.abbr.toUpperCase()) ||
        (m.awayTeam && g.away?.name && normName(m.awayTeam) === normName(g.away.name) && m.homeTeam && g.home?.name && normName(m.homeTeam) === normName(g.home.name))
      );
      if (hit) {
        g.mlbDepth = { gamePk: hit.gamePk, away: hit.away, home: hit.home };
        matched++;
      }
    }
    return matched;
  }

  const api = {
    analyzeGame,
    applyToPicks,
    fetchMlbScheduleDepth,
    attachMlbDepth,
    statusTier,
    shortStatus,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PlayerDepth = api;
})(typeof window !== "undefined" ? window : globalThis);
