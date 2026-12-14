/* ---------- V171: Ruhige Bühne, lebendiger JATOS ----------
   1. Ruhe: Burg und Mond treten beim Scrollen zurück, Kopfzeile kürzer, JATOS redet seltener.
   2. JATOS reagiert auf echte Ereignisse (Post, Nachtdienst, Einkauf fertig, Lauf-Rekord, Geburtstag).
   Immer nur eine Animation gleichzeitig, jede höchstens einmal je Ereignis. */
(function () {
  const ruhig = () => document.documentElement.classList.contains('kd-ruhig') || matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* --- Scrollen: Burg und Mond treten zurück --- */
  let rzRaf = 0;
  function rzSetzen() {
    rzRaf = 0; const sz = document.querySelector('.pxszene'); const hgt = sz ? sz.offsetHeight : 420;
    const r = Math.max(0, Math.min(1, scrollY / Math.max(200, hgt * .8)));
    document.documentElement.style.setProperty('--rz', r.toFixed(3));
  }
  addEventListener('scroll', () => { if (!rzRaf) rzRaf = requestAnimationFrame(rzSetzen); }, { passive: true });

  /* --- Kopfzeile: kurzer Hinweis, wo die Daten liegen --- */
  function geteilt() { try { const y = S.sync; return !!(y && y.an && Array.isArray(y.peers) && y.peers.some(q => q.ok)); } catch (e) { return false; } }
  function kopfText() {
    document.querySelectorAll('header.kopf .sample').forEach(el => {
      const t = geteilt() ? 'Verschlüsselt abgeglichen' : 'Nur auf diesem Gerät';
      if (el.textContent !== t) { el.textContent = t; el.classList.add('rz-pill'); }
    });
  }

  /* --- JATOS redet seltener: je Reiter höchstens alle 30 Minuten, insgesamt höchstens alle 3 Minuten --- */
  if (typeof jatosReaktion === 'function') {
    const _jr = jatosReaktion, zeit = {}; let letzte = 0;
    jatosReaktion = function (tab) {
      const j = Date.now(); if (j - letzte < 180000 || (zeit[tab] && j - zeit[tab] < 1800000)) return '';
      const m = _jr.apply(this, arguments); if (m) { letzte = j; zeit[tab] = j; } return m;
    };
  }

  /* --- Pixel-Bildchen (gleicher Stil wie JATOS) --- */
  const PAL = { K: '#14142b', W: '#f4f4f4', w: '#c9cfe0', G: '#f5c542', g: '#c9962a', B: '#3b5bdb', b: '#27408f', R: '#e8505b', r: '#a83240', P: '#ff8fb1', N: '#8a5a3c', n: '#5e3b26', Y: '#fff3b0', O: '#ff9f43', L: '#9fd3ff' };
  const SPR = {
    taube: ['....KKK.......', '...KWWWK......', '..KWWKWWK.....', 'KKKWWWWWKKK...', 'KOOWWWWWwwWK..', '.KKKWWWWWwwWKK', '...KwWWWWWWWK.', '....KKwKKYYYK.', '......KK.KYYK.', '.........KKK..'],
    muetze: ['.......KK...', '......KWWK..', '.....KBBK...', '....KBBBK...', '...KBBBBBK..', '..KBBGBBBBK.', '.KBBBBBBBBBK', 'KWWWWWWWWWWK', 'KKKKKKKKKKKK'],
    tuete: ['...KKKKK...', '..KN...NK..', '..KN...NK..', 'KKKKKKKKKKK', 'KNNNNNNNNNK', 'KNNGNNNnNNK', 'KNGGGNnnnNK', 'KNNGNNNnNNK', 'KNNNNNNNNNK', 'KnnnnnnnnnK', 'KKKKKKKKKKK'],
    schild: ['KKKKKKKKKKKKKK', 'KWWWWWWWWWWWWK', 'KWPPWRRWPPWRWK', 'KWWWWWWWWWWWWK', 'KWRWPPWRRWPPWK', 'KWWWWWWWWWWWWK', 'KKKKKKKKKKKKKK', '......KK......', '......Kn......', '......Kn......', '......Kn......'],
    schuh: ['.....KKKK...', '....KRRRRK..', '...KRWRWRK..', '..KRRRRRRK..', 'KKRRRRRRRRKK', 'KWWWWWWWWWWK', 'KKKKKKKKKKKK'],
    stern: ['....K....', '...KGK...', 'KKKKGKKKK', 'KGGGGGGGK', '.KGGGGGK.', '.KGGKGGK.', 'KGK...KGK', 'KK.....KK'],
    brief: ['KKKKKKKKKK', 'KWKWWWWKWK', 'KWWKWWKWWK', 'KWWWKKWWWK', 'KWWWWWWWWK', 'KKKKKKKKKK'],
  };
  function sprite(name, s) {
    const g = SPR[name], h = g.length, w = g[0].length; let r = '';
    g.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${PAL[ch]}"/>`; }));
    return `<svg viewBox="0 0 ${w} ${h}" width="${w * s}" height="${h * s}" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
  }

  /* --- Warteschlange: immer nur eine Szene --- */
  const Q = []; let laeuft = false;
  function spiel(ev) { Q.push(ev); if (!laeuft) naechste(); }
  function naechste() {
    const ev = Q.shift(); if (!ev) { laeuft = false; return; } laeuft = true;
    if (document.querySelector('.modal,.sheet-bg,.f3,.upd3') || document.hidden) { Q.unshift(ev); setTimeout(naechste, 4000); return; }
    try { ev(); } catch (e) {}
    setTimeout(naechste, 5200);
  }
  function buehne() {
    const sz = UI.tab === 'heute' && document.querySelector('.pxszene');
    if (sz) { const r = sz.getBoundingClientRect(); if (r.bottom > 120) return sz; }
    return null;
  }
  function zeige(name, art, msg) {
    if (msg && typeof jatosAktion === 'function') { try { jatosAktion(msg); } catch (e) {} }
    if (ruhig()) { if (msg && UI.tab !== 'heute' && typeof toast === 'function' && S.settings.jatos === false) toast(msg); return; }
    const sz = buehne(), el = document.createElement('div');
    el.className = 'rz-fx rz-' + art + (sz ? ' rz-in' : ' rz-frei'); el.innerHTML = sprite(name, sz ? 3 : 3);
    (sz || document.body).appendChild(el);
    setTimeout(() => el.remove(), art === 'flug' ? 4200 : 4600);
  }

  /* --- Ereignisse --- */
  const LSK = 'jatos.rz';
  function merk(k, v) { try { const o = JSON.parse(localStorage.getItem(LSK) || '{}'); if (v === undefined) return o[k]; o[k] = v; localStorage.setItem(LSK, JSON.stringify(o)); } catch (e) {} }

  // Post aus dem Briefkasten: Brieftaube
  if (typeof abgleich === 'function') {
    const _ab = abgleich;
    abgleich = async function () {
      const vor = (() => { try { return JSON.stringify([S.partner, S.shop, S.trips && S.trips.map(t => t.teilen ? t : 0)]).length; } catch (e) { return 0; } })();
      const r = await _ab.apply(this, arguments);
      try {
        const nach = JSON.stringify([S.partner, S.shop, S.trips && S.trips.map(t => t.teilen ? t : 0)]).length;
        if (vor && nach !== vor) spiel(() => zeige('taube', 'flug', 'Post ist da! Meine Brieftaube hat etwas Neues gebracht. 🕊️'));
      } catch (e) {}
      return r;
    };
  }

  function nachtdienst(t) {
    const sh = S.shifts && S.shifts[t]; if (!sh) return false;
    const s = typeof stype === 'function' ? stype(sh.type) : null; if (!s) return false;
    return /nacht/i.test(s.name || '') || (s.start && s.start >= '18:00') || (s.kz && /^N$/i.test(s.kz));
  }
  function pruefen() {
    if (S.settings && S.settings.jatos === false) return;
    const t = today();
    // Nachtdienst heute: Schlafmütze (einmal am Tag, nur auf Heute)
    try { if (UI.tab === 'heute' && merk('nacht') !== t && nachtdienst(t)) { merk('nacht', t); spiel(() => zeige('muetze', 'auf', 'Heute Nachtdienst. Ich hab schon mal die Schlafmütze aufgesetzt. 😴')); } } catch (e) {}
    // Einkaufsliste komplett abgehakt: Tüte
    try {
      const l = (S.shop || []).filter(x => x && !x.del), fertig = l.length > 0 && l.every(x => x.d);
      const key = l.map(x => x.id).sort().join(',');
      if (fertig && merk('shop') !== key) { merk('shop', key); spiel(() => zeige('tuete', 'auf', 'Alles eingekauft! Ich trag dir die Tüte. 🛍️')); }
      if (!fertig && merk('shop')) merk('shop', '');
    } catch (e) {}
    // Neuer Rekord beim Sport: Jubelrunde
    try {
      const pr = (S.workouts || []).filter(w => w && w.pr && w.pr.length && w.id), ids = pr.map(w => w.id), alt = merk('pr');
      if (!alt) merk('pr', ids);
      else { const neu = pr.filter(w => !alt.includes(w.id)); if (neu.length) { merk('pr', ids); const w = neu[neu.length - 1]; spiel(() => zeige(w.kind === 'lauf' || w.dist ? 'schuh' : 'stern', 'runde', `Neuer Rekord: ${w.pr[0]}! Ich dreh eine Ehrenrunde. 🏅`)); } }
    } catch (e) {}
    // Geburtstag einer 👥 Person: Schild hochhalten
    try {
      if (UI.tab === 'heute' && merk('geb') !== t) {
        const leute = S.sync && Array.isArray(S.sync.peers) ? S.sync.peers.filter(p => p.ok && p.art === 'person').map(p => (p.name || '').trim().toLowerCase()).filter(Boolean) : [];
        const b = (S.bdays || []).find(x => x.date && x.date.slice(5) === t.slice(5) && leute.includes((x.name || '').trim().toLowerCase()));
        if (b) { merk('geb', t); spiel(() => zeige('schild', 'auf', `${b.name} hat heute Geburtstag! Ich halte schon das Schild hoch. 🎉`)); }
      }
    } catch (e) {}
  }

  /* --- In die Darstellung einhängen --- */
  if (typeof render === 'function') {
    const _r = render;
    render = function () { const x = _r.apply(this, arguments); try { kopfText(); rzSetzen(); } catch (e) {} clearTimeout(render._rz); render._rz = setTimeout(pruefen, 2500); return x; };
  }
  setTimeout(() => { try { kopfText(); rzSetzen(); pruefen(); } catch (e) {} }, 3000);
  window.JATOS_RZ = { spiel, zeige, pruefen };
})();
