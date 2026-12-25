import re
def blocks(f):
    h=open(f).read()
    return [m.group(1) for m in re.finditer(r'<style>(.*?)</style>',h,flags=re.S)]
def split_rules(css):
    css=re.sub(r'/\*.*?\*/','',css,flags=re.S)
    out=[];i=0;depth=0;start=0
    while i<len(css):
        c=css[i]
        if c=='{': depth+=1
        elif c=='}':
            depth-=1
            if depth==0:
                out.append(css[start:i+1].strip()); start=i+1
        i+=1
    return [r for r in out if r]
def scope_sel(sel):
    res=[]
    for s in sel.split(','):
        s=s.strip()
        if not s: continue
        if s in ('*',':root','body'): res.append('.today' if s!='*' else '.today, .today *'); continue
        if s.startswith('body'): s=s[4:]
        res.append('.today '+s if s else '.today')
    return ', '.join(res)
def scope(css):
    out=[]
    for r in split_rules(css):
        if r.startswith('@'):
            j=r.index('{'); head=r[:j]; inner=r[j+1:-1]
            out.append(head+'{'+'\n'.join(scope(inner))+'}')
        else:
            j=r.index('{'); sel=r[:j]; body=r[j:]
            out.append(scope_sel(sel)+body)
    return out
ph=blocks('/workspace/mock/espn/v4-390.html')
dk=blocks('/workspace/mock/espn/v4-1280.html')
# phone: all blocks; desktop: blocks common + desktop extras
phone='\n'.join(ph)
# desktop css = dk blocks
desk='\n'.join(dk)
res=['/* v23.4 Today hub: styles ported from the approved v4 mockup */']
res+= scope(phone)
res.append('@media (min-width:901px){')
res+= ['  '+x for x in scope(desk)]
res.append('}')
open('/workspace/edgeline-home/.qa/today-scoped.css','w').write('\n'.join(res)+'\n')
print(len(res))
