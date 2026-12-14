import sys,re
src,dst=sys.argv[1],sys.argv[2]
h=open(src,encoding='utf8').read()
def rep(a,b,n=1):
    global h
    c=h.count(a); assert c==n,(a[:60],c); h=h.replace(a,b)
# Wetter: echte Temperatur merken (Feld 5 aus wetter.json), nicht die Uhrzeit
rep("const alt = S.wetter || {}, neu = { art, t, vor: alt.vor, seit: alt.seit };",
    "const alt = S.wetter || {}, neu = { art, t, temp: typeof best[5] === 'number' ? best[5] : null, vor: alt.vor, seit: alt.seit };")
rep("${w.t !== undefined && w.t !== null ? `, ${Math.round(w.t)} °C` : ''}",
    "${typeof w.temp === 'number' ? `, ${Math.round(w.temp)} °C` : ''}")
import os
d=os.path.dirname(os.path.abspath(__file__))
css=open(os.path.join(d,'fix.css'),encoding='utf8').read()
extra=[f for f in ['ruhe2.css'] if os.path.exists(os.path.join(d,f))]
for f in extra: css+='\n'+open(os.path.join(d,f),encoding='utf8').read()
i=h.rfind('</style>'); h=h[:i]+css+'\n'+h[i:]
js=[f for f in ['v_ruhe2.js'] if os.path.exists(os.path.join(d,f))]
for f in js:
    i=h.rfind('</body>'); h=h[:i]+'<script>\n'+open(os.path.join(d,f),encoding='utf8').read()+'\n</script>\n'+h[i:]
rep("APP_V = 170","APP_V = 171")
open(dst,'w',encoding='utf8').write(h); print('ok',len(h))
