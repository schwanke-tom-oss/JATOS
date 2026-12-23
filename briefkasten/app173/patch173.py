"""V172 -> V173: Knopf für das iPhone-Widget. Aufruf: python3 patch173.py <V172 index.html> <Ziel>"""
import sys, os
src, dst = sys.argv[1], sys.argv[2]
d = os.path.dirname(os.path.abspath(__file__))
h = open(src, encoding='utf8').read()
a = "${typeof abgEinstHtml === 'function' ? abgEinstHtml() : ''}"
assert h.count("APP_V = 172") == 1 and h.count(a) == 1
h = h.replace(a, a + "${typeof wgEinstHtml === 'function' ? wgEinstHtml() : ''}")
i = h.rfind('</body>')
h = h[:i] + '<script>\n' + open(os.path.join(d, 'v_widget.js'), encoding='utf8').read() + '\n</script>\n' + h[i:]
open(dst, 'w', encoding='utf8').write(h.replace("APP_V = 172", "APP_V = 173"))
