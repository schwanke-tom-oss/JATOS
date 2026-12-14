#!/usr/bin/env python3
"""V169: Abgleich und Partner-Kalender. Basis = Repo-index.html V168, Ausgabe überschreibt index.html und sw.js."""
import sys, os
R = sys.argv[1] if len(sys.argv) > 1 else '.'
A = os.path.dirname(os.path.abspath(__file__))
ALT, NEU = 168, 169
URL = 'https://briefkasten.jatos-post.workers.dev'
h = open(os.path.join(R, 'index.html'), encoding='utf8').read()
def rep(a, b, n=1):
    global h
    assert h.count(a) == n, (a[:80], h.count(a)); h = h.replace(a, b)
assert 'abgEinstHtml' not in h
rep("connect-src https://raw.githubusercontent.com/schwanke-tom-oss/JATOS/kurse/", "connect-src " + URL + " https://raw.githubusercontent.com/schwanke-tom-oss/JATOS/kurse/")
rep("${typeof undoEinstHtml === 'function' ? undoEinstHtml() : ''}${kursEinstHtml()}", "${typeof abgEinstHtml === 'function' ? abgEinstHtml() : ''}${typeof undoEinstHtml === 'function' ? undoEinstHtml() : ''}${kursEinstHtml()}")
rep("${fIn('place', 'Ort', e.place || '')}${fTxt('note', 'Notiz', e.note || '')}`,", "${fIn('place', 'Ort', e.place || '')}${fTxt('note', 'Notiz', e.note || '')}${fChk('privat', '🔒 Privat (nicht mit Partner teilen)', !!e.privat)}`,")
rep("remind: v.remind === '' ? null : +v.remind, place: v.place, note: v.note });", "remind: v.remind === '' ? null : +v.remind, place: v.place, note: v.note, privat: !!v.privat });")
css = open(os.path.join(A, 'abgleich.css'), encoding='utf8').read(); js = open(os.path.join(A, 'v_abgleich.js'), encoding='utf8').read()
rep('</style>', css + '\n</style>')
rep('</body>', '<script>\n' + js + '\n</script>\n</body>')
rep(f'APP_V = {ALT}', f'APP_V = {NEU}')
open(os.path.join(R, 'index.html'), 'w', encoding='utf8').write(h)
sw = open(os.path.join(R, 'sw.js'), encoding='utf8').read()
assert f'const V = {ALT},' in sw and URL not in sw
sw = sw.replace(f'const V = {ALT},', f'const V = {NEU},')
sw = sw.replace("  if (u.origin === 'https://api.twelvedata.com'", "  // Briefkasten für Abgleich und Partner-Kalender (nur verschlüsselte Päckchen, nur wenn eingeschaltet)\n  if (u.origin === '" + URL + "') return;\n  if (u.origin === 'https://api.twelvedata.com'", 1)
assert URL in sw
open(os.path.join(R, 'sw.js'), 'w', encoding='utf8').write(sw)
print('ok', len(h))
