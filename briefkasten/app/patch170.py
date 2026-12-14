#!/usr/bin/env python3
"""V170: 👥 Leute (Status, Schalter je Person, Sport/Finanz-Termine, Einkaufsliste und Reisen gemeinsam).
Basis = Repo-index.html V169. Ersetzt den V169-Abgleich-Block (CSS + Script) durch die neue Fassung."""
import sys, os, re
R = sys.argv[1] if len(sys.argv) > 1 else '.'
A = os.path.dirname(os.path.abspath(__file__))
ALT, NEU = 169, 170
h = open(os.path.join(R, 'index.html'), encoding='utf8').read()
def rep(a, b, n=1):
    global h
    assert h.count(a) == n, (a[:80], h.count(a)); h = h.replace(a, b)
css = open(os.path.join(A, 'abgleich.css'), encoding='utf8').read(); js = open(os.path.join(A, 'v_abgleich.js'), encoding='utf8').read()
# alten Script-Block ersetzen
a = h.index('<script>\n/* ---------- Abgleich und Partner-Kalender (V169) ----------'); b = h.index('</script>', a)
h = h[:a] + '<script>\n' + js + '\n' + h[b:]
# altes CSS ersetzen
a = h.index('/* Abgleich und Partner-Kalender (V169) */'); b = h.index('</style>', a)
h = h[:a] + css + '\n' + h[b:]
rep('<button class="ibtn" data-act="settings" title="Einstellungen" aria-label="Einstellungen">⚙︎</button>', "${typeof leuteKnopfHtml === 'function' ? leuteKnopfHtml() : ''}<button class=\"ibtn\" data-act=\"settings\" title=\"Einstellungen\" aria-label=\"Einstellungen\">⚙︎</button>")
rep('<button class="ibtn" data-act="tripTeilen" data-id="${tr.id}" title="Reise teilen" aria-label="Reise teilen">📤</button>', "${typeof leuteReiseKnopf === 'function' ? leuteReiseKnopf(tr) : ''}<button class=\"ibtn\" data-act=\"tripTeilen\" data-id=\"${tr.id}\" title=\"Reise teilen\" aria-label=\"Reise teilen\">📤</button>")
rep(f'APP_V = {ALT}', f'APP_V = {NEU}')
open(os.path.join(R, 'index.html'), 'w', encoding='utf8').write(h)
sw = open(os.path.join(R, 'sw.js'), encoding='utf8').read()
assert f'const V = {ALT},' in sw; sw = sw.replace(f'const V = {ALT},', f'const V = {NEU},')
open(os.path.join(R, 'sw.js'), 'w', encoding='utf8').write(sw)
print('ok', len(h))
