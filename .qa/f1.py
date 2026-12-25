
p='js/app.js'; s=open(p).read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)==cnt,(a,s.count(a))
    s=s.replace(a,b)
Q='"'
rep("    return '<a class=" + Q + "hero" + Q + " href=" + Q + "'", "    const heroLab = p.market === " + Q + "total" + Q + " ? lab : nick(p.side === " + Q + "home" + Q + " ? a.th : a.ta) + (p.market === " + Q + "spread" + Q + " ? " + Q + " " + Q + " + ln(p.line) : " + Q + " ML" + Q + ");\n    return '<a class=" + Q + "hero" + Q + " href=" + Q + "'")
rep("<div class=\"hb\"><div class=\"b\">' + esc(lab)", "<div class=\"hb\"><div class=\"b\">' + esc(heroLab)")
i=s.index('const teamLogoT')
j=s.index('\n', i)
print(s[i:j])
s=s[:i]+s[i:j].replace(' loading="lazy"','')+s[j:]
open(p,'w').write(s)
print('heroLab' in s)
