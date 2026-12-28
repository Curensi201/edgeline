// ============================================================================
// GLOSSARY + TOOLTIPS  —  one place for every abbreviation the app shows.
// Glossary.apply(root) wraps known abbreviations in <abbr class="gl"> after each render.
// Mouse: hover. Keyboard: Tab to it (focus). Touch: tap it (tap again or tap elsewhere to close).
// Any element with data-tip="..." uses the same tooltip (badges, sample markers, n/a).
// ============================================================================
(function (global) {
  // key: [full words, short plain explanation (optional)]
  const T = {
    // betting
    "ATS": ["Against the spread", "Wins and losses after the point spread is applied. A team “covers” when it beats the spread."],
    "SU": ["Straight up", "Plain win or loss, ignoring the spread."],
    "O/U": ["Over / Under", "Whether the combined score went over or under the betting total."],
    "O-U-P": ["Overs – Unders – Pushes", "How many games went over the total, under it, or landed exactly on it (push)."],
    "Over/Under": ["Over / Under", "Whether the combined score went over or under the betting total."],
    "ML": ["Moneyline", "A bet on who wins the game, no spread."],
    "EV": ["Expected value", "Average profit or loss per 1 unit bet if the model's probability is right. Positive = good price."],
    "Key number": ["Key number", "A final margin NFL games land on often, mostly 3 and 7 (also 6, 10, 14). A spread half a point either side of one decides a lot of bets."],
    "Factor lean": ["Factor agreement (0-100)", "How strongly EdgeLine's factors agree on a side. It is not a win chance. Stars show confidence; the Odds tag shows the price."],
    "Break-even": ["Break-even chance", "How often a bet at this price must win just to not lose money over time. -110 needs about 52.4%."],
    "RLM": ["Reverse line movement", "Most tickets are on one side but the line moves the other way."],
    "B2B": ["Back-to-back", "Playing on consecutive days."],
    "H2H": ["Head-to-head", "Games between these two teams."],
    "PK": ["Pick'em", "No favorite: the spread is 0."],
    "Fav": ["Favorite", "The team expected to win (minus spread)."],
    "Dog": ["Underdog", "The team expected to lose (plus spread)."],
    "Tix": ["Tickets", "Share of individual bets placed."],
    "Sprd": ["Spread", "Point spread."],
    "Tot": ["Total", "The over/under number for combined points."],
    "Pyth": ["Pythagorean win %", "Win rate a team “should” have from points scored and allowed. Big gaps vs the real record often shrink."],
    "Pyth %": ["Pythagorean win %", "Win rate a team “should” have from points scored and allowed. Big gaps vs the real record often shrink."],
    "Pythagorean": ["Pythagorean win %", "Win rate a team “should” have from points scored and allowed."],
    "L5": ["Last 5 games", ""], "L10": ["Last 10 games", ""],
    "W-L": ["Wins – losses", ""], "W-L-OTL": ["Wins – losses – overtime losses", ""], "OTL": ["Overtime losses", "Hockey losses in overtime or a shootout (worth 1 standings point)."],
    "OT": ["Overtime", ""], "SO": ["Shootout", ""],
    "PRA": ["Points + rebounds + assists", "One combined number for a player."],
    "UTC": ["Coordinated Universal Time", "World standard time. Pacific time is 8 hours behind in winter."],
    "TV": ["Television broadcast", ""],
    // general scoring
    "PF": ["Points for", "Points scored."], "PA": ["Points against", "Points allowed."],
    "PF/G": ["Points for per game", "Average points scored."], "PA/G": ["Points against per game", "Average points allowed."],
    "PTS": ["Points", ""], "Pts": ["Points", ""],
    "PPG": ["Points per game", "Average points scored each game."], "Opp PPG": ["Opponent points per game", "Average points allowed each game."], "OPP": ["Opponent", ""], "Opp": ["Opponent", ""],
    "GP": ["Games played", ""],
    // football
    "YDS": ["Yards", ""], "Yds": ["Yards", ""], "Yds/G": ["Yards per game", ""], "Y/G": ["Yards per game", ""], "Pass Y/G": ["Passing yards per game", ""], "Rush Y/G": ["Rushing yards per game", ""],
    "TD": ["Touchdown", ""], "TDs": ["Touchdowns", ""], "INT": ["Interception", "A pass caught by the defense."], "REC": ["Receptions", "Passes caught."], "CAR": ["Carries", "Running attempts."],
    "QB": ["Quarterback", ""], "RB": ["Running back", ""], "WR": ["Wide receiver", ""], "TE": ["Tight end", ""], "FB": ["Fullback", ""], "OL": ["Offensive lineman", ""], "OT ": ["Offensive tackle", ""],
    "LB": ["Linebacker", ""], "DE": ["Defensive end", ""], "DT": ["Defensive tackle", ""], "CB": ["Cornerback", ""], "QBR": ["Total quarterback rating", ""],
    "EPA": ["Expected points added", "How much a play raised or lowered a team's expected points. Higher is better on offense."],
    "EPA/play": ["Expected points added per play", "Average gain in expected points per play."],
    "Off EPA/play": ["Offensive expected points added per play", "Higher is better."], "Def EPA/play": ["Defensive expected points added per play", "Lower (more negative) is better."],
    // basketball
    "FG%": ["Field goal percentage", "Share of shots made."], "3P%": ["Three-point percentage", "Share of 3-point shots made."], "FT%": ["Free throw percentage", "Share of free throws made."],
    "REB": ["Rebounds", ""], "AST": ["Assists", ""], "TOV": ["Turnovers", ""], "STL": ["Steals", ""], "BLK": ["Blocks", ""],
    "ORtg": ["Offensive rating", "Points scored per 100 possessions."], "DRtg": ["Defensive rating", "Points allowed per 100 possessions (lower is better)."], "Net Rtg": ["Net rating", "Offensive minus defensive rating."],
    "eFG%": ["Effective field goal %", "Shooting % that counts a made 3 as 1.5 makes."], "Pace": ["Pace", "Possessions per 48 minutes."],
    // hockey
    "GF/G": ["Goals for per game", ""], "GA/G": ["Goals against per game", ""], "GAA": ["Goals against average", "Average goals a goalie allows per 60 minutes (lower is better)."], "SV%": ["Save percentage", "Share of shots on goal a goalie stops (higher is better)."], "SOG": ["Shots on goal", ""], "TOI": ["Time on ice", ""],
    "PP%": ["Power play percentage", "Share of power plays that produce a goal."], "PK%": ["Penalty kill percentage", "Share of opponent power plays stopped."],
    "Corsi %": ["Corsi percentage", "Share of all shot attempts a team takes while playing. Over 50% = controls play."],
    "xGF/60": ["Expected goals for per 60 minutes", "Quality-weighted chances created."], "xGA/60": ["Expected goals against per 60 minutes", "Quality-weighted chances allowed."],
    "PDO": ["PDO (shooting % + save %)", "Around 100 is normal; far above or below tends to swing back (luck)."],
    "LW": ["Left wing", ""], "RW": ["Right wing", ""],
    // baseball
    "RS/G": ["Runs scored per game", ""], "RA/G": ["Runs allowed per game", ""], "ERA": ["Earned run average", "Earned runs a pitching staff allows per 9 innings (lower is better)."],
    "OPS": ["On-base plus slugging", "Combined hitting measure; higher is better."], "WHIP": ["Walks + hits per inning pitched", "Lower is better."], "K/9": ["Strikeouts per 9 innings", ""],
    "LHP": ["Left-handed pitcher", ""], "RHP": ["Right-handed pitcher", ""], "SP": ["Starting pitcher", ""], "RP": ["Relief pitcher", ""], "DH": ["Designated hitter", ""],
    "1B": ["First base", ""], "3B": ["Third base", ""], "SS": ["Shortstop", ""], "LF": ["Left field", ""], "CF": ["Center field", ""], "RF": ["Right field", ""], "OF": ["Outfield", ""],
    // leagues
    "NFL": ["National Football League", ""], "NBA": ["National Basketball Association", ""], "NHL": ["National Hockey League", ""], "MLB": ["Major League Baseball", ""],
    "ESPN": ["ESPN", "TV network showing the game."],
  };
  const POS = { G: { NBA: "Guard", NHL: "Goalie", NFL: "Guard (offensive line)" }, F: { NBA: "Forward" }, C: { NBA: "Center", NHL: "Center", NFL: "Center (offensive line)", MLB: "Catcher" }, D: { NHL: "Defenseman" }, S: { NFL: "Safety" }, P: { MLB: "Pitcher", NFL: "Punter" }, K: { NFL: "Kicker" }, OT: { NFL: "Offensive tackle" } };
  let teamNames = {}, league = "NFL";
  const QUIET = new Set(["ESPN", "NFL", "NBA", "NHL", "MLB", "TV", "UTC", "DK"]); // tooltip, but no dotted underline (too common)
  const keys = Object.keys(T).filter((k) => !k.endsWith(" ")).sort((a, b) => b.length - a.length);
  const reEsc = (s) => s.replace(/[.*+?^$()|[\]\\{}\/]/g, "\\$&");
  let RE = null;
  function build() {
    const teamKeys = Object.keys(teamNames).filter((k) => !T[k]).sort((a, b) => b.length - a.length); // team abbreviations that are also terms (e.g. CAR) resolve to the team, see textFor
    RE = new RegExp("(?<![A-Za-z0-9])(" + keys.concat(teamKeys).map(reEsc).join("|") + ")(?![A-Za-z0-9%/])", "g");
  }
  function setTeams(L, teams) { league = L; teamNames = {}; for (const t of teams) if (t.abbr) teamNames[t.abbr] = t.name; build(); }
  const SKIP = new Set(["SCRIPT", "STYLE", "SELECT", "OPTION", "TEXTAREA", "INPUT", "ABBR", "BUTTON", "SVG"]);
  function textFor(k) {
    if (teamNames[k]) return [teamNames[k], ""]; // the current league's team wins (CAR = Carolina, not carries)
    if (T[k]) return T[k];
    return null;
  }
  function apply(root) {
    if (!root) return; if (!RE) build();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode(n) {
      if (!n.nodeValue || !/[A-Z%]/.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
      for (let p = n.parentNode; p && p !== root; p = p.parentNode) { if (SKIP.has(p.nodeName) || (p.classList && (p.classList.contains("gl") || p.hasAttribute("data-nogl")))) return NodeFilter.FILTER_REJECT; }
      return NodeFilter.FILTER_ACCEPT; } });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      const s = n.nodeValue; RE.lastIndex = 0; if (!RE.test(s)) continue; RE.lastIndex = 0;
      const frag = document.createDocumentFragment(); let last = 0, m;
      while ((m = RE.exec(s))) {
        const k = m[1]; const info = textFor(k); if (!info) continue;
        if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
        const ab = document.createElement("abbr"); ab.className = "gl" + (teamNames[k] || !T[k] || QUIET.has(k) ? " gl-q" : ""); ab.textContent = k; ab.dataset.g = k; ab.tabIndex = 0;
        frag.appendChild(ab); last = m.index + k.length;
      }
      if (last === 0) continue;
      if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
      const w = document.createElement("span"); w.className = "glw"; w.appendChild(frag); // one wrapper keeps flex/grid layouts intact
      n.parentNode.replaceChild(w, n);
    }
  }
  // ---- tooltip ----
  let tip, cur = null, hideT = null, showT = null, lastPD = 0;
  function ensure() { if (tip) return; tip = document.createElement("div"); tip.id = "gltip"; tip.setAttribute("role", "tooltip"); tip.hidden = true; document.body.appendChild(tip); }
  const escH = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function contentFor(el) {
    if (el.dataset.tip) return '<span class="tt-x">' + escH(el.dataset.tip) + "</span>";
    const k = el.dataset.g; let info = textFor(k);
    if (el.dataset.pos) { const p = POS[el.dataset.pos]; const full = p && (p[league] || Object.values(p)[0]); info = T[el.dataset.pos] && !full ? T[el.dataset.pos] : full ? [full, ""] : null; }
    if (!info) return null;
    return '<b class="tt-k">' + escH(k || el.dataset.pos || "") + '</b> <span class="tt-f">' + escH(info[0]) + "</span>" + (info[1] ? '<span class="tt-x">' + escH(info[1]) + "</span>" : "");
  }
  function show(el) {
    ensure(); const html = contentFor(el); if (!html) return;
    clearTimeout(hideT); cur = el; tip.innerHTML = html; tip.hidden = false; tip.style.left = "0px"; tip.style.top = "0px";
    el.setAttribute("aria-describedby", "gltip");
    const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight, vw = document.documentElement.clientWidth;
    let left = Math.max(8, Math.min(vw - tw - 8, r.left + r.width / 2 - tw / 2)); let top = r.top - th - 10; let below = false;
    if (top < 70) { top = r.bottom + 10; below = true; }
    tip.style.left = left + "px"; tip.style.top = top + "px"; tip.classList.toggle("below", below); // #gltip is position:fixed
    requestAnimationFrame(() => tip.classList.add("show"));
    tip.style.setProperty("--ax", Math.max(12, Math.min(tw - 12, r.left + r.width / 2 - left)) + "px");
  }
  function hide() { if (!tip) return; tip.classList.remove("show"); tip.hidden = true; if (cur) cur.removeAttribute("aria-describedby"); cur = null; }
  const TARGET = ".gl, [data-tip], [data-pos]";
  function init() {
    ensure();
    document.addEventListener("pointerover", (e) => { if (e.pointerType !== "mouse") return; const el = e.target.closest && e.target.closest(TARGET); if (!el) return; clearTimeout(showT); showT = setTimeout(() => show(el), 120); });
    document.addEventListener("pointerout", (e) => { if (e.pointerType !== "mouse") return; const el = e.target.closest && e.target.closest(TARGET); if (!el) return; clearTimeout(showT); hideT = setTimeout(hide, 80); });
    document.addEventListener("pointerdown", () => { lastPD = Date.now(); }, true);
    document.addEventListener("focusin", (e) => { if (Date.now() - lastPD < 600) return; /* focus from a tap or click: the click handler decides */ const el = e.target.closest && e.target.closest(TARGET); if (el && el.matches(TARGET)) show(el); });
    document.addEventListener("focusout", () => { hideT = setTimeout(hide, 80); });
    document.addEventListener("click", (e) => {
      const el = e.target.closest && e.target.closest(TARGET);
      if (el && !el.closest("a, button, summary, select, label")) { e.preventDefault(); if (cur === el && !tip.hidden) hide(); else show(el); return; }
      if (!el) hide();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
    window.addEventListener("scroll", () => { if (cur && !tip.hidden) hide(); }, { passive: true });
    window.addEventListener("hashchange", hide);
  }
  global.Glossary = { terms: T, apply, setTeams, init, show, hide };
})(window);
