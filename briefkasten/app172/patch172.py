import sys,os
src,dst=sys.argv[1],sys.argv[2]
d=os.path.dirname(os.path.abspath(__file__))
h=open(src,encoding='utf8').read()
assert h.count("APP_V = 171")==1
css=open(os.path.join(d,'design2.css'),encoding='utf8').read()
js=open(os.path.join(d,'v_design2.js'),encoding='utf8').read()
i=h.rfind('</style>'); h=h[:i]+css+'\n'+h[i:]
i=h.rfind('</body>'); h=h[:i]+'<script>\n'+js+'\n</script>\n'+h[i:]
h=h.replace("APP_V = 171","APP_V = 172")
open(dst,'w',encoding='utf8').write(h); print('ok',len(h))
