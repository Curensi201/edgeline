
p='js/app.js'
s=open(p).read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)==cnt, (a, s.count(a))
    s=s.replace(a,b)
rep('const SECTIONS = [["Games",', 'const SECTIONS = [["Today", ["today"], "today"], ["Games",')
rep('    const sec = SECTIONS.find((s) => s[1].includes(route.view)) || SECTIONS[0];',
    '    const sec = SECTIONS.find((s) => s[1].includes(route.view)) || SECTIONS[0];\n    const today = route.view === "today";\n    document.body.classList.toggle("today-page", today);')
a = '<a href="#/' + '$' + '{route.L}/' + '$' + '{first}" class="' + '$' + '{n === sec[0] ? "on" : ""}">' + '$' + '{n}</a>'
b = '<a href="' + '$' + '{first === "today" ? "#/today" : "#/" + route.L + "/" + first}" class="' + '$' + '{n === sec[0] ? "on" : ""}">' + '$' + '{n}</a>'
rep(a, b)
rep('<button class="' + '$' + '{L === route.L ? "on" : ""}" data-l=', '<button class="' + '$' + '{L === route.L && !today ? "on" : ""}" data-l=')
rep('route.view === "game" ? "odds" : route.view)); });', 'route.view === "game" || route.view === "today" ? "odds" : route.view)); });')
rep('    renderStrip();', '    renderStrip();\n    const stripEl = document.getElementById("scoreStrip"); if (stripEl && today) { stripEl.hidden = true; }')
open(p,'w').write(s)
h=open('index.html').read()
h=h.replace('<a class="brand" href="#/NFL/odds">','<a class="brand" href="#/today">')
open('index.html','w').write(h)
print('ok')
