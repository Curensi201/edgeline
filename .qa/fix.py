
import re
p = "/workspace/edgeline-home/js/app.js"
s = open(p).read()

# 1. Buzz: chip shows final stars without the depth change -> final stars shown everywhere
old = "const pd = p.playerDepth, up = pd.finalStars > pd.baseStars;"
new = """const pd = p.playerDepth;
      // v23.4 fix: "after" = the final stars shown everywhere (depth + public betting); "before" = the same final stars without the depth change, public betting still applied
      const clampS = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
      const baseS = p.baseStars != null ? p.baseStars : (pd.baseStars != null ? pd.baseStars : p.stars);
      const pbApplied = p.publicBets && p.publicBets.appliedDelta ? p.publicBets.appliedDelta : 0;
      const beforeS = clampS(baseS + clampS(pbApplied, -2, 2), 1, 5), afterS = p.stars;
      if (beforeS === afterS) continue;
      const up = afterS > beforeS;"""
assert s.count(old) == 1
s = s.replace(old, new)
old2 = "from: pd.baseStars, to: pd.finalStars,"
assert s.count(old2) == 1
s = s.replace(old2, "from: beforeS, to: afterS,")
old3 = "rec: isRec(p) || pd.baseStars >= 4"
assert s.count(old3) == 1
s = s.replace(old3, "rec: isRec(p) || beforeS >= 4")

# 2. hero reason
i = s.index("  function heroReason(L, g, p, a) {")
j = s.index("  // Alive trends that support this pick's side.")
hero = r'''  function heroReason(L, g, p, a) {
    const full = (t) => (t && (t.name || t.short)) || "";
    const pr = a.pr || {};
    const pts = L === "NHL" ? "goals" : L === "MLB" ? "runs" : "points";
    const unit = UNITW(L);
    const near = L === "NHL" || L === "MLB" ? 0.5 : L === "NFL" ? 2 : 1.5;
    // home/road records: the picked team's split at this venue vs the opponent's split at theirs
    const pct = (r) => { const m = String(r || "").match(/^(\d+)-(\d+)(?:-(\d+))?/); if (!m) return null; const w = +m[1], n = w + +m[2] + (m[3] ? +m[3] : 0); return n >= 3 ? w / n : null; };
    const splitBacks = (side) => {
      const mine = side === "home" ? a.th.rec.home : a.ta.rec.road, theirs = side === "home" ? a.ta.rec.road : a.th.rec.home;
      const x = pct(mine), y = pct(theirs);
      return x != null && y != null && x - y >= 0.1;
    };
    const withSplit = (txt, backs, them) => txt + (backs ? ", and the home and road records back " + them : "") + ".";
    if (p.market === "total") {
      if (pr.projAway == null) return projSentence(L, g, p, a);
      const t = rTot(pr), d = t - p.line, n = Math.abs(Math.round(d));
      const ou = p.side === "over" ? "Over" : "Under";
      if (Math.abs(d) < 0.5) return "We project about " + f1(t) + " " + unit + ", right around the " + p.line + " line.";
      const dir = d > 0 ? "higher" : "lower";
      return "We project about " + f1(t) + " " + unit + " in this game, " + (n >= 1 ? "about " + n : "a little") + " " + dir + " than the " + p.line + " line, which points to the " + ou + ".";
    }
    const side = p.side, t = side === "home" ? a.th : a.ta, o = side === "home" ? a.ta : a.th;
    const name = "the " + full(t), opp = "the " + full(o);
    if (pr.projHome == null) return projSentence(L, g, p, a);
    const m = rMar(pr), mine = side === "home" ? m : -m; // our projected margin for the picked team
    const r = Math.abs(Math.round(mine));
    if (p.market === "moneyline") {
      let txt;
      if (mine >= near) txt = "We see " + name + " winning by about " + r;
      else if (mine > -near) txt = "We see this game as close to even, with " + name + " just about level with " + opp;
      else txt = "We see " + opp + " winning by about " + r + ", but the price on " + name + " still leaves value";
      return withSplit(txt, splitBacks(side), "them");
    }
    const line = p.line;
    let txt;
    if (line > 0) {
      if (mine > near) txt = "We see " + name + " winning by about " + r + ", and they also get " + line + " " + pts;
      else if (mine >= -near) txt = "We see this game as nearly even, but " + name + " get " + line + " " + pts;
      else if (-mine < line) txt = "We see " + opp + " winning by about " + r + ", but " + name + " get " + line + " " + pts;
      else txt = "We see " + opp + " winning by about " + r + ", close to the " + line + " " + pts + " " + name + " get";
    } else if (line < 0) {
      const need = Math.abs(line);
      if (mine - need >= 1) txt = "We see " + name + " winning by about " + r + ", more than the " + need + " " + pts + " they have to win by";
      else txt = "We see " + name + " winning by about " + r + ", and they have to win by more than " + need;
    } else {
      txt = mine > near ? "The line is a pick'em, and we see " + name + " winning by about " + r : "The line is a pick'em, and we see this game as nearly even";
    }
    return withSplit(txt, splitBacks(side), "them");
  }
'''
s = s[:i] + hero + s[j:]

# 3. Think Twice wording
i = s.index("      let head, line;\n      if (dogLine > 0) {")
j = s.index("      out.push({ L, g, a, gap: Math.abs(gap), head, line });")
tw = r'''      let head, line;
      const may = " When a line is this far off, the market may know something.";
      if (dogLine > 0) {
        head = "Line looks off: " + nick(dogT) + " +" + dogLine;
        const fav = nick(othT) + " are favored by " + dogLine;
        if (gap > 0) {
          // the favorite is favored by more than we project: the underdog's points look too generous
          line = dogProj < -0.5 ? fav + ", but we have them winning by about " + ab(dogProj) + "." + may
            : dogProj > 0.5 ? fav + ", but we have " + nick(dogT) + " winning by about " + ab(dogProj) + "." + may
            : fav + ", but we see a close to even game." + may;
        } else {
          // we project a bigger margin than the line: the favorite is not favored by enough
          line = dogProj < -0.5 ? fav + ", but we have them winning by about " + ab(dogProj) + "." + may
            : fav + ", but we see a close to even game." + may;
        }
      } else {
        const favSide = projH >= 0 ? "home" : "away";
        const favT = favSide === "home" ? a.th : a.ta;
        head = "Line looks off: pick'em";
        line = "The line is a pick'em, but we have " + nick(favT) + " winning by about " + ab(projH) + "." + may;
      }
'''
s = s[:i] + tw + s[j:]
open(p, "w").write(s)
print("done")
