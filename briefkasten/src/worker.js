// JATOS Briefkasten (jatos-post.workers.dev)
// Nimmt nur verschlüsselte, unterschriebene Päckchen an und reicht sie weiter.
// Der Server kann nichts lesen: Inhalte werden auf dem Gerät verschlüsselt.
//
// Jedes Gerät hat ein ECDSA-P-256-Schlüsselpaar. Die Briefkasten-Nummer ist
// b64url(SHA-256(öffentlicher Schlüssel roh)) gekürzt auf 32 Zeichen.
// Jede Anfrage trägt den öffentlichen Schlüssel, Zeitstempel, Einmalwert und
// Unterschrift über den Anfrage-Text.

const ORIGINS = [
  'https://schwanke-tom-oss.github.io',
];
const MAX_BODY = 256 * 1024;        // Größe je Päckchen (verschlüsselt, base64)
const MAX_REQ = 300 * 1024;         // Größe je Anfrage
const MAX_PACKETS = 2000;           // Päckchen je Briefkasten
const TTL_MS = 30 * 24 * 3600e3;    // nicht abgeholte Päckchen: 30 Tage
const SKEW_MS = 5 * 60e3;           // erlaubte Uhr-Abweichung
const RATE_PER_MIN = 60;            // Anfragen je Gerät und Minute
const INVITE_MS = 10 * 60e3;        // QR-Einmal-Code gültig

const enc = new TextEncoder();

function b64uDec(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64uEnc(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function boxId(pubB64u) {
  const h = await crypto.subtle.digest('SHA-256', b64uDec(pubB64u));
  return b64uEnc(h).slice(0, 32);
}
const ID_RE = /^[A-Za-z0-9_-]{32}$/;

function cors(origin) {
  const ok = ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '');
  const h = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (ok) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...cors(origin),
    },
  });
}

// Prüft Unterschrift und Zeit, gibt die Briefkasten-Nummer des Absenders zurück.
async function checkSig(req) {
  const { pub, ts, nonce, sig, op } = req;
  if (typeof pub !== 'string' || pub.length > 120) throw new Error('pub');
  if (typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{16,44}$/.test(nonce)) throw new Error('nonce');
  if (typeof ts !== 'number' || Math.abs(Date.now() - ts) > SKEW_MS) throw new Error('zeit');
  if (typeof sig !== 'string') throw new Error('sig');
  const key = await crypto.subtle.importKey('raw', b64uDec(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  // Unterschrieben wird alles außer sig, in fester Reihenfolge
  const msg = signText(req);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64uDec(sig), enc.encode(msg));
  if (!ok) throw new Error('sig');
  return boxId(pub);
}
export function signText(r) {
  return ['JATOS1', r.op, r.pub, r.ts, r.nonce, r.to || '', r.body || '', r.invite || '',
    JSON.stringify(r.ids || []), JSON.stringify(r.add || []), JSON.stringify(r.remove || []), r.codeHash || ''].join('\n');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return json({ jatos: 'briefkasten', v: 1 }, 200, origin);
    if (request.method !== 'POST' || url.pathname !== '/v1') return json({ err: 'weg' }, 404, origin);
    const len = +(request.headers.get('Content-Length') || 0);
    if (len > MAX_REQ) return json({ err: 'zu groß' }, 413, origin);
    let req;
    try {
      const txt = await request.text();
      if (txt.length > MAX_REQ) return json({ err: 'zu groß' }, 413, origin);
      req = JSON.parse(txt);
    } catch (e) { return json({ err: 'json' }, 400, origin); }
    let me;
    try { me = await checkSig(req); } catch (e) { return json({ err: 'unterschrift: ' + e.message }, 401, origin); }

    // Welcher Briefkasten ist betroffen?
    let box;
    if (req.op === 'put') {
      if (!ID_RE.test(req.to || '')) return json({ err: 'to' }, 400, origin);
      box = req.to;
    } else if (['get', 'ack', 'allow', 'invite'].includes(req.op)) {
      box = me; // nur der eigene Briefkasten
    } else return json({ err: 'op' }, 400, origin);

    const stub = env.BOX.get(env.BOX.idFromName(box));
    const res = await stub.fetch('https://box/', {
      method: 'POST',
      body: JSON.stringify({ ...req, me, box }),
    });
    const out = await res.text();
    return new Response(out, { status: res.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) } });
  },
};

export class Box {
  constructor(state, env) {
    this.state = state;
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS pk (id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT, ts INTEGER, body TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS allow (sender TEXT PRIMARY KEY)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS inv (h TEXT PRIMARY KEY, exp INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS nonce (n TEXT PRIMARY KEY, exp INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rate (who TEXT PRIMARY KEY, min INTEGER, c INTEGER)`);
  }

  r(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200 }); }

  async fetch(request) {
    const q = await request.json();
    const now = Date.now();
    this.cleanup(now);

    // Bremse je Absender
    const minute = Math.floor(now / 60e3);
    const row = this.sql.exec('SELECT min, c FROM rate WHERE who=?', q.me).toArray()[0];
    const c = row && row.min === minute ? row.c + 1 : 1;
    this.sql.exec('INSERT OR REPLACE INTO rate (who, min, c) VALUES (?,?,?)', q.me, minute, c);
    if (c > RATE_PER_MIN) return this.r({ err: 'zu viele Anfragen' }, 429);

    // Einmalwert nur einmal
    if (this.sql.exec('SELECT 1 FROM nonce WHERE n=?', q.nonce).toArray().length) return this.r({ err: 'doppelt' }, 409);
    this.sql.exec('INSERT INTO nonce (n, exp) VALUES (?,?)', q.nonce, now + 2 * 5 * 60e3);

    if (q.op === 'put') {
      if (typeof q.body !== 'string' || !q.body.length || q.body.length > MAX_BODY) return this.r({ err: 'body' }, 413);
      let erlaubt = this.sql.exec('SELECT 1 FROM allow WHERE sender=?', q.me).toArray().length > 0;
      if (!erlaubt && typeof q.invite === 'string' && q.invite.length <= 64) {
        // Kopplung per QR: Einmal-Code prüfen und verbrauchen
        const h = b64uEnc(await crypto.subtle.digest('SHA-256', enc.encode(q.invite)));
        const inv = this.sql.exec('SELECT exp FROM inv WHERE h=?', h).toArray()[0];
        if (inv && inv.exp > now) {
          this.sql.exec('DELETE FROM inv WHERE h=?', h);
          erlaubt = true; // nur dieses eine Päckchen; Freigabe setzt der Besitzer selbst
        }
      }
      if (!erlaubt) return this.r({ err: 'nicht gekoppelt' }, 403);
      const n = this.sql.exec('SELECT COUNT(*) AS n FROM pk').toArray()[0].n;
      if (n >= MAX_PACKETS) return this.r({ err: 'Briefkasten voll' }, 507);
      this.sql.exec('INSERT INTO pk (sender, ts, body) VALUES (?,?,?)', q.me, now, q.body);
      await this.ensureAlarm(now);
      return this.r({ ok: true });
    }
    if (q.op === 'get') {
      const rows = this.sql.exec('SELECT id, sender, ts, body FROM pk ORDER BY id LIMIT 200').toArray();
      return this.r({ ok: true, pk: rows });
    }
    if (q.op === 'ack') {
      const ids = Array.isArray(q.ids) ? q.ids.filter(x => Number.isInteger(x)).slice(0, 500) : [];
      for (const id of ids) this.sql.exec('DELETE FROM pk WHERE id=?', id);
      return this.r({ ok: true, del: ids.length });
    }
    if (q.op === 'allow') {
      for (const s of (q.add || []).slice(0, 50)) if (ID_RE.test(s)) this.sql.exec('INSERT OR IGNORE INTO allow (sender) VALUES (?)', s);
      for (const s of (q.remove || []).slice(0, 50)) if (ID_RE.test(s)) {
        this.sql.exec('DELETE FROM allow WHERE sender=?', s);
        this.sql.exec('DELETE FROM pk WHERE sender=?', s);
      }
      const list = this.sql.exec('SELECT sender FROM allow').toArray().map(x => x.sender);
      return this.r({ ok: true, allow: list });
    }
    if (q.op === 'invite') {
      if (typeof q.codeHash !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(q.codeHash)) return this.r({ err: 'code' }, 400);
      this.sql.exec('DELETE FROM inv');
      this.sql.exec('INSERT INTO inv (h, exp) VALUES (?,?)', q.codeHash, now + INVITE_MS);
      return this.r({ ok: true, exp: now + INVITE_MS });
    }
    return this.r({ err: 'op' }, 400);
  }

  cleanup(now) {
    this.sql.exec('DELETE FROM pk WHERE ts < ?', now - TTL_MS);
    this.sql.exec('DELETE FROM inv WHERE exp < ?', now);
    this.sql.exec('DELETE FROM nonce WHERE exp < ?', now);
    this.sql.exec('DELETE FROM rate WHERE min < ?', Math.floor(now / 60e3) - 1);
  }

  async ensureAlarm(now) {
    const a = await this.state.storage.getAlarm();
    if (!a) await this.state.storage.setAlarm(now + 24 * 3600e3);
  }

  async alarm() {
    const now = Date.now();
    this.cleanup(now);
    const left = this.sql.exec('SELECT COUNT(*) AS n FROM pk').toArray()[0].n;
    if (left) await this.state.storage.setAlarm(now + 24 * 3600e3);
    else {
      // Leerer Briefkasten: nur Freigaben bleiben
      this.sql.exec('DELETE FROM nonce');
      this.sql.exec('DELETE FROM rate');
    }
  }
}
