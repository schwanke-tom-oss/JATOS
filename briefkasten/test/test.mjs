// Test des Briefkastens mit zwei Probe-Geräten A und B
const URL_ = process.argv[2] || 'http://127.0.0.1:8787';
const S = crypto.subtle, enc = new TextEncoder();
const b64u = b => Buffer.from(b).toString('base64url');
const unb = s => new Uint8Array(Buffer.from(s, 'base64url'));
const signText = r => ['JATOS1', r.op, r.pub, r.ts, r.nonce, r.to || '', r.body || '', r.invite || '',
  JSON.stringify(r.ids || []), JSON.stringify(r.add || []), JSON.stringify(r.remove || []), r.codeHash || ''].join('\n');
async function dev() {
  const k = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const pub = b64u(await S.exportKey('raw', k.publicKey));
  const id = b64u(await S.digest('SHA-256', unb(pub))).slice(0, 32);
  return { k, pub, id };
}
async function call(d, r) {
  r = { ...r, pub: d.pub, ts: Date.now(), nonce: b64u(crypto.getRandomValues(new Uint8Array(16))) };
  r.sig = b64u(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, d.k.privateKey, enc.encode(signText(r))));
  const res = await fetch(URL_ + '/v1', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://schwanke-tom-oss.github.io' }, body: JSON.stringify(r) });
  return [res.status, await res.json()];
}
let fail = 0; const ok = (name, c) => { console.log((c ? 'OK   ' : 'FEHL ') + name); if (!c) fail++; };
const A = await dev(), B = await dev(), X = await dev();
let r;
r = await call(B, { op: 'put', to: A.id, body: 'hallo' }); ok('Fremder darf nicht einwerfen', r[0] === 403);
const code = b64u(crypto.getRandomValues(new Uint8Array(16)));
const codeHash = b64u(await S.digest('SHA-256', enc.encode(code)));
r = await call(A, { op: 'invite', codeHash }); ok('A legt QR-Code an', r[0] === 200);
r = await call(X, { op: 'put', to: A.id, body: 'boese', invite: 'falsch' }); ok('falscher Code abgelehnt', r[0] === 403);
r = await call(B, { op: 'put', to: A.id, body: 'kopplung', invite: code }); ok('B koppelt mit Code', r[0] === 200);
r = await call(X, { op: 'put', to: A.id, body: 'boese', invite: code }); ok('Code nur einmal', r[0] === 403);
r = await call(A, { op: 'allow', add: [B.id] }); ok('A gibt B frei', r[0] === 200 && r[1].allow.includes(B.id));
r = await call(B, { op: 'put', to: A.id, body: 'dienst1' }); ok('B wirft ein', r[0] === 200);
r = await call(X, { op: 'get' }); ok('X sieht nur eigenen leeren Kasten', r[0] === 200 && r[1].pk.length === 0);
r = await call(A, { op: 'get' }); ok('A holt 2 Päckchen', r[1].pk.length === 2 && r[1].pk[1].body === 'dienst1' && r[1].pk[1].sender === B.id);
const ids = r[1].pk.map(p => p.id);
r = await call(A, { op: 'ack', ids }); ok('A quittiert', r[1].del === 2);
r = await call(A, { op: 'get' }); ok('Kasten danach leer', r[1].pk.length === 0);
// Unterschrift fälschen
let bad = { op: 'get', pub: A.pub, ts: Date.now(), nonce: b64u(crypto.getRandomValues(new Uint8Array(16))), sig: b64u(new Uint8Array(64)) };
let res = await fetch(URL_ + '/v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bad) });
ok('gefälschte Unterschrift abgelehnt', res.status === 401);
r = await call(B, { op: 'put', to: A.id, body: 'x'.repeat(300 * 1024) }); ok('zu großes Päckchen abgelehnt', r[0] === 413);
r = await call(A, { op: 'allow', remove: [B.id] }); ok('A entfernt B', r[0] === 200 && !r[1].allow.includes(B.id));
r = await call(B, { op: 'put', to: A.id, body: 'nach entfernen' }); ok('B danach gesperrt', r[0] === 403);
let n429 = 0; for (let i = 0; i < 65; i++) { r = await call(X, { op: 'get' }); if (r[0] === 429) n429++; }
ok('Bremse greift', n429 > 0);
console.log(fail ? fail + ' Fehler' : 'Alle Tests bestanden');
process.exit(fail ? 1 : 0);
