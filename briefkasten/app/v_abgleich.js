/* ---------- Abgleich, Leute und Partner-Kalender (V169, Leute ab V170) ----------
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
// Status beim Verbinden und was dann vorausgewählt geteilt wird (je Person änderbar)
const LEUTE_STATUS = {
  partner: { n: 'Partner', i: '💞', teil: { dienste: 1, termine: 1, schule: 1, sport: 1, finanz: 1, einkauf: 1 } },
  familie: { n: 'Familie', i: '👪', teil: { dienste: 1, termine: 1, schule: 0, sport: 0, finanz: 0, einkauf: 0 } },
  freund: { n: 'Freund', i: '🤝', teil: { dienste: 0, termine: 0, schule: 0, sport: 1, finanz: 0, einkauf: 0 } },
  kollege: { n: 'Arbeitskollege', i: '💼', teil: { dienste: 1, termine: 0, schule: 0, sport: 0, finanz: 0, einkauf: 0 } },
  schule: { n: 'Schulkollege', i: '🎓', teil: { dienste: 0, termine: 0, schule: 1, sport: 0, finanz: 0, einkauf: 0 } },
};
const LEUTE_TEIL = {
  dienste: ['🛡️ Dienste und Urlaub', 'Schichten, EU und DA im Kalender'],
  termine: ['🗓️ Termine', 'außer Termine mit Haken „privat“'],
  schule: ['🎓 Schultermine', 'Klausuren, Tests, Abgaben'],
  sport: ['🏃 Sport', 'Trainings mit Art, Strecke und Zeit, nur ansehen'],
  finanz: ['💶 Finanz-Termine', 'z. B. „Gehalt kommt“, „Miete geht ab“, ohne Beträge'],
  einkauf: ['🛒 Einkaufsliste', 'gemeinsam: beide können hinzufügen und abhaken'],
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
  // V169 kannte nur „Partner“: in Personen mit Status umwandeln
  for (const p of y.peers) if (p.art === 'partner') { p.art = 'person'; p.status = 'partner'; p.teil = Object.assign({}, LEUTE_STATUS.partner.teil); }
  for (const p of y.peers) if (p.art === 'person' && !p.teil) p.teil = Object.assign({}, (LEUTE_STATUS[p.status] || LEUTE_STATUS.freund).teil);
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
// Alles, was Personen ansehen können (je Person wird nach ihren Schaltern gefiltert)
const ABG_SICHT = { 'sh|': 'dienste', 'ab|': 'dienste', 'ev|': 'termine', 'se|': 'termine', 'ss|': 'schule', 'wo|': 'sport', 'fi|': 'finanz' };
function abgSichtStand() {
  const M = {}, ab = addD(today(), -60), bis = addD(today(), 120);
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
    const k = typeof SK !== 'undefined' ? (SK[e.cat] || SK.sonst) : null, schul = typeof SK_SCHULE !== 'undefined' && SK_SCHULE.includes(e.cat);
    M[(schul ? 'ss|' : 'se|') + e.id] = { t: (k ? k[2] + ' ' : '') + (e.title || (k ? k[0] : 'Termin')), date: e.date, to: e.to || null, time: e.time || '', end: e.endTime || '' };
  }
  for (const w of S.workouts || []) {
    if (!w.date || w.date < addD(today(), -90)) continue;
    M['wo|' + w.id] = { date: w.date, kind: w.kind || '', sart: w.sart || '', name: w.name || '', dist: w.dist || 0, dur: typeof woDauer === 'function' ? woDauer(w) || 0 : w.dur || 0 };
  }
  for (const r of S.rec || []) for (const d of recDates(r, ab, bis)) M['fi|' + r.id + '|' + d] = { t: (r.type === 'ein' ? '💶 ' : '💸 ') + (r.name || 'Buchung') + (r.type === 'ein' ? ' kommt' : ' geht ab'), date: d };
  return M;
}
function abgSichtFuer(p, V) { const M = {}; for (const key in V) { const f = ABG_SICHT[key.slice(0, 3)]; if (f && p.teil && p.teil[f]) M[key] = V[key]; } return M; }
// Gemeinsam bearbeitbar: Einkaufsliste (je Person per Schalter) und Reisen (je Reise ausgewählt)
const ABG_REISE_LOKAL = ['docs', 'exp', 'fotos', 'foto', 'erinnerung', 'teilen', 'von'];
function abgReiseWert(tr) {
  const t = JSON.parse(JSON.stringify(tr));
  const raus = o => { if (Array.isArray(o)) o.forEach(raus); else if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (k === 'tx') delete o[k]; else raus(o[k]); } };
  raus(t); for (const k of ABG_REISE_LOKAL) delete t[k];
  return abgBildDrin(t) ? null : t;
}
function abgGemeinsamStand() {
  const M = {};
  for (const x of S.shop || []) if (!abgBildDrin(x)) M['shop|' + x.id] = x;
  for (const tr of S.trips || []) if ((tr.teilen || []).length) { const v = abgReiseWert(tr); if (v) M['rt|' + tr.id] = v; }
  return M;
}
function abgGemeinsamFuer(p, G) {
  const M = {};
  for (const key in G) {
    if (key.startsWith('shop|')) { if (p.teil && p.teil.einkauf) M[key] = G[key]; }
    else if (key.startsWith('rt|')) { const tr = byId(S.trips, key.slice(3)); if (tr && (tr.teilen || []).includes(p.id)) M[key] = G[key]; }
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
        M[key + '|*'] = '[]';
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
// Geteilte Reise übernehmen: eigene Unterlagen, Ausgaben und Fotos bleiben
function abgReiseSetzen(id, val, von) {
  const j = (S.trips || []).findIndex(t => String(t.id) === id), alt = j >= 0 ? S.trips[j] : null;
  if (val === null) { if (alt) alt.teilen = (alt.teilen || []).filter(x => x !== von); return; }
  const neu = Object.assign({}, val, { id: val.id || id });
  if (alt) { for (const k of ABG_REISE_LOKAL) if (alt[k] !== undefined) neu[k] = alt[k]; S.trips[j] = neu; }
  else { neu.teilen = [von]; neu.von = von; (S.trips || (S.trips = [])).push(neu); }
  if (!(neu.teilen || []).includes(von)) neu.teilen = [...(neu.teilen || []), von];
}

/* ---- Senden ---- */
function abgDiff(p, M, alleKts) {
  if (!p.hat) p.hat = {}; if (!p.unterwegs) p.unterwegs = [];
  const jetzt = Date.now();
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
// Eigene Änderungen seit dem letzten Mal erkennen und mit Zeitstempel versehen
function abgLokaleAenderungen() {
  const y = abgS(), jetzt = Date.now(), M = abgEigenStand(), V = abgSichtStand(), G = abgGemeinsamStand();
  const alle = Object.assign({}, M, G); for (const k in V) alle['P:' + k] = V[k];
  for (const key in alle) { const hv = abgKurzHash(JSON.stringify(alle[key])); if (y.lokal[key] !== hv) { y.lokal[key] = hv; y.kts[key] = jetzt; } }
  for (const key in y.lokal) if (!(key in alle)) { if (y.lokal[key] !== '-') { y.lokal[key] = '-'; y.kts[key] = jetzt; } }
  return { M, V, G };
}

/* ---- Empfangen ---- */
function abgUebernehmen(p, key, val, ts) {
  // Neuere Änderung gewinnt; danach nicht an denselben zurückschicken
  const y = abgS();
  if ((y.kts[key] || 0) > ts) return false;
  if (key.startsWith('rt|')) abgReiseSetzen(key.slice(3), val, p.id); else abgSetzen(key, val);
  y.kts[key] = ts;
  const hv = val === null ? '-' : abgKurzHash(JSON.stringify(key.startsWith('rt|') ? abgReiseWert(byId(S.trips, key.slice(3)) || val) || val : val));
  y.lokal[key] = hv; (p.hat || (p.hat = {}))[key] = val === null ? '-' : abgKurzHash(JSON.stringify(val));
  return true;
}
async function abgEmpfangen() {
  const y = abgS(); let neu = 0, runden = 0, sichtNeu = 0;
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
      if (m.t === 'q') {
        const bis = m.bis || 0, zeit = m.zeit || Date.now();
        for (const u of p.unterwegs || []) if (u.seq <= bis && zeit - u.t < 29 * 864e5) Object.assign(p.hat || (p.hat = {}), u.h);
        p.unterwegs = (p.unterwegs || []).filter(u => u.seq > bis); continue;
      }
      if (m.t === 'weg') { p.ok = false; p.weg = true; delete S.partner[p.id]; for (const tr of S.trips || []) if (tr.teilen) tr.teilen = tr.teilen.filter(i => i !== p.id); sichtNeu++; continue; }
      if (m.t !== 'd' || !Array.isArray(m.ops)) continue;
      p.empf = Math.max(p.empf || 0, m.seq || 0); p.empfZeit = Date.now(); p.warteErst = 0;
      if ((m.art === 'person' || m.art === 'partner') && p.art === 'person') {
        const ziel = S.partner[p.id] || (S.partner[p.id] = { name: p.name, c: p.c, e: {} });
        ziel.name = p.name; ziel.c = p.c;
        for (const [key, val, ts] of m.ops) {
          if (ABG_SICHT[key.slice(0, 3)]) { if (val === null) delete ziel.e[key]; else ziel.e[key] = val; sichtNeu++; }
          else if (key.startsWith('shop|')) { if (p.teil && p.teil.einkauf && abgUebernehmen(p, key, val, ts)) neu++; }
          else if (key.startsWith('rt|')) { if (abgUebernehmen(p, key, val, ts)) neu++; }
        }
      } else if (m.art === 'eigen' && p.art === 'eigen') {
        for (const [key, val, ts] of m.ops) if (abgUebernehmen(p, key, val, ts)) neu++;
      }
    }
    if (fertig.length) await abgCall({ op: 'ack', ids: fertig });
    if (pk.length < 200) break;
  }
  for (const p of y.peers) if (p.ok && (p.empf || 0) > (p.quittiert || 0)) {
    try { await abgCall({ op: 'put', to: p.id, body: await abgZu(p.dhPub, { t: 'q', bis: p.empf, zeit: p.empfZeit || Date.now() }) }); p.quittiert = p.empf; } catch (e) {}
  }
  return { neu, sichtNeu };
}

/* ---- Abgleich starten (beim Start, Knopf, beim Verlassen der App) ---- */
let _abgLaeuft = false;
async function abgleich(still) {
  const y = abgS();
  if (_abgLaeuft || !y.an || !y.peers.some(p => p.ok)) return;
  if (!navigator.onLine) { if (!still) toast('Kein Internet, der Abgleich wartet.'); return; }
  const k = await abgKeys(false);
  if (!k) { y.an = false; y.peers = []; save(); if (!still) toast('Dieses Gerät hat keine Abgleich-Schlüssel mehr. Bitte neu verbinden.'); return; }
  _abgLaeuft = true; abgChip('läuft');
  try {
    const e = await abgEmpfangen();
    const { M, V, G } = abgLokaleAenderungen();
    for (const p of y.peers) {
      if (!p.ok) continue;
      if (p.warteErst && Date.now() - p.warteErst < 864e5) continue; // neues Gerät: erst die Daten vom anderen abwarten
      if (p.art === 'person') {
        const sicht = abgSichtFuer(p, V), Mp = Object.assign({}, abgGemeinsamFuer(p, G)), kts = {};
        for (const kk in sicht) { Mp[kk] = sicht[kk]; kts[kk] = y.kts['P:' + kk]; }
        for (const kk in Mp) if (!(kk in kts)) kts[kk] = y.kts[kk];
        const d = abgDiff(p, Mp, kts); if (d.ops.length) await abgSenden(p, 'person', d.ops, d.h);
      } else { const d = abgDiff(p, M, y.kts); if (d.ops.length) await abgSenden(p, 'eigen', d.ops, d.h); }
    }
    y.zuletzt = Date.now(); y.fehler = null; save();
    if (e.neu || e.sichtNeu) render();
    abgChip(e.neu ? '✓ ' + e.neu + ' Änderungen übernommen' : e.sichtNeu ? '✓ Kalender der Leute aktuell' : (still ? '' : '✓ Alles aktuell'));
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

/* ---- Verbinden per QR ---- */
let _abgWarte = null;
function leuteStatusWahl(titel, text, mitEigen, vorwahl) {
  // Fragt, als was die Person gespeichert wird. Ergebnis: Status-Schlüssel, 'eigen' oder null
  return new Promise(res => {
    let fertig = false; const ende = v => { if (!fertig) { fertig = true; res(v); } };
    const opts = [...Object.entries(LEUTE_STATUS).map(([k, s]) => [k, s.i + ' ' + s.n]), ...(mitEigen ? [['eigen', '📱 Mein eigenes Gerät (übernimmt alle Daten)']] : [])];
    modal(titel, `<div class="sub" style="margin:-4px 0 10px">${esc(text)}</div><div class="leute-wahl">${opts.map(([k, l], i) => `<label><input type="radio" name="status" value="${k}" ${k === (vorwahl || 'freund') ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`,
      v => { ende(v.status || null); }, { saveLabel: 'Weiter' });
    const m = _modalStack[_modalStack.length - 1]; if (m) new MutationObserver((_, o) => { if (!document.body.contains(m)) { o.disconnect(); setTimeout(() => ende(null), 50); } }).observe(document.body, { childList: true });
  });
}
async function abgKopplungAntwort(x) {
  // Erstes Päckchen eines neuen Geräts: {t:'pair', s, d, x:verschlüsselt {n, eigen}}
  let m = null; try { m = JSON.parse(x.body); } catch (e) { return false; }
  if (!m || m.t !== 'pair' || typeof m.s !== 'string' || typeof m.d !== 'string') return false;
  if ((await abgHash(abgUnB64(m.s))).slice(0, 32) !== x.sender) return false;
  const info = await abgAuf(m.d, m.x); if (!info) return false;
  const k = await abgKeys(true), w = _abgWarte; _abgWarte = null;
  const zahl = await abgPruefzahl(k, { pub: m.s, dhPub: m.d });
  const name = String(info.n || 'Neue Person').slice(0, 30), eigen = !!info.eigen || w.art === 'eigen';
  if (w.fertig) w.fertig();
  const ja = await ask(`${eigen ? 'Dein Gerät' : '„' + name + '“'} möchte sich verbinden.\n\nPrüfzahl: ${zahl}\n\nSteht auf dem anderen Gerät dieselbe Zahl?`, 'Passt, verbinden', 'Stimmt nicht');
  if (!ja) return true;
  let status = 'eigen';
  if (!eigen) { status = await leuteStatusWahl(`Wer ist ${name}?`, 'Danach legst du fest, was du mit dieser Person teilst. Du kannst es jederzeit ändern.', false, w.art === 'partner' ? 'partner' : null); if (!status) status = 'freund'; }
  const y = abgS(); y.peers = y.peers.filter(p => p.id !== x.sender);
  const p = { id: x.sender, pub: m.s, dhPub: m.d, name: eigen ? name + ' (anderes Gerät)' : name, art: eigen ? 'eigen' : 'person', ok: true, c: ABG_FARBEN[y.peers.length % ABG_FARBEN.length], seit: today(), hat: {}, unterwegs: [], seq: 0 };
  if (!eigen) { p.status = status; p.teil = Object.assign({}, LEUTE_STATUS[status].teil); }
  y.peers.push(p); y.an = true; save();
  await abgCall({ op: 'allow', add: [x.sender] });
  toast(`✓ Mit ${name} verbunden`); leuteNeu(); abgEinstNeu();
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
// Eigenen QR-Code bereitstellen und warten, bis jemand ihn scannt
async function abgQrStart(art, ziel, fertig) {
  const k = await abgKeys(true), code = abgZufall(16);
  await abgCall({ op: 'invite', codeHash: await abgHash(code) });
  const name = (S.settings.name || '').trim() || 'JATOS';
  const text = 'JATOS1:' + [art === 'eigen' ? 'e' : art === 'partner' ? 'p' : 'a', k.pub, k.dhPub, code, encodeURIComponent(name)].join(':');
  ziel.innerHTML = abgQrSvg(text); ziel.dataset.code = text;
  const w = _abgWarte = { art, bis: Date.now() + 10 * 60e3, fertig };
  (async () => {
    while (_abgWarte === w && Date.now() < w.bis && document.body.contains(ziel)) {
      await new Promise(r => setTimeout(r, 3000)); if (_abgWarte !== w || !document.body.contains(ziel)) break;
      try {
        const r = await abgCall({ op: 'get' }); const ab = [];
        for (const x of r.pk || []) { if (abgS().peers.find(q => q.id === x.sender && q.ok)) continue; ab.push(x.id); if (await abgKopplungAntwort(x)) break; }
        if (ab.length) await abgCall({ op: 'ack', ids: ab });
      } catch (e) {}
    }
    if (_abgWarte === w) _abgWarte = null;
    if (document.body.contains(ziel) && ziel.dataset.code === text) { ziel.dataset.code = ''; ziel.innerHTML = '<button type="button" class="btn sec sm" data-act="leuteQrNeu">Neuen QR-Code anzeigen</button>'; }
  })();
  return text;
}
ACT.abgZeigen = async d => {
  if (!navigator.onLine) { toast('Zum Verbinden kurz Internet einschalten.'); return; }
  if (typeof ZXing === 'undefined') { toast('QR-Code geht hier nicht.'); return; }
  const art = d.art === 'eigen' ? 'eigen' : d.art === 'partner' ? 'partner' : 'a';
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="sheet abg-qr"><div class="hd"><h2>${art === 'eigen' ? '📱 Eigenes Gerät verbinden' : '👥 Person verbinden'}</h2><button type="button" class="ibtn" data-x>✕</button></div>
    <div class="sub" style="margin-bottom:10px">${art === 'eigen' ? 'Auf dem anderen Gerät: 👥 auf Heute > „Scannen“. Am Mac geht auch „Code einfügen“.' : 'Die andere Person öffnet JATOS > 👥 auf Heute > „Scannen“ und fotografiert diesen Code.'}</div>
    <div class="abg-qrfeld" style="display:flex;justify-content:center;align-items:center;min-height:256px"><i class="kdreh">⟳</i></div>
    <div class="row" style="justify-content:center;margin-top:10px"><button type="button" class="btn sec sm" data-kopie>Code kopieren</button></div>
    <div class="sub" style="text-align:center;margin-top:10px">Der Code gilt 10 Minuten und nur einmal.</div></div>`;
  document.body.appendChild(m);
  const zu = () => { _abgWarte = null; m.remove(); };
  m.querySelector('[data-x]').onclick = zu; m.addEventListener('click', e => { if (e.target === m) zu(); });
  const feld = m.querySelector('.abg-qrfeld');
  m.querySelector('[data-kopie]').onclick = async () => { try { await navigator.clipboard.writeText(feld.dataset.code || ''); toast('Code kopiert'); } catch (e) { toast('Kopieren ging nicht'); } };
  try { await abgQrStart(art, feld, () => m.remove()); } catch (e) { m.remove(); toast('Briefkasten nicht erreichbar: ' + e.message); }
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
async function abgCodeNutzen(text, statusVorgabe) {
  const t = String(text || '').trim().split(':');
  if (t[0] !== 'JATOS1' || t.length < 6 || !['p', 'e', 'a'].includes(t[1])) { toast('Das ist kein JATOS-Verbindungscode.'); return; }
  if (!navigator.onLine) { toast('Zum Verbinden kurz Internet einschalten.'); return; }
  const pub = t[2], dhPub = t[3], code = t[4];
  let name = 'Neue Person'; try { name = decodeURIComponent(t[5]).slice(0, 30); } catch (e) {}
  const k = await abgKeys(true), id = (await abgHash(abgUnB64(pub))).slice(0, 32);
  if (id === k.id) { toast('Das ist der Code von diesem Gerät.'); return; }
  // Status zuerst wählen (beim eigenen Gerät steht er schon fest)
  let status = statusVorgabe || (t[1] === 'e' ? 'eigen' : t[1] === 'p' ? 'partner' : null);
  if (!status) status = await leuteStatusWahl(`Wer ist ${name}?`, 'Danach legst du fest, was du teilst. Du kannst es jederzeit ändern.', true, null);
  if (!status) return;
  const eigen = status === 'eigen';
  const zahl = await abgPruefzahl(k, { pub, dhPub });
  const y = abgS(); y.peers = y.peers.filter(p => p.id !== id);
  const p = { id, pub, dhPub, name: eigen ? (name + ' (anderes Gerät)') : name, art: eigen ? 'eigen' : 'person', ok: false, c: ABG_FARBEN[y.peers.length % ABG_FARBEN.length], seit: today(), hat: {}, unterwegs: [], seq: 0 };
  if (!eigen) { p.status = status; p.teil = Object.assign({}, LEUTE_STATUS[status].teil); }
  try {
    await abgCall({ op: 'allow', add: [id] });
    const meinName = (S.settings.name || '').trim() || 'JATOS';
    await abgCall({ op: 'put', to: id, invite: code, body: JSON.stringify({ t: 'pair', s: k.pub, d: k.dhPub, x: await abgZu(dhPub, { n: meinName, eigen }) }) });
  } catch (e) { toast(e.status === 403 ? 'Code abgelaufen oder schon benutzt. Bitte auf dem anderen Gerät neu anzeigen.' : 'Briefkasten nicht erreichbar: ' + e.message); return; }
  const ja = await ask(`Prüfzahl: ${zahl}\n\nSteht auf dem anderen Gerät dieselbe Zahl? Dort auch „Passt“ tippen.${eigen ? '\n\nWichtig: Dieses Gerät übernimmt danach die Daten vom anderen Gerät. Was hier in Arbeit, Planung, Finanzen, Sport und Reisen steht, wird ersetzt.' : ''}`, 'Passt, verbinden', 'Stimmt nicht');
  if (!ja) { try { await abgCall({ op: 'allow', remove: [id] }); } catch (e) {} return; }
  if (eigen) { abgLeeren(); p.warteErst = Date.now(); }
  p.ok = true; y.peers.push(p); y.an = true; save();
  toast(`✓ Mit ${name} verbunden`); leuteNeu(); abgEinstNeu(); render();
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
ACT.abgEinfuegen = () => { modal('Code einfügen', fTxt('code', 'Verbindungscode (beginnt mit JATOS1:)', ''), v => { abgCodeNutzen(v.code); }, { saveLabel: 'Verbinden' }); };
ACT.abgJetzt = () => abgleich(false);
ACT.abgEntfernen = async d => {
  const y = abgS(), p = y.peers.find(q => q.id === d.id); if (!p) return;
  if (!(await ask(`„${p.name}“ entfernen? Danach wird nichts mehr ausgetauscht${p.art === 'person' ? ', und ihr Kalender verschwindet bei dir' : ''}.`, 'Entfernen'))) return;
  try { if (p.ok) await abgCall({ op: 'put', to: p.id, body: await abgZu(p.dhPub, { t: 'weg' }) }); } catch (e) {}
  try { await abgCall({ op: 'allow', remove: [p.id] }); } catch (e) { toast('Briefkasten nicht erreichbar, bitte später nochmal.'); return; }
  y.peers = y.peers.filter(q => q !== p); delete S.partner[p.id];
  for (const tr of S.trips || []) if (tr.teilen) tr.teilen = tr.teilen.filter(i => i !== p.id);
  if (!y.peers.length) y.an = false; save(); render();
  _modalStack.slice().forEach(m => { if (m.querySelector && m.querySelector('[data-person]')) { m.remove(); _modalStack = _modalStack.filter(x => x !== m); } });
  leuteNeu(); abgEinstNeu();
};
ACT.abgAn = (d, el) => { const y = abgS(); y.an = !!el.checked; save(); if (y.an) abgleich(false); };
ACT.abgReiter = (d, el) => { const y = abgS(); y.reiter[d.r] = !!el.checked; save(); };
ACT.abgFarbe = (d, el) => { const p = abgS().peers.find(q => q.id === d.id); if (!p) return; p.c = el.value; if (S.partner[p.id]) S.partner[p.id].c = el.value; save(); render(); leuteNeu(); };
ACT.abgInfo = () => {
  modal('🔒 So ist das Teilen geschützt', `<div class="abg-info">
    <p>Alles wird auf deinem Gerät verschlüsselt (AES-256), bevor es losgeht. Der Briefkasten bei Cloudflare sieht nur Datensalat, keine Namen und keine Termine.</p>
    <p>Verbinden geht nur per QR-Code und Prüfzahl. Wer den Code nicht fotografiert hat, kann nichts einwerfen und nichts abholen.</p>
    <p>Jede Person bekommt nur, was du bei ihr eingeschaltet hast. Sie entscheidet selbst, was du von ihr siehst. Reisen gehen nur an die Leute, die du in der Reise auswählst.</p>
    <p>Abgeholte Päckchen löscht der Briefkasten sofort, nicht abgeholte nach 30 Tagen. Gefragt wird nur beim Start, beim Knopf „Jetzt abgleichen“ und beim Schließen der App.</p>
    <p>Fotos, Dokumente, Kontoauszüge, Beträge und Health-Daten gehen nie an andere Leute. Termine mit Haken „privat“ auch nicht.</p>
    <p>Die Schlüssel stecken nur in diesem Gerät, nicht in der Sicherung. Neues Handy: Sicherung einspielen und einmal neu verbinden.</p></div>`, null);
};

/* ---- 👥 Leute (Symbol auf Heute neben ⚙︎) ---- */
function leuteKnopfHtml() { const n = abgS().peers.filter(p => p.ok).length; return `<button class="ibtn leute-knopf" data-act="leute" title="Leute und Geräte" aria-label="Leute und Geräte">👥${n ? `<i class="leute-n">${n}</i>` : ''}</button>`; }
function leutePersonZeile(p) {
  const st = p.art === 'eigen' ? { i: '📱', n: 'Eigenes Gerät' } : LEUTE_STATUS[p.status] || LEUTE_STATUS.freund;
  const teilt = p.art === 'eigen' ? 'gleicht alles ab' : Object.keys(LEUTE_TEIL).filter(k => p.teil && p.teil[k]).map(k => LEUTE_TEIL[k][0].split(' ')[0]).join(' ') || 'nichts geteilt';
  const reisen = (S.trips || []).filter(t => (t.teilen || []).includes(p.id)).length;
  return `<button type="button" class="leute-p" data-act="leutePerson" data-id="${esc(p.id)}"><i class="leute-av" style="background:${esc(p.c || '#888')}">${esc((p.name || '?').slice(0, 1).toUpperCase())}</i><span class="grow"><b>${esc(p.name)}</b><span class="sub">${st.i} ${st.n}${p.weg ? ' · hat die Verbindung beendet' : ''}</span></span><span class="leute-teilt">${teilt}${reisen ? ' ✈️' + reisen : ''}</span></button>`;
}
function leuteListeHtml() {
  const y = abgS(), ps = y.peers.filter(p => p.ok || p.weg);
  if (!ps.length) return '<div class="sub" style="text-align:center;padding:10px 0">Noch niemand verbunden. Lass jemanden deinen Code scannen oder scanne seinen.</div>';
  const gruppen = [['eigen', '📱 Meine Geräte'], ...Object.entries(LEUTE_STATUS).map(([k, s]) => [k, s.i + ' ' + s.n])];
  return gruppen.map(([k, l]) => { const g = ps.filter(p => (p.art === 'eigen' ? 'eigen' : p.status) === k); return g.length ? `<div class="leute-gr">${l}</div>${g.map(leutePersonZeile).join('')}` : ''; }).join('');
}
function leuteNeu() { const el = document.getElementById('leuteListe'); if (el) el.innerHTML = leuteListeHtml(); const k = document.querySelector('.leute-knopf'); if (k) k.outerHTML = leuteKnopfHtml(); }
ACT.leute = async () => {
  const y = abgS();
  const m = document.createElement('div'); m.className = 'modal'; m.dataset.leute = '1';
  m.innerHTML = `<div class="sheet leute"><div class="hd"><h2>👥 Leute</h2><button type="button" class="ibtn" data-x>✕</button></div>
    <div class="leute-qr"><div class="abg-qrfeld" style="display:flex;justify-content:center;align-items:center;min-height:200px"><span class="sub">${navigator.onLine ? '<i class="kdreh">⟳</i> Dein QR-Code …' : 'Zum Verbinden kurz Internet einschalten.'}</span></div>
      <div class="sub" style="text-align:center;margin:8px 0">Mein Code: andere scannen ihn mit JATOS. Er gilt 10 Minuten und nur einmal.</div>
      <div class="row wrap" style="justify-content:center;gap:6px"><button type="button" class="btn sm" data-act="abgScannen">📷 Scannen</button><button type="button" class="btn sec sm" data-act="abgEinfuegen">Code einfügen</button><button type="button" class="btn sec sm" data-kopie>Code kopieren</button></div></div>
    <div id="leuteListe" style="margin-top:14px">${leuteListeHtml()}</div>
    ${y.peers.some(p => p.ok) ? `<div class="row sb" style="align-items:center;margin-top:12px"><span class="sub">${y.zuletzt ? 'Zuletzt abgeglichen ' + new Date(y.zuletzt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'Noch nicht abgeglichen'}</span><button type="button" class="btn sec sm" data-act="abgJetzt">⟳ Jetzt abgleichen</button></div>` : ''}
    <div class="sub" style="margin-top:10px;text-align:center"><a href="#" data-act="abgInfo">🔒 So ist es geschützt</a></div></div>`;
  document.body.appendChild(m); _modalStack.push(m);
  const zu = () => { _abgWarte = null; m.remove(); _modalStack = _modalStack.filter(x => x !== m); };
  m.querySelector('[data-x]').onclick = zu; m.addEventListener('click', e => { if (e.target === m) zu(); });
  const feld = m.querySelector('.abg-qrfeld');
  m.querySelector('[data-kopie]').onclick = async () => { try { await navigator.clipboard.writeText(feld.dataset.code || ''); toast('Code kopiert'); } catch (e) { toast('Kopieren ging nicht'); } };
  if (navigator.onLine && typeof ZXing !== 'undefined') { try { await abgQrStart('a', feld, null); } catch (e) { feld.innerHTML = '<span class="sub">Briefkasten nicht erreichbar.</span>'; } }
};
ACT.leuteQrNeu = async (d, el) => { const feld = el.closest('.abg-qrfeld'); if (!feld) return; feld.innerHTML = '<i class="kdreh">⟳</i>'; try { await abgQrStart('a', feld, null); } catch (e) { feld.innerHTML = '<span class="sub">Briefkasten nicht erreichbar.</span>'; } };
function leuteSichtHtml(p) {
  const P = S.partner[p.id], e = P && P.e ? P.e : {}, t = today();
  const n = { dienste: 0, termine: 0, sport: 0, finanz: 0 };
  const sport = [];
  for (const k in e) { const f = ABG_SICHT[k.slice(0, 3)]; if (f === 'sport') sport.push(e[k]); if (f && f in n) n[f]++; else if (f === 'schule') n.termine++; }
  sport.sort((a, b) => a.date < b.date ? 1 : -1);
  const naechster = Object.keys(e).filter(k => k.startsWith('sh|') && k.slice(3) >= t).sort()[0];
  return `<div class="leute-sicht">${naechster ? `<div>🛡️ Nächster Dienst: <b>${esc(fmtDs ? fmtDs(naechster.slice(3)) : naechster.slice(3))}</b> ${esc(e[naechster].name)} ${esc(e[naechster].start || '')}</div>` : ''}
    <div class="sub">${n.dienste} Dienste · ${n.termine} Termine · ${n.finanz} Finanz-Termine · ${sport.length} Trainings</div>
    ${sport.slice(0, 5).map(w => `<div class="leute-wo">🏃 ${esc(fmtDs ? fmtDs(w.date) : w.date)} · ${esc(w.name || w.sart || w.kind || 'Training')}${w.dist ? ' · ' + dec(w.dist, 1) + ' km' : ''}${w.dur ? ' · ' + secToStr(w.dur) : ''}</div>`).join('')}</div>`;
}
ACT.leutePerson = d => {
  const p = abgS().peers.find(q => q.id === d.id); if (!p) return;
  const eigen = p.art === 'eigen';
  modal(`${esc(p.name)}`, `<div data-person="${esc(p.id)}"></div>
    ${eigen ? `<div class="sub" style="margin-bottom:8px">Dein eigenes Gerät. Es gleicht die Reiter ab, die in Einstellungen > Abgleich eingeschaltet sind.</div>` : `
    ${fIn('name', 'Name', p.name)}
    ${fSel('status', 'Status', Object.entries(LEUTE_STATUS).map(([k, s]) => [k, s.i + ' ' + s.n]), p.status)}
    <div class="row" style="gap:10px;align-items:center;margin:-2px 0 10px"><span class="sub">Farbe im Kalender</span><input type="color" value="${esc(p.c || '#ff6b9a')}" data-chg="abgFarbe" data-id="${esc(p.id)}" style="width:34px;height:34px;border:0;border-radius:50%;padding:0;background:none"></div>
    <h3>Das teile ich mit ${esc(p.name.split(' ')[0])}</h3>
    ${Object.entries(LEUTE_TEIL).map(([k, [l, s]]) => `${fChk('t_' + k, l, !!(p.teil && p.teil[k]))}<div class="sub" style="margin:-6px 0 8px 30px">${s}</div>`).join('')}
    <div class="sub" style="margin:0 0 10px">✈️ Reisen teilst du in der Reise selbst über den Knopf 👥.</div>
    <h3>Das sehe ich von ${esc(p.name.split(' ')[0])}</h3>${leuteSichtHtml(p)}`}
    <div class="sub" style="margin:10px 0">Verbunden seit ${esc(p.seit ? fmtDs(p.seit) : '–')}${p.zuletzt ? ' · zuletzt etwas bekommen ' + new Date(p.zuletzt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</div>
    <button type="button" class="btn bad sm" data-act="abgEntfernen" data-id="${esc(p.id)}">Verbindung entfernen</button>`,
    eigen ? null : v => {
      p.name = (v.name || '').trim().slice(0, 30) || p.name; p.status = LEUTE_STATUS[v.status] ? v.status : p.status;
      p.teil = {}; for (const k in LEUTE_TEIL) p.teil[k] = v['t_' + k] ? 1 : 0;
      if (S.partner[p.id]) S.partner[p.id].name = p.name;
      save(); leuteNeu(); render(); setTimeout(() => abgleich(true), 200);
    }, {
      init: f => { const sel = f.status; if (sel) sel.onchange = () => { const t = LEUTE_STATUS[sel.value].teil; for (const k in LEUTE_TEIL) if (f['t_' + k]) f['t_' + k].checked = !!t[k]; }; }
    });
};

/* ---- Reise mit Leuten teilen (Knopf 👥 in der Reise) ---- */
function leuteReiseKnopf(tr) {
  const n = (tr.teilen || []).length;
  return `<button class="ibtn" data-act="leuteReise" data-id="${tr.id}" title="Mit Leuten gemeinsam planen" aria-label="Mit Leuten gemeinsam planen">👥${n ? `<i class="leute-n">${n}</i>` : ''}</button>`;
}
ACT.leuteReise = d => {
  const tr = byId(S.trips, d.id); if (!tr) return;
  const ps = abgS().peers.filter(p => p.ok && p.art === 'person');
  if (!ps.length) { toast('Noch niemand verbunden. Tippe auf Heute auf 👥.'); return; }
  modal(`👥 ${esc(tr.name || 'Reise')} gemeinsam planen`, `<div class="sub" style="margin:-4px 0 10px">Ausgewählte Leute sehen die Reise und können mitplanen: Stationen, Verbindungen, Hotels, Tagespläne. Unterlagen, Fotos und Ausgaben bleiben bei dir.</div>
    ${ps.map(p => fChk('p_' + p.id, `${(LEUTE_STATUS[p.status] || {}).i || ''} ${esc(p.name)}`, (tr.teilen || []).includes(p.id))).join('')}
    ${tr.von ? `<div class="sub" style="margin-top:8px">Diese Reise hat ${esc((abgS().peers.find(p => p.id === tr.von) || {}).name || 'jemand')} mit dir geteilt.</div>` : ''}`,
    v => { tr.teilen = ps.filter(p => v['p_' + p.id]).map(p => p.id); if (!abgS().an) abgS().an = true; save(); render(); setTimeout(() => abgleich(true), 200); }, { saveLabel: 'Fertig' });
};

/* ---- Einstellungen ---- */
function abgEinstHtml() {
  const y = abgS(), hat = y.peers.length;
  return `<div id="abgEinst"><h3>🔄 Abgleich und Leute</h3>
    <div class="sub" style="margin:-4px 0 8px">Leute und eigene Geräte verbindest du über 👥 auf Heute. Alles ist Ende-zu-Ende verschlüsselt. <a href="#" data-act="abgInfo">So ist es geschützt</a></div>
    <button type="button" class="btn sec sm" data-act="leute" style="margin-bottom:8px">👥 Leute öffnen${hat ? ' (' + y.peers.filter(p => p.ok).length + ')' : ''}</button>
    ${hat ? `<label class="chk"><input type="checkbox" data-chg="abgAn" ${y.an ? 'checked' : ''}><span>Abgleich eingeschaltet (beim Start und beim Schließen)</span></label>` : ''}
    ${y.peers.some(p => p.art === 'eigen') ? `<div class="sub" style="margin:6px 0 4px">Mit eigenen Geräten abgleichen:</div>${Object.entries(ABG_REITER).map(([r, o]) => `<label class="chk"><input type="checkbox" data-chg="abgReiter" data-r="${r}" ${y.reiter[r] ? 'checked' : ''}><span>${o.n}</span></label>`).join('')}<div class="sub" style="margin:-2px 0 10px">Fotos und Dokumente bleiben immer auf dem Gerät.</div>` : ''}
  </div>`;
}
function abgEinstNeu() { const el = document.getElementById('abgEinst'); if (el) el.outerHTML = abgEinstHtml(); }

/* ---- Leute im Kalender und auf Heute (nur anzeigen) ---- */
function abgPartnerItems(d) {
  const out = [];
  for (const pid in S.partner || {}) {
    // Auch auf eigenen Geräten, die die Kalender der Leute nur über den eigenen Abgleich bekommen
    const P = S.partner[pid], p = abgS().peers.find(q => q.id === pid) || {}; if (!P || !P.e) continue;
    const c = p.c || P.c || '#ff6b9a', wer = (p.name || P.name || 'Partner').split(' ')[0];
    const s = P.e['sh|' + d]; if (s) out.push({ k: 'pt', t: `${wer}: ${s.name}${s.start ? ` ${s.start}–${s.end}` : ''}`, c, code: s.code ? '♥' + s.code : '' });
    const a = P.e['ab|' + d]; if (a) out.push({ k: 'pt', t: `${wer}: ${a.name}`, c, code: a.code ? '♥' + a.code : '' });
    for (const key in P.e) {
      const e = P.e[key], pre = key.slice(0, 3);
      if (pre === 'ev|') { if (evOccurs({ date: e.date, rep: e.rep, until: e.until }, d)) out.push({ k: 'pt', t: `${wer}: ${e.t}`, time: e.time, end: e.end, c, cat: wer }); }
      else if (pre === 'se|' || pre === 'ss|') { if (d >= e.date && d <= (e.to || e.date)) out.push({ k: 'pt', t: `${wer}: ${e.t}`, time: e.time, end: e.end, c, cat: wer }); }
      else if (pre === 'wo|') { if (e.date === d) out.push({ k: 'pt', t: `${wer}: 🏃 ${e.name || e.sart || 'Training'}${e.dist ? ' ' + dec(e.dist, 1) + ' km' : ''}`, c, cat: wer }); }
      else if (pre === 'fi|') { if (e.date === d) out.push({ k: 'pt', t: `${wer}: ${e.t}`, c, cat: wer }); }
    }
  }
  return out;
}
if (typeof dayItems === 'function') {
  const _abgDayItems = dayItems;
  dayItems = function (d) { const o = _abgDayItems.apply(this, arguments); try { if (S.partner && Object.keys(S.partner).length) o.push(...abgPartnerItems(d)); } catch (e) {} return o; };
}

/* ---- Start ---- */
setTimeout(() => { try { const y = abgS(); save(); if (y.an && y.peers.some(p => p.ok)) abgleich(true); } catch (e) {} }, 2500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { try { const y = abgS(); if (y.an && y.peers.some(p => p.ok)) abgleich(true); } catch (e) {} } });
