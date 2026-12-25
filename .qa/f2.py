
p='js/app.js'; s=open(p).read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)==cnt,(a,s.count(a))
    s=s.replace(a,b)
rep('const TW_GAP = { NFL: 3, NBA: 4, NHL: 1, MLB: 1.5 };','const TW_GAP = { NFL: 3, NBA: 3.5, NHL: 1, MLB: 1.5 };')
# buzz: compute names with team nicknames
i=s.index('      const starsOut = pool.filter((k) => k.isStar);')
j=s.index('      const bet = p.market', i)
print(s[i:j])
new = """      const withTeam = [];
      for (const sd of ["away", "home"]) for (const k of ko(sd)) if (pool.includes(k)) withTeam.push({ k, t: sd === "home" ? a.th : a.ta });
      const starsOut = withTeam.filter((x) => x.k.isStar);
      const chosen = starsOut.length ? starsOut : withTeam.slice(0, 2);
      if (!chosen.length) continue;
      const names = chosen.map((x) => x.k.name);
      const teamNames = [...new Set(chosen.map((x) => nick(x.t)))];
      const who = names.length === 1 ? names[0] : names.slice(0, 2).join(" and ") + (names.length > 2 ? " and others" : "");
      const teamTxt = " for " + (teamNames.length === 1 ? teamNames[0] : teamNames.join(" and "));
"""
s=s[:i]+new+s[j:]
open(p,'w').write(s)
