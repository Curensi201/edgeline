
p='js/app.js'; s=open(p).read()
i=s.index('      const hiSide = gap > 0 ? "home" : "away"')
j=s.index('      out.push({ L, g, a, gap: Math.abs(gap), head, line });', i)
print(s[i:j])
new = """      // Talk about the underdog getting the points when there is one, otherwise the favorite laying them.
      const dogSide = hiLine > 0 ? hiSide : loLineSide(o, hiSide);
      function loLineSide(o, hs) { return hs === "home" ? "away" : "home"; }
      const dogT = dogSide === "home" ? a.th : a.ta, othT = dogSide === "home" ? a.ta : a.th;
      const dogLine = dogSide === "home" ? o.spreadHome : -o.spreadHome;
      const dogProj = dogSide === "home" ? projH : -projH; // our projected margin for the underdog (negative = loses)
      const ab = (x) => Math.round(Math.abs(x));
      let head, line;
      if (dogLine > 0) {
        head = nick(dogT) + " +" + dogLine + " looks too generous";
        line = dogProj < -0.5 ? nick(othT) + " are favored by " + dogLine + ". We have them winning by about " + ab(dogProj) + "."
          : dogProj > 0.5 ? nick(othT) + " are favored by " + dogLine + ". We have " + nick(dogT) + " winning by about " + ab(dogProj) + "."
          : nick(othT) + " are favored by " + dogLine + ". We see a close to even game.";
      } else {
        const favSide = projH >= 0 ? "home" : "away";
        const favT = favSide === "home" ? a.th : a.ta;
        head = nick(favT) + " looks underrated at pick'em";
        line = "The line is a pick'em. We have " + nick(favT) + " winning by about " + ab(projH) + ".";
      }
"""
s=s[:i]+new+s[j:]
open(p,'w').write(s)
