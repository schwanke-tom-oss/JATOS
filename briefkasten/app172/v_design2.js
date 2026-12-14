/* ---------- V172: Design-Paket 2 (Vorsilbe rz2) ----------
   Akzent je Reiter, Karte „Dein Tag“, kleinere Burg nach dem ersten Scrollen, Wetter-Zubehör für JATOS,
   Countdown-Momente, Dienstwoche, dreimal Antippen, spürbares Abhaken, weiche Reiterwechsel,
   Roadmap 06: Hinweis „laut Lang & Schwarz“ am Tagesplus. */
(function () {
  const ruhig = () => document.documentElement.classList.contains('kd-ruhig') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LSK = 'jatos.rz2';
  function merk(k, v) { try { const o = JSON.parse(localStorage.getItem(LSK) || '{}'); if (v === undefined) return o[k]; o[k] = v; localStorage.setItem(LSK, JSON.stringify(o)); } catch (e) {} }
  const RZ = () => window.JATOS_RZ;
  const jatosAn = () => !(S.settings && S.settings.jatos === false);

  /* ===== Roadmap 06: Tagesplus „laut Lang & Schwarz“ ===== */
  if (typeof dpFenster === 'function') {
    const _f = dpFenster;
    dpFenster = function (rg) { const r = _f.apply(this, arguments); if (rg === '1t' && r && r.lbl && !/L&S/.test(r.lbl)) r.lbl += ' · laut L&S ⓘ'; return r; };
  }
  document.addEventListener('click', e => {
    const z = e.target.closest && e.target.closest('.g-d,.fm3-t'); if (!z || !/laut L&S/.test(z.textContent)) return;
    const txt = 'Das Tagesplus kommt von Lang & Schwarz. Trade Republic rechnet mit einem anderen Vortageskurs, darum weicht es dort manchmal ein paar Euro ab. Dein Depotwert selbst stimmt.';
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = txt; document.body.appendChild(el); setTimeout(() => el.remove(), 6500);
  }, true);

  /* ===== 3. Burg nach dem ersten Scrollen des Tages kleiner ===== */
  addEventListener('scroll', () => { if (UI.tab === 'heute' && scrollY > 160 && merk('klein') !== today()) merk('klein', today()); }, { passive: true });
  function burgGroesse() {
    const sz = document.querySelector('.pxszene'); if (!sz) return;
    let fl = true; try { fl = PXJ.jstate().fl; } catch (e) {}
    const an = merk('klein') === today();
    sz.classList.toggle('rz2-klein-f', an && fl); sz.classList.toggle('rz2-klein-b', an && !fl);
  }

  /* ===== 2. Heute: Karte „Dein Tag“ ===== */
  function deinTag() {
    if (UI.tab !== 'heute' || document.querySelector('#app .rz2-tag')) return;
    const app = document.getElementById('app'); if (!app) return;
    const karten = [...app.querySelectorAll(':scope > .card, :scope > .tiles > .card, :scope > .tiles > .tile')];
    const titel = el => (el.querySelector('h2,h3,.k-t,.card-t,b,strong') || el).textContent.trim();
    const nimm = [], tiles = app.querySelector(':scope > .tiles');
    if (tiles) nimm.push(...tiles.children);
    for (const k of karten) { if (k.parentElement !== app) continue; const t = k.textContent.trim().slice(0, 40); if (/^📅\s*Termine|^🔔\s*Erinnerungen/.test(t)) nimm.push(k); }
    if (nimm.length < 2) return;
    const box = document.createElement('section'); box.className = 'card rz2-tag';
    box.innerHTML = `<div class="rz2-kopf"><span>Dein Tag</span><small>${typeof WD !== 'undefined' ? '' : ''}${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</small></div>`;
    const anker = tiles || nimm[0]; app.insertBefore(box, anker);
    for (const k of nimm) { k.classList.add('rz2-teil'); box.appendChild(k); }
    if (tiles && !tiles.children.length) tiles.remove();
  }

  /* ===== 1. Akzent je Reiter ===== */
  function akzent() { document.documentElement.dataset.rz2 = UI.tab; }

  /* ===== 4. Wetter-Zubehör für JATOS in der Burg ===== */
  const PAL = { K: '#14142b', W: '#f4f4f4', R: '#e8505b', r: '#a83240', B: '#3b5bdb', b: '#27408f', Y: '#ffd24a', y: '#c99a1e', G: '#3a3a4a', L: '#9fd3ff', N: '#5e3b26' };
  const SPR = {
    schirm: ['.....KKKK.....', '...KKRRRRKK...', '..KRRWRRWRRK..', '.KRRWRRRRWRRK.', 'KRRRRRRRRRRRRK', 'KKKKKKNKKKKKKK', '......N.......', '......N.......', '......N.......', '......N.......', '......N.KK....', '.......NN.....'],
    wolke: ['....KKKK......', '..KKWWWWKK....', '.KWWWWWWWWKKK.', 'KWWWWWWWWWWWWK', 'KWWWWWWWWWWWWK', '.KKKKKKKKKKKK.', '..W...W...W...', '....W...W...W.', '..W...W...W...'],
    sonne: ['......Y.......', '..Y...Y...Y...', '...Y.KKKK.Y...', '....KYYYYK....', 'YY.KKKKKKKK.YY', '...KGGKKGGK...', '...KYYYYYYK...', '....KYKKYK....', '...Y.KKKK.Y...', '..Y...Y...Y...', '......Y.......'],
    flocke: ['..W..', 'W.W.W', '.WWW.', 'W.W.W', '..W..'],
  };
  function svg(name, s) { const g = SPR[name]; let r = ''; g.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${PAL[ch]}"/>`; })); return `<svg viewBox="0 0 ${g[0].length} ${g.length}" width="${g[0].length * s}" height="${g.length * s}" shape-rendering="crispEdges">${r}</svg>`; }
  function wetterTeil() {
    const w = S.wetter; if (!w || !w.art || Date.now() - (w.t || 0) > 3 * 36e5) return null;
    const h = new Date().getHours();
    if (w.art === 'regen' || w.art === 'gewitter') return 'schirm';
    if (w.art === 'schnee') return 'wolke';
    if (w.art === 'klar' && h >= 9 && h < 17) return 'sonne';
    return null;
  }
  let wxEl = null, wxTeil = null, wxRaf = 0;
  function wxLauf() {
    wxRaf = 0; const sz = document.querySelector('.pxszene'), cv = document.getElementById('pxcv');
    if (!sz || !cv || UI.tab !== 'heute' || !jatosAn() || ruhig() || typeof PXJ === 'undefined') { if (wxEl) { wxEl.remove(); wxEl = null; } return; }
    const teil = wetterTeil(); if (!teil) { if (wxEl) { wxEl.remove(); wxEl = null; } return; }
    let st; try { st = PXJ.jstate(); } catch (e) { return; }
    let x, y, hoehe = 46, gr = 1, sichtbar = st.vis && !st.fl && !st.sit;
    if (sichtbar) { x = st.x; y = st.y; }
    else if (st.fl) { try { const i = PXJ.istate(); if (i && i.zone && !/halle|labor|bett/.test(i.zone) && i.sw > .45 && !/bett|tele|tepp|schlaf/.test(i.mode || '')) { sichtbar = true; x = 51.5 + .515 * i.x; y = 166.5 + .515 * (i.y - 224); hoehe = 60 * i.sw * .47; gr = Math.max(.55, i.sw * 1.1); } } catch (e) {} }
    if (!wxEl || wxTeil !== teil || wxEl.parentElement !== sz) { if (wxEl) wxEl.remove(); wxTeil = teil; wxEl = document.createElement('div'); wxEl.className = 'rz2-wx rz2-' + teil; wxEl.innerHTML = svg(teil, 1); sz.appendChild(wxEl); }
    const k = cv.clientWidth / 201, oy = cv.offsetTop;
    if (!sichtbar) { wxEl.style.opacity = '0'; } else {
      const g = SPR[teil], sk = k * gr, bob = Math.sin(performance.now() / 600) * 1.2;
      wxEl.style.opacity = '1';
      wxEl.style.transform = `translate(${Math.round(x * k - g[0].length * sk / 2)}px,${Math.round(oy + (y - hoehe - 3 + bob) * k - g.length * sk)}px) scale(${sk.toFixed(3)})`;
    }
    wxRaf = requestAnimationFrame(wxLauf);
  }
  function wxStart() { if (!wxRaf && UI.tab === 'heute') wxRaf = requestAnimationFrame(wxLauf); }

  /* ===== 7. Dreimal schnell antippen: seltene Animation ===== */
  let tips = [];
  document.addEventListener('pointerdown', e => {
    if (!e.target || e.target.id !== 'pxcv' || typeof PXJ === 'undefined') return;
    const j = Date.now(); tips = tips.filter(t => j - t < 900); tips.push(j);
    if (tips.length >= 3) {
      tips = []; const a = ['fros', 'feuer', 'salto', 'drache', 'sterne', 'tanz', 'jong'].filter(k => PXJ.akt[k]); const k = a[Math.floor(Math.random() * a.length)];
      try { PXJ.akt[k](); } catch (er) {}
      if (k === 'drache' || k === 'sterne') setTimeout(() => { try { jatosAktion('Psst, das war eine Geheim-Vorstellung! ✨'); } catch (er) {} }, 600);
    }
  }, true);

  /* ===== 8. Spürbares Abhaken ===== */
  const HAK = /^(shopToggle|packToggle|planToggle|ptToggle|choreDone|haDone|missDone|wtDone|anDone)$/;
  let hapEl = null;
  function haptik() {
    try { if (navigator.vibrate) { navigator.vibrate(12); return; } } catch (e) {}
    try { // iPhone (Safari 18+): ein Schalter-Häkchen löst ein kurzes Tippen aus
      if (!hapEl) { hapEl = document.createElement('label'); hapEl.className = 'rz2-hap'; hapEl.innerHTML = '<input type="checkbox" switch>'; hapEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(hapEl); }
      hapEl.click();
    } catch (e) {}
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]'); if (!b || !HAK.test(b.dataset.act)) return;
    haptik(); if (ruhig()) return;
    const zeile = b.closest('li,.row,.sh-i,.ek-i,.item,.hab,label') || b, r = zeile.getBoundingClientRect();
    if (r.height > 140 || r.width < 20) return;
    const g = zeile.cloneNode(true); g.classList.add('rz2-geist'); g.removeAttribute('data-act');
    Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.appendChild(g); setTimeout(() => g.remove(), 450);
  }, true);

  /* ===== 9. Weiche Übergänge zwischen Reitern ===== */
  if (typeof ACT !== 'undefined' && ACT.tab) {
    const _t = ACT.tab;
    ACT.tab = function (d) {
      if (!document.startViewTransition || ruhig() || UI.tab === d.v) return _t.apply(this, arguments);
      const reihe = ['finanzen', 'arbeit', 'planung', 'heute', 'sport', 'fitness', 'reisen', 'spiel'];
      const vor = reihe.indexOf(d.v) >= reihe.indexOf(UI.tab); document.documentElement.dataset.rz2dir = vor ? 'vor' : 'zur';
      const args = arguments, self = this;
      try { document.startViewTransition(() => { _t.apply(self, args); }); } catch (e) { _t.apply(self, args); }
    };
  }

  /* ===== 5. Countdown-Momente und 6. Dienstwoche ===== */
  function momente() {
    if (!jatosAn() || !RZ()) return;
    const t = today(), jetzt = new Date();
    // Dienstbeginn in höchstens 60 Minuten
    try {
      const sh = S.shifts && S.shifts[t], s = sh && typeof stype === 'function' ? stype(sh.type) : null;
      if (s && s.start && merk('dienst') !== t) {
        const [hh, mm] = s.start.split(':').map(Number), beginn = new Date(jetzt); beginn.setHours(hh, mm || 0, 0, 0);
        const min = Math.round((beginn - jetzt) / 60000);
        if (min > 0 && min <= 60) { merk('dienst', t); RZ().spiel(() => RZ().zeige('stern', 'auf', `In ${min} Minuten geht dein ${s.name || 'Dienst'} los. Ich zeig schon mal auf die Uhr! ⏰`)); }
      }
    } catch (e) {}
    // Zahltag
    try {
      if (typeof nextPayday === 'function' && nextPayday(addD(t, -1)) === t && merk('zahl') !== t) {
        merk('zahl', t); RZ().spiel(() => { muenzen(); RZ().zeige('stern', 'auf', 'Zahltag! Es regnet Taler. 💰'); });
      }
    } catch (e) {}
    // Reise morgen
    try {
      const m = addD(t, 1), tr = (S.trips || []).find(x => x.from === m);
      if (tr && merk('reise') !== tr.id + m) { merk('reise', tr.id + m); RZ().spiel(() => RZ().zeige('tuete', 'auf', `Morgen geht's los: ${tr.name}! Ich pack schon mal den Koffer. 🧳`)); }
    } catch (e) {}
    // Dienstwoche geschafft (Samstag/Sonntag, einmal je Woche)
    try {
      const wt = jetzt.getDay();
      if ((wt === 6 || wt === 0) && !(S.shifts && S.shifts[t]) && typeof dayWork === 'function') {
        const mo = addD(t, -((wt + 6) % 7)); if (merk('woche') !== mo) {
          let ist = 0; for (let i = 0; i < 5; i++) ist += dayWork(addD(mo, i)).ist || 0;
          if (ist >= 30) { merk('woche', mo); RZ().spiel(() => { try { if (UI.tab === 'heute' && PXJ.akt.bank) PXJ.akt.bank(); } catch (e) {} RZ().zeige('stern', 'auf', `Endlich Wochenende, ${Math.round(ist)} Stunden geschafft! Ich mach's mir auf der Bank gemütlich. 🪑`); }); }
        }
      }
    } catch (e) {}
  }
  function muenzen() {
    if (ruhig()) return; const sz = document.querySelector('.pxszene') || document.body;
    for (let i = 0; i < 18; i++) { const m = document.createElement('i'); m.className = 'rz2-taler'; m.style.left = (5 + Math.random() * 90) + '%'; m.style.animationDelay = (Math.random() * 1.4) + 's'; sz.appendChild(m); setTimeout(() => m.remove(), 3600); }
  }

  /* ===== Einhängen ===== */
  if (typeof render === 'function') {
    const _r = render;
    render = function () {
      const x = _r.apply(this, arguments);
      try { akzent(); burgGroesse(); deinTag(); wxStart(); } catch (e) {}
      clearTimeout(render._rz2); render._rz2 = setTimeout(momente, 3500);
      return x;
    };
  }
  setInterval(() => { try { momente(); } catch (e) {} }, 5 * 60000);
  setTimeout(() => { try { akzent(); burgGroesse(); deinTag(); wxStart(); momente(); } catch (e) {} }, 3200);
  window.JATOS_RZ2 = { momente, muenzen, wetterTeil, deinTag };
})();
