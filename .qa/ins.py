
p='js/app.js'
s=open(p).read()
t=open('.qa/today.js').read()
k='  const VIEWS = {'
assert s.count(k)==1
s=s.replace(k, t+'\n'+k,1)
old='''    if (p[0] === "sources") { route = { L: lastLeague || "NFL", view: "sources", id: null, tab: null }; return; } // v14'''
assert old in s
s=s.replace(old, old+'''
    if (!p[0] || p[0] === "today") { route = { L: lastLeague || "NFL", view: "today", id: null, tab: null }; return; } // v23.4: Today hub is the homepage
    if (p[0] === "proof") { route = { L: lastLeague || "NFL", view: "proof", id: null, tab: null }; return; }''')
s=s.replace('const VIEWS = { odds: viewOdds,','const VIEWS = { today: viewToday, odds: viewOdds,',1)
open(p,'w').write(s)
print("done")
