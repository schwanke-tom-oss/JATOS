/* ---------- Abgleich und Partner-Kalender (V169) ----------
   Briefkasten: https://briefkasten.jatos-post.workers.dev (Cloudflare, sieht nur verschlüsselte Päckchen).
   Schlüssel je Gerät in IndexedDB (nicht exportierbar, nicht in der Sicherung).
   Partner: bekommt Dienste + Termine (außer „privat“), wird bei mir nur angezeigt.
   Eigene Geräte: gleichen die Reiter mit Schalter an ab, je Eintrag gewinnt die neuere Änderung.
   Keine Fotos/Dokumente: Einträge mit eingebetteten Bildern bleiben auf dem Gerät. */
const ABG_URL = 'https://briefkasten.jatos-post.workers.dev/v1';
const ABG_MAX_JSON = 150000;          // Klartext je Päckchen (verschlüsselt + base64 < 256 KB)
const ABG_NEU_SENDEN_TAGE = 28;       // nicht quittierte Päckchen nach so vielen Tagen neu schicken
const ABG_FARBEN = ['#ff6b9a', '#4fd1c5', '#ffd166', '#b07cff', '#7aa2ff', '#ff8a4c'];
const ABG_REITER = {
  arbeit: { n: '💼 Arbeit, Schule', k: ['shiftTypes', 'shifts', 'abs', 'carry', 'carryH', 'wtasks', 'ratings', 'wnotes', 'sEv', 'school', 'sTag', 'ausb', 'dbFest', 'indSoll', 'taetig', 'beruf', 'dpMap', 'spFachZu', 'spKurz'] },
  planung: { n: '🗓️ Planung, Kalender, Einkauf', k: ['events', 'ecats', 'bdays', 'jahrestage', 'shop', 'shopHist', 'chores', 'meals', 'habits', 'notes', 'projects', 'gerichte'] },
  finanzen: { n: '💶 Finanzen', k: ['accounts', 'cats', 'tx', 'rec', 'goals', 'missions', 'wishes', 'debts', 'depot', 'dz', 'impRules'] },
  sport: { n: '🏃 Sport, Fitness, Essen', k: ['templates', 'workouts', 'body', 'essen', 'wasser', 'lmEigen', 'lmFav', 'sgoals', 'wplan', 'wplanTag', 'eigeneUeb', 'lziele'] },
  reisen: { n: '✈️ Reisen', k: ['trips', 'wmap'] },
  partner: { n: '💞 Kalender der Partner', k: ['partner'] },
};
const abgEnc = new TextEncoder(), abgDec = new TextDecoder();
const abgB64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const abgUnB64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
const abgZufall = n => abgB64(crypto.getRandomValues(new Uint8Array(n)));
async function abgHash(s) { return abgB64(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? abgEnc.encode(s) : s)); }
function abgKurzHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); }

/* ---- Zustand ---- */
function abgS() {
  if (!S.sync || typeof S.sync !== 'object') S.sync = {};
  const y = S.sync;
  if (!Array.isArray(y.peers)) y.peers = [];
  if (!y.reiter) y.reiter = { arbeit: true, planung: true, finanzen: true, sport: true, reisen: true, partner: true };
  if (!y.kts) y.kts = {};     // Zeitstempel je Eintrag (für „neuere gewinnt“)
  if (!y.lokal) y.lokal = {}; // zuletzt gesehener Stand je Eintrag (Hash), um eigene Änderungen zu erkennen
  if (!S.partner || typeof S.partner !== 'object') S.partner = {};
  return y;
}

/* ---- Schlüssel in IndexedDB ---- */
function abgIdb(mode, fn) {
  return new Promise((res, rej) => {
    const r = indexedDB.open('jatos-abgleich', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => { const t = r.result.transaction('kv', mode), st = t.objectStore('kv'); const q = fn(st); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); };
  });
}
let _abgKeys = null;
async function abgKeys(anlegen) {
  if (_abgKeys) return _abgKeys;
  let k = null; try { k = await abgIdb('readonly', st => st.get('keys')); } catch (e) {}
  if (!k && anlegen) {
    const sig = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const dh = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
    const pub = abgB64(await crypto.subtle.exportKey('raw', sig.publicKey));
    const dhPub = abgB64(await crypto.subtle.exportKey('raw', dh.publicKey));
    k = { sig, dh, pub, dhPub, id: (await abgHash(abgUnB64(pub))).slice(0, 32) };
    await abgIdb('readwrite', st => st.put(k, 'keys'));
  }
  if (k) _abgKeys = k;
  return k;
}

/* ---- Briefkasten ---- */
function abgSignText(r) {
  return ['JATOS1', r.op, r.pub, r.ts, r.nonce, r.to || '', r.body || '', r.invite || '',
    JSON.stringify(r.ids || []), JSON.stringify(r.add || []), JSON.stringify(r.remove || []), r.codeHash || ''].join('\n');
}
async function abgCall(r) {
  const k = await abgKeys(true);
  r = Object.assign({}, r, { pub: k.pub, ts: Date.now(), nonce: abgZufall(16) });
  r.sig = abgB64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.sig.privateKey, abgEnc.encode(abgSignText(r))));
  const res = await fetch(ABG_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r), cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' });
  let j = {}; try { j = await res.json(); } catch (e) {}
  if (!res.ok) { const err = new Error(j.err || ('Fehler ' + res.status)); err.status = res.status; throw err; }
  return j;
}

/* ---- Verschlüsselung zwischen zwei Geräten (ECDH + HKDF + AES-256-GCM) ---- */
const _abgAes = {};
async function abgAes(peerDhPub) {
  if (_abgAes[peerDhPub]) return _abgAes[peerDhPub];
  const k = await abgKeys(true);
  const pk = await crypto.subtle.importKey('raw', abgUnB64(peerDhPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const bits = await crypto.subtle.deriveKey({ name: 'ECDH', public: pk }, k.dh.privateKey, { name: 'HKDF' }, false, ['deriveKey']).catch(() => null);
  let aes;
  if (bits) {
    const salz = [k.dhPub, peerDhPub].sort().join('|');
    aes = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: abgEnc.encode(salz), info: abgEnc.encode('JATOS Abgleich 1') }, bits, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } else {
    // Ältere Browser ohne ECDH→HKDF: direkt AES aus ECDH
    aes = await crypto.subtle.deriveKey({ name: 'ECDH', public: pk }, k.dh.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  return (_abgAes[peerDhPub] = aes);
}
async function abgZu(peerDhPub, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await abgAes(peerDhPub), abgEnc.encode(JSON.stringify(obj)));
  const o = new Uint8Array(12 + ct.byteLength); o.set(iv); o.set(new Uint8Array(ct), 12);
  return 'E1.' + abgB64(o);
}
async function abgAuf(peerDhPub, body) {
  if (typeof body !== 'string' || !body.startsWith('E1.')) return null;
  const b = abgUnB64(body.slice(3));
  try { const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await abgAes(peerDhPub), b.slice(12)); return JSON.parse(abgDec.decode(pt)); }
  catch (e) { return null; } // falsch verschlüsselt oder verändert: verwerfen
}
async function abgPruefzahl(a, b) {
  const h = abgUnB64(await abgHash([a.pub, a.dhPub, b.pub, b.dhPub].sort().join('|')));
  const n = ((h[0] << 16) | (h[1] << 8) | h[2]) % 1000000;
  return String(n).padStart(6, '0').replace(/(\d{3})(\d{3})/, '$1 $2');
}

/* ---- Was wird geteilt? ---- */
function abgBildDrin(v) { const s = typeof v === 'string' ? v : JSON.stringify(v); return /data:(image|application|video|audio)\//.test(s) || s.length > 60000; }
// Partner: Dienste (ab 60 Tagen zurück) + Termine ohne „privat“
function abgPartnerStand() {
  const M = {}, ab = addD(today(), -60);
  for (const d in S.shifts || {}) {
    if (d < ab) continue; const s = S.shifts[d], t = s && stype(s.type); if (!t) continue;
    M['sh|' + d] = { code: t.code || '', name: t.name || '', start: s.aStart || t.start || '', end: s.aEnd || t.end || '', c: t.color || '' };
  }
  for (const d in S.abs || {}) { if (d < ab) continue; const a = S.abs[d]; if (a && typeof ABS !== 'undefined' && ABS[a.type]) M['ab|' + d] = { name: ABS[a.type].n, code: typeof absKz === 'function' ? absKz(a.type) : '', c: ABS[a.type].c }; }
  for (const e of S.events || []) {
    if (e.privat || e.cat === 'geb') continue; if (!e.rep && e.date < ab) continue; if (e.rep && e.until && e.until < ab) continue;
    M['ev|' + e.id] = { t: e.title || '', date: e.date, time: e.time || '', end: e.endTime || '', rep: e.rep || null, until: e.until || null, place: e.place || '' };
  }
  for (const e of S.sEv || []) {
    if (e.privat || (e.to || e.date) < ab) continue;
    const k = typeof SK !== 'undefined' ? (SK[e.cat] || SK.sonst) : null;
    M['se|' + e.id] = { t: (k ? k[2] + ' ' : '') + (e.title || (k ? k[0] : 'Termin')), date: e.date, to: e.to || null, time: e.time || '', end: e.endTime || '' };
  }
  return M;
}
// Eigene Geräte: alle eingeschalteten Reiter, je Eintrag
function abgEigenStand() {
  const y = abgS(), M = {};
  for (const r in ABG_REITER) {
    if (!y.reiter[r]) continue;
    for (const key of ABG_REITER[r].k) {
      const v = S[key]; if (v === undefined) continue;
      if (Array.isArray(v) && v.every(x => x && typeof x === 'object' && x.id != null)) {
        M[key + '|*'] = '[]'; // Platzhalter: Liste existiert
        for (const x of v) if (!abgBildDrin(x)) M[key + '|' + x.id] = x;
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        M[key + '|{}'] = '{}';
        for (const s in v) if (!abgBildDrin(v[s])) M[key + '|' + s] = v[s];
      } else if (!abgBildDrin(v)) M[key + '|='] = v;
    }
  }
  return M;
}
function abgSetzen(key, val) {
  const i = key.indexOf('|'), k = key.slice(0, i), sub = key.slice(i + 1);
  const erlaubt = Object.values(ABG_REITER).some(r => r.k.includes(k)); if (!erlaubt) return;
  if (sub === '=') { if (val !== null) S[k] = val; return; }
  if (sub === '*') { if (!Array.isArray(S[k])) S[k] = []; return; }
  if (sub === '{}') { if (!S[k] || typeof S[k] !== 'object' || Array.isArray(S[k])) S[k] = {}; return; }
  if (Array.isArray(S[k])) {
    const j = S[k].findIndex(x => x && String(x.id) === sub);
    if (val === null) { if (j >= 0) S[k].splice(j, 1); }
    else if (j >= 0) S[k][j] = val; else S[k].push(val);
  } else {
    if (!S[k] || typeof S[k] !== 'object') S[k] = {};
    if (val === null) delete S[k][sub]; else S[k][sub] = val;
  }
}

/* ---- Senden ---- */
// Änderungen gegenüber dem, was der Empfänger schon hat (quittiert + unterwegs)
function abgDiff(p, M, alleKts) {
  if (!p.hat) p.hat = {}; if (!p.unterwegs) p.unterwegs = [];
  const jetzt = Date.now();
  // Lange nicht quittiert: als verloren betrachten und neu schicken
  p.unterwegs = p.unterwegs.filter(u => jetzt - u.t < ABG_NEU_SENDEN_TAGE * 864e5);
  const bekannt = Object.assign({}, p.hat); for (const u of p.unterwegs) Object.assign(bekannt, u.h);
  const ops = [], h = {};
  for (const key in M) {
    const hv = abgKurzHash(JSON.stringify(M[key]));
    if (bekannt[key] !== hv) { ops.push([key, M[key], alleKts[key] || jetzt]); h[key] = hv; }
  }
  for (const key in bekannt) if (!(key in M) && bekannt[key] !== '-') { ops.push([key, null, alleKts[key] || jetzt]); h[key] = '-'; }
  return { ops, h };
}
async function abgSenden(p, art, ops, h) {
  let teil = [], groesse = 0; const pakete = [];
  for (const op of ops) { const l = JSON.stringify(op).length; if (teil.length && groesse + l > ABG_MAX_JSON) { pakete.push(teil); teil = []; groesse = 0; } teil.push(op); groesse += l; }
  if (teil.length) pakete.push(teil);
  for (const pk of pakete) {
    p.seq = (p.seq || 0) + 1;
    const hh = {}; for (const op of pk) hh[op[0]] = h[op[0]];
    await abgCall({ op: 'put', to: p.id, body: await abgZu(p.dhPub, { t: 'd', art, seq: p.seq, ops: pk }) });
    p.unterwegs.push({ seq: p.seq, t: Date.now(), h: hh });
  }
  return pakete.length;
}
function abgLokaleAenderungen() {
  // Eigene Änderungen seit dem letzten Mal erkennen und mit Zeitstempel versehen
  const y = abgS(), jetzt = Date.now(), M = abgEigenStand(), P = abgPartnerStand();
  const alle = Object.assign({}, M); for (const k in P) alle['P:' + k] = P[k];
  for (const key in alle) { const hv = abgKurzHash(JSON.stringify(alle[key])); if (y.lokal[key] !== hv) { y.lokal[key] = hv; y.kts[key] = jetzt; } }
  for (const key in y.lokal) if (!(key in alle)) { if (y.lokal[key] !== '-') { y.lokal[key] = '-'; y.kts[key] = jetzt; } }
  return { M, P };
}

/* ---- Empfangen ---- */
async function abgEmpfangen() {
  const y = abgS(); let neu = 0, runden = 0, partnerNeu = 0;
  while (runden++ < 10) {
    const r = await abgCall({ op: 'get' }); const pk = r.pk || []; if (!pk.length) break;
    const fertig = [];
    for (const x of pk) {
      const p = y.peers.find(q => q.id === x.sender && q.ok);
      if (!p) { // unbekannt: Kopplungsanfrage nur, solange der QR-Code offen ist; sonst liegen lassen
        if (_abgWarte && x.body && x.body[0] === '{') { fertig.push(x.id); await abgKopplungAntwort(x); }
        continue;
      }
      const m = await abgAuf(p.dhPub, x.body); fertig.push(x.id);
      if (!m) continue;
      p.zuletzt = Date.now();
      if (m.t === 'q') { // Quittung: Empfänger hat alles bis seq
        // Päckchen, die beim Abholen schon fast 30 Tage alt waren, können abgelaufen sein: dann nicht als angekommen zählen
        const bis = m.bis || 0, zeit = m.zeit || Date.now();
        for (const u of p.unterwegs || []) if (u.seq <= bis && zeit - u.t < 29 * 864e5) Object.assign(p.hat || (p.hat = {}), u.h);
        p.unterwegs = (p.unterwegs || []).filter(u => u.seq > bis); continue;
      }
      if (m.t === 'weg') { p.ok = false; p.weg = true; continue; }
      if (m.t !== 'd' || !Array.isArray(m.ops)) continue;
      p.empf = Math.max(p.empf || 0, m.seq || 0); p.empfZeit = Date.now(); p.warteErst = 0;
      if (m.art === 'partner' && p.art === 'partner') {
        const ziel = S.partner[p.id] || (S.partner[p.id] = { name: p.name, c: p.c, e: {} });
        ziel.name = p.name; ziel.c = p.c;
        for (const [key, val] of m.ops) { if (val === null) delete ziel.e[key]; else ziel.e[key] = val; partnerNeu++; }
      } else if (m.art === 'eigen' && p.art === 'eigen') {
        for (const [key, val, ts] of m.ops) {
          if ((y.kts[key] || 0) > ts) continue; // eigene Änderung ist neuer
          abgSetzen(key, val); y.kts[key] = ts; neu++;
          const hv = val === null ? '-' : abgKurzHash(JSON.stringify(val));
          y.lokal[key] = hv; (p.hat || (p.hat = {}))[key] = hv; // nicht zurückschicken
        }
      }
    }
    if (fertig.length) await abgCall({ op: 'ack', ids: fertig });
    if (pk.length < 200) break;
  }
  // Quittungen schicken
  for (const p of y.peers) if (p.ok && (p.empf || 0) > (p.quittiert || 0)) {
    try { await abgCall({ op: 'put', to: p.id, body: await abgZu(p.dhPub, { t: 'q', bis: p.empf, zeit: p.empfZeit || Date.now() }) }); p.quittiert = p.empf; } catch (e) {}
  }
  return { neu, partnerNeu };
}

/* ---- Abgleich starten (beim Start, Knopf, beim Verlassen der App) ---- */
let _abgLaeuft = false;
async function abgleich(still) {
  const y = abgS();
  if (_abgLaeuft || !y.an || !y.peers.some(p => p.ok)) return;
  if (!navigator.onLine) { if (!still) toast('Kein Internet, der Abgleich wartet.'); return; }
  const k = await abgKeys(false);
  if (!k) { y.an = false; y.peers = []; save(); if (!still) toast('Dieses Gerät hat keine Abgleich-Schlüssel mehr. Bitte neu koppeln.'); return; }
  _abgLaeuft = true; abgChip('läuft');
  try {
    const e = await abgEmpfangen();
    const { M, P } = abgLokaleAenderungen();
    const ktsP = {}; for (const kk in P) ktsP[kk] = y.kts['P:' + kk];
    let gesendet = 0;
    for (const p of y.peers) {
      if (!p.ok) continue;
      if (p.warteErst && Date.now() - p.warteErst < 864e5) continue; // neues Gerät: erst die Daten vom anderen abwarten
      if (p.art === 'partner') { const d = abgDiff(p, P, ktsP); if (d.ops.length) gesendet += await abgSenden(p, 'partner', d.ops, d.h); }
      else { const d = abgDiff(p, M, y.kts); if (d.ops.length) gesendet += await abgSenden(p, 'eigen', d.ops, d.h); }
    }
    y.zuletzt = Date.now(); y.fehler = null; save();
    if (e.neu || e.partnerNeu) render();
    abgChip(e.neu || e.partnerNeu ? '✓ ' + (e.neu ? e.neu + ' Änderungen übernommen' : 'Partner-Kalender aktuell') : (still ? '' : '✓ Alles aktuell'));
  } catch (err) {
    y.fehler = err.message; save(); abgChip('');
    if (!still) toast('Abgleich ging nicht: ' + err.message);
  } finally { _abgLaeuft = false; }
}
function abgChip(t) {
  let c = document.getElementById('abgchip');
  if (!t) { if (c) c.remove(); return; }
  if (!c) { c = document.createElement('div'); c.id = 'abgchip'; document.body.appendChild(c); }
  c.innerHTML = t === 'läuft' ? '<i class="kdreh">⟳</i> Abgleich …' : esc(t);
  if (t !== 'läuft') setTimeout(() => c.remove(), 1800);
}

/* ---- Kopplung per QR ---- */
let _abgWarte = null; // { code, art, bis, fertig }
async function abgKopplungAntwort(x) {
  // Erstes Päckchen eines neuen Geräts: {t:'pair', s, d, x:verschlüsselter Name}
  let m = null; try { m = JSON.parse(x.body); } catch (e) { return false; }
  if (!m || m.t !== 'pair' || typeof m.s !== 'string' || typeof m.d !== 'string') return false;
  if ((await abgHash(abgUnB64(m.s))).slice(0, 32) !== x.sender) return false;
  const info = await abgAuf(m.d, m.x); if (!info) return false;
  const k = await abgKeys(true), w = _abgWarte; _abgWarte = null;
  const zahl = await abgPruefzahl(k, { pub: m.s, dhPub: m.d });
  const art = w.art, name = String(info.n || (art === 'partner' ? 'Partner' : 'Mein Gerät')).slice(0, 30);
  if (w.fertig) w.fertig();
  const ja = await ask(`${art === 'partner' ? 'Partner' : 'Gerät'} „${name}“ möchte sich verbinden.\n\nPrüfzahl: ${zahl}\n\nSteht auf dem anderen Gerät dieselbe Zahl?`, 'Passt, verbinden', 'Stimmt nicht');
  if (!ja) return true;
  const y = abgS(); y.peers = y.peers.filter(p => p.id !== x.sender);
  y.peers.push({ id: x.sender, pub: m.s, dhPub: m.d, name, art, ok: true, c: ABG_FARBEN[y.peers.length % ABG_FARBEN.length], seit: today(), hat: {}, unterwegs: [], seq: 0 });
  y.an = true; save();
  await abgCall({ op: 'allow', add: [x.sender] });
  toast(`✓ Mit ${name} verbunden`); abgEinstNeu();
  setTimeout(() => abgleich(true), 300);
  return true;
}
function abgQrSvg(text) {
  const w = new ZXing.BrowserQRCodeSvgWriter(); const svg = w.write(text, 256, 256);
  if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', '0 0 256 256');
  svg.setAttribute('width', '256'); svg.setAttribute('height', '256');
  svg.setAttribute('style', 'background:#fff;border-radius:14px;display:block');
  return svg.outerHTML;
}
ACT.abgZeigen = async d => {
  if (!navigator.onLine) { toast('Zum Verbinden kurz Internet einschalten.'); return; }
  if (typeof ZXing === 'undefined') { toast('QR-Code geht hier nicht.'); return; }
  const art = d.art === 'eigen' ? 'eigen' : 'partner', k = await abgKeys(true), code = abgZufall(16);
  try { await abgCall({ op: 'invite', codeHash: await abgHash(code) }); } catch (e) { toast('Briefkasten nicht erreichbar: ' + e.message); return; }
  const name = (S.settings.name || '').trim() || 'JATOS';
  const text = 'JATOS1:' + [art === 'partner' ? 'p' : 'e', k.pub, k.dhPub, code, encodeURIComponent(name)].join(':');
  let zu = false;
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="sheet abg-qr"><div class="hd"><h2>${art === 'partner' ? '💞 Partner verbinden' : '📱 Eigenes Gerät verbinden'}</h2><button type="button" class="ibtn" data-x>✕</button></div>
    <div class="sub" style="margin-bottom:10px">${art === 'partner' ? 'Deine Partnerin öffnet JATOS > Einstellungen > Abgleich > „QR-Code scannen“ und fotografiert diesen Code.' : 'Auf dem anderen Gerät: Einstellungen > Abgleich > „QR-Code scannen“. Am Mac geht auch „Code einfügen“.'}</div>
    <div style="display:flex;justify-content:center">${abgQrSvg(text)}</div>
    <div class="row" style="justify-content:center;margin-top:10px"><button type="button" class="btn sec sm" data-kopie>Code kopieren</button></div>
    <div class="sub abg-warte" style="text-align:center;margin-top:10px"><i class="kdreh">⟳</i> Warte auf das andere Gerät … (10 Minuten gültig)</div></div>`;
  document.body.appendChild(m);
  const schliessen = () => { zu = true; _abgWarte = null; m.remove(); };
  m.querySelector('[data-x]').onclick = schliessen;
  m.addEventListener('click', e => { if (e.target === m) schliessen(); });
  m.querySelector('[data-kopie]').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Code kopiert'); } catch (e) { toast('Kopieren ging nicht'); } };
  _abgWarte = { art, bis: Date.now() + 10 * 60e3, fertig: () => { zu = true; m.remove(); } };
  // Während der Code offen ist, alle 3 Sekunden in den Briefkasten schauen
  while (!zu && Date.now() < _abgWarte.bis) {
    await new Promise(r => setTimeout(r, 3000)); if (zu || !_abgWarte) break;
    try {
      const r = await abgCall({ op: 'get' }); const fertig = [];
      for (const x of r.pk || []) {
        const p = abgS().peers.find(q => q.id === x.sender && q.ok);
        if (p) continue; // normale Päckchen später beim Abgleich
        fertig.push(x.id); if (await abgKopplungAntwort(x)) break;
      }
      if (fertig.length) await abgCall({ op: 'ack', ids: fertig });
    } catch (e) {}
  }
  if (!zu) { m.remove(); _abgWarte = null; toast('QR-Code abgelaufen. Bitte neu anzeigen.'); }
};
async function abgQrLesen(f) {
  const bmp = await createImageBitmap(f), hints = new Map(), Z = ZXing;
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.QR_CODE]); hints.set(Z.DecodeHintType.TRY_HARDER, true);
  const r = new Z.MultiFormatReader(); r.setHints(hints);
  for (const breite of [1200, 800, 1800]) {
    const sc = Math.min(1, breite / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * sc), h = Math.round(bmp.height * sc), c = document.createElement('canvas');
    c.width = w; c.height = h; c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    try { const res = r.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)))); if (res) return res.getText(); } catch (e) {}
  }
  return null;
}
async function abgCodeNutzen(text) {
  const t = String(text || '').trim().split(':');
  if (t[0] !== 'JATOS1' || t.length < 6 || !['p', 'e'].includes(t[1])) { toast('Das ist kein JATOS-Verbindungscode.'); return; }
  if (!navigator.onLine) { toast('Zum Verbinden kurz Internet einschalten.'); return; }
  const art = t[1] === 'p' ? 'partner' : 'eigen', pub = t[2], dhPub = t[3], code = t[4];
  let name = 'Partner'; try { name = decodeURIComponent(t[5]).slice(0, 30); } catch (e) {}
  const k = await abgKeys(true), id = (await abgHash(abgUnB64(pub))).slice(0, 32);
  if (id === k.id) { toast('Das ist der Code von diesem Gerät.'); return; }
  const zahl = await abgPruefzahl(k, { pub, dhPub });
  const y = abgS(); y.peers = y.peers.filter(p => p.id !== id);
  const p = { id, pub, dhPub, name: art === 'eigen' ? (name + ' (anderes Gerät)') : name, art, ok: false, c: ABG_FARBEN[y.peers.length % ABG_FARBEN.length], seit: today(), hat: {}, unterwegs: [], seq: 0 };
  try {
    await abgCall({ op: 'allow', add: [id] });
    const meinName = (S.settings.name || '').trim() || 'JATOS';
    await abgCall({ op: 'put', to: id, invite: code, body: JSON.stringify({ t: 'pair', s: k.pub, d: k.dhPub, x: await abgZu(dhPub, { n: meinName }) }) });
  } catch (e) { toast(e.status === 403 ? 'Code abgelaufen oder schon benutzt. Bitte auf dem anderen Gerät neu anzeigen.' : 'Briefkasten nicht erreichbar: ' + e.message); return; }
  const ja = await ask(`Prüfzahl: ${zahl}\n\nSteht auf dem anderen Gerät dieselbe Zahl? Dort auch „Passt“ tippen.${art === 'eigen' ? '\n\nWichtig: Dieses Gerät übernimmt danach die Daten vom anderen Gerät. Was hier in Arbeit, Planung, Finanzen, Sport und Reisen steht, wird ersetzt.' : ''}`, 'Passt, verbinden', 'Stimmt nicht');
  if (!ja) { try { await abgCall({ op: 'allow', remove: [id] }); } catch (e) {} return; }
  if (art === 'eigen') { abgLeeren(); p.warteErst = Date.now(); }
  p.ok = true; y.peers.push(p); y.an = true; save();
  toast(`✓ Mit ${name} verbunden`); abgEinstNeu(); render();
  setTimeout(() => abgleich(true), 1500);
}
function abgLeeren() {
  const y = abgS(), d = defaults();
  for (const r in ABG_REITER) for (const k of ABG_REITER[r].k) {
    if (k === 'partner') continue;
    const v = S[k];
    if (Array.isArray(v)) S[k] = [];
    else if (v && typeof v === 'object') S[k] = d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) ? JSON.parse(JSON.stringify(d[k])) : {};
    for (const key in y.lokal) if (key.startsWith(k + '|')) { delete y.lokal[key]; delete y.kts[key]; }
  }
  save();
}
ACT.abgScannen = () => {
  if (typeof ZXing === 'undefined') { toast('QR-Code lesen geht hier nicht.'); return; }
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return; toast('Lese den QR-Code …'); let t = null; try { t = await abgQrLesen(f); } catch (e) {} if (!t) { toast('Kein QR-Code erkannt. Bitte näher und gerade fotografieren.'); return; } abgCodeNutzen(t); };
  inp.click();
};
ACT.abgEinfuegen = () => {
  modal('Code einfügen', fTxt('code', 'Verbindungscode (beginnt mit JATOS1:)', ''), v => { abgCodeNutzen(v.code); }, { saveLabel: 'Verbinden' });
};
ACT.abgJetzt = () => abgleich(false);
ACT.abgEntfernen = async d => {
  const y = abgS(), p = y.peers.find(q => q.id === d.id); if (!p) return;
  if (!(await ask(`„${p.name}“ entfernen? Danach wird nichts mehr ausgetauscht${p.art === 'partner' ? ' und ihr Kalender verschwindet bei dir' : ''}.`, 'Entfernen'))) return;
  try { if (p.ok) await abgCall({ op: 'put', to: p.id, body: await abgZu(p.dhPub, { t: 'weg' }) }); } catch (e) {}
  try { await abgCall({ op: 'allow', remove: [p.id] }); } catch (e) { toast('Briefkasten nicht erreichbar, bitte später nochmal.'); return; }
  y.peers = y.peers.filter(q => q !== p); delete S.partner[p.id]; if (!y.peers.length) y.an = false; save(); render(); abgEinstNeu();
};
ACT.abgAn = (d, el) => { const y = abgS(); y.an = !!el.checked; save(); if (y.an) abgleich(false); };
ACT.abgReiter = (d, el) => { const y = abgS(); y.reiter[d.r] = !!el.checked; save(); };
ACT.abgFarbe = (d, el) => { const p = abgS().peers.find(q => q.id === d.id); if (!p) return; p.c = el.value; if (S.partner[p.id]) S.partner[p.id].c = el.value; save(); render(); };
ACT.abgInfo = () => {
  modal('🔒 So ist der Abgleich geschützt', `<div class="abg-info">
    <p>Alles wird auf deinem Gerät verschlüsselt (AES-256), bevor es losgeht. Der Briefkasten bei Cloudflare sieht nur Datensalat, keine Namen und keine Termine.</p>
    <p>Verbinden geht nur per QR-Code und Prüfzahl. Wer den Code nicht fotografiert hat, kann nichts einwerfen und nichts abholen.</p>
    <p>Abgeholte Päckchen löscht der Briefkasten sofort, nicht abgeholte nach 30 Tagen. Gefragt wird nur beim Start, beim Knopf „Jetzt abgleichen“ und beim Schließen der App.</p>
    <p>Fotos, Dokumente, Kontoauszüge und Health-Daten verlassen das Gerät nie. Deine Partnerin bekommt nur Dienste und Termine, Termine mit Haken „privat“ nie.</p>
    <p>Die Schlüssel stecken nur in diesem Gerät, nicht in der Sicherung. Neues Handy: Sicherung einspielen und einmal neu koppeln.</p></div>`, null);
};

/* ---- Einstellungen ---- */
function abgPeerHtml(p) {
  const wann = p.zuletzt ? 'zuletzt ' + new Date(p.zuletzt).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + new Date(p.zuletzt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : 'noch nichts empfangen';
  return `<div class="abg-peer">${p.art === 'partner' ? `<input type="color" value="${esc(p.c || '#ff6b9a')}" data-chg="abgFarbe" data-id="${esc(p.id)}" title="Farbe im Kalender">` : '<span class="abg-ic">📱</span>'}
    <div class="grow"><b>${esc(p.name)}</b><div class="sub">${p.art === 'partner' ? 'Partner · nur anzeigen' : 'Eigenes Gerät'} · ${p.weg ? 'hat die Verbindung beendet' : wann}</div></div>
    <button type="button" class="btn bad sm" data-act="abgEntfernen" data-id="${esc(p.id)}">Entfernen</button></div>`;
}
function abgEinstHtml() {
  const y = abgS(), hat = y.peers.length;
  return `<div id="abgEinst"><h3>🔄 Abgleich und Partner-Kalender</h3>
    <div class="sub" style="margin:-4px 0 8px">Teilt Dienste und Termine mit deiner Partnerin und gleicht deine eigenen Geräte ab, Ende-zu-Ende verschlüsselt. <a href="#" data-act="abgInfo">So ist es geschützt</a></div>
    ${hat ? `<label class="chk"><input type="checkbox" data-chg="abgAn" ${y.an ? 'checked' : ''}><span>Abgleich eingeschaltet (beim Start und beim Schließen)</span></label>` : ''}
    ${y.peers.map(abgPeerHtml).join('')}
    <div class="row wrap" style="margin:6px 0 8px"><button type="button" class="btn sec sm" data-act="abgZeigen" data-art="partner">💞 Partner verbinden</button><button type="button" class="btn sec sm" data-act="abgZeigen" data-art="eigen">📱 Eigenes Gerät verbinden</button><button type="button" class="btn sec sm" data-act="abgScannen">📷 QR-Code scannen</button><button type="button" class="btn sec sm" data-act="abgEinfuegen">Code einfügen</button></div>
    ${hat ? `<div class="row sb" style="align-items:center;margin-bottom:6px"><span class="sub">${y.zuletzt ? 'Zuletzt abgeglichen ' + new Date(y.zuletzt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'Noch nicht abgeglichen'}${y.fehler ? ' · ⚠️ ' + esc(y.fehler) : ''}</span><button type="button" class="btn sm" data-act="abgJetzt">⟳ Jetzt abgleichen</button></div>` : ''}
    ${y.peers.some(p => p.art === 'eigen') ? `<div class="sub" style="margin:6px 0 4px">Mit eigenen Geräten abgleichen:</div>${Object.entries(ABG_REITER).map(([r, o]) => `<label class="chk"><input type="checkbox" data-chg="abgReiter" data-r="${r}" ${y.reiter[r] ? 'checked' : ''}><span>${o.n}</span></label>`).join('')}<div class="sub" style="margin:-2px 0 10px">Fotos und Dokumente bleiben immer auf dem Gerät.</div>` : ''}
  </div>`;
}
function abgEinstNeu() { const el = document.getElementById('abgEinst'); if (el) el.outerHTML = abgEinstHtml(); }

/* ---- Partner im Kalender und auf Heute (nur anzeigen) ---- */
function abgPartnerItems(d) {
  const out = [];
  for (const pid in S.partner || {}) {
    // Auch auf eigenen Geräten, die den Partner-Kalender nur über den eigenen Abgleich bekommen
    const P = S.partner[pid], p = abgS().peers.find(q => q.id === pid) || {}; if (!P || !P.e) continue;
    const c = p.c || P.c || '#ff6b9a', wer = (p.name || P.name || 'Partner').split(' ')[0];
    const s = P.e['sh|' + d]; if (s) out.push({ k: 'pt', t: `${wer}: ${s.name}${s.start ? ` ${s.start}–${s.end}` : ''}`, c, code: s.code ? '♥' + s.code : '' });
    const a = P.e['ab|' + d]; if (a) out.push({ k: 'pt', t: `${wer}: ${a.name}`, c, code: a.code ? '♥' + a.code : '' });
    for (const key in P.e) {
      const e = P.e[key];
      if (key.startsWith('ev|')) { if (evOccurs({ date: e.date, rep: e.rep, until: e.until }, d)) out.push({ k: 'pt', t: `${wer}: ${e.t}`, time: e.time, end: e.end, c, cat: 'Partner' }); }
      else if (key.startsWith('se|')) { if (d >= e.date && d <= (e.to || e.date)) out.push({ k: 'pt', t: `${wer}: ${e.t}`, time: e.time, end: e.end, c, cat: 'Partner' }); }
    }
  }
  return out;
}
if (typeof dayItems === 'function') {
  const _abgDayItems = dayItems;
  dayItems = function (d) { const o = _abgDayItems.apply(this, arguments); try { if (S.partner && Object.keys(S.partner).length) o.push(...abgPartnerItems(d)); } catch (e) {} return o; };
}

/* ---- Start ---- */
setTimeout(() => { try { const y = abgS(); if (y.an && y.peers.some(p => p.ok)) abgleich(true); } catch (e) {} }, 2500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { try { const y = abgS(); if (y.an && y.peers.some(p => p.ok)) abgleich(true); } catch (e) {} } });
