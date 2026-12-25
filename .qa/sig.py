
p='js/app.js'; s=open(p).read()
a='gview: "cards"'
print(s.count(a))
s=s.replace(a,'gview: gamesViewEarly()',1)
i=s.index('  function gamesSignals(L, games) {')
j=s.index('\n  }\n', i)+4
new=open('.qa/signals.js').read()
s=s[:i]+new+s[j:]
a='segBind("gvSeg", "gview");'
print(s.count(a))
s=s.replace(a, a+'\n    const gvs = document.getElementById("gvSeg"); if (gvs) gvs.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { try { localStorage.setItem(GVKEY, b.dataset.k); } catch (e) {} }));',1)
open(p,'w').write(s)
