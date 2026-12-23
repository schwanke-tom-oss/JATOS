/* iPhone-Widget „Mein Tag“ (V173): übergibt auf Knopfdruck eine kleine Auswahl an die App Scriptable auf demselben iPhone.
   Es geht nichts ins Internet. Nicht dabei: Kontostände, Buchungen, Namen, Notizen, Laufstrecken. */
function wgDaten() {
  const t = today(), ab = addD(t, -7), bis = addD(t, 42), dienste = {}, urlaub = [], termine = [], hm = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
  for (let d = ab; d <= bis; d = addD(d, 1)) {
    const a = S.abs[d], s = S.shifts[d];
    if (a && (a.type === 'U' || a.type === 'S')) { urlaub.push(d); continue; }
    if (a && !(a.type === 'Z' && (a.hours || a.von))) continue;                 // Teil-Ausgleich: der Dienst bleibt stehen
    const sp = s && shiftSpan(d, s, true), ty = s && stype(s.type);
    if (sp && ty) dienste[d] = { n: ty.name || ty.code || 'Dienst', von: hm(sp.a), bis: hm(sp.b) };
  }
  for (let d = t; d <= addD(t, 14); d = addD(d, 1)) for (const e of S.events || []) if (evOccurs(e, d)) termine.push({ d, t: String(e.title || 'Termin').slice(0, 40), von: e.time || '', bis: e.endTime || '' });
  const depot = (S.depot || []).map(p => [kursKey(p), Math.round(dpQty(p) * 1e6) / 1e6, Math.round((p.value || 0) * 100) / 100]).filter(p => p[0] && p[1] > 0);
  const jahr = t.slice(0, 4), tage = {}; let lauf = null;
  for (const w of S.workouts || []) { if (!w.date || w.date > t) continue; const km = w.kind === 'lauf' ? +w.dist || 0 : 0;
    if (w.date.slice(0, 4) === jahr) { const x = tage[w.date] = tage[w.date] || [w.date, 0, 0]; x[1] += Math.round(woDauer(w) / 60); x[2] = Math.round((x[2] + km) * 10) / 10; }
    if (km && (!lauf || w.date >= lauf.d)) lauf = { d: w.date, km: Math.round(km * 100) / 100, s: Math.round(w.dur || 0) }; }
  const health = {}; for (const k of ['ruhepuls', 'hrv', 'atem', 'vo2', 'gewicht']) { const r = hlReihe(k, addD(t, -365)).filter(x => isFinite(x.y)).slice(-14); if (r.length) health[k] = r.map(x => [x.x, Math.round(x.y * 10) / 10]); }
  const n = new Date();
  return { v: 1, am: t + 'T' + pad(n.getHours()) + ':' + pad(n.getMinutes()), ende: bis, dienste, urlaub, termine: termine.slice(0, 60), depot, tage: Object.values(tage), lauf, health };
}
function wgText() { let b = ''; for (const c of new TextEncoder().encode(JSON.stringify(wgDaten()))) b += String.fromCharCode(c); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function wgEinstHtml() {
  return `<h3 style="margin:14px 0 6px">iPhone-Widget „Mein Tag“</h3>
    <div class="sub" style="margin-bottom:8px">Schickt Dienste, Urlaub, Termine, Depot-Stückzahlen, Trainingstage und Körperwerte an die App Scriptable auf diesem iPhone. Nichts davon geht ins Internet.${S.settings.wgAm ? ' Zuletzt: ' + fmtD(S.settings.wgAm.slice(0, 10)) + ', ' + S.settings.wgAm.slice(11) + ' Uhr.' : ''}</div>
    <div class="row wrap" style="margin-bottom:12px"><button type="button" class="btn sm" data-act="wgSenden">📲 Widget aktualisieren</button><button type="button" class="btn sec sm" data-act="wgKopieren">Daten kopieren</button></div>`;
}
ACT.wgSenden = () => { const x = wgText(); S.settings.wgAm = wgDaten().am; save(); location.href = 'scriptable:///run?scriptName=' + encodeURIComponent('Mein Tag') + '&daten=' + x; };
ACT.wgKopieren = async () => { try { await navigator.clipboard.writeText(wgText()); toast('Kopiert. Jetzt in Scriptable „Mein Tag“ öffnen und „JATOS-Daten aus der Zwischenablage“ antippen.'); } catch (e) { toast('Kopieren hat nicht geklappt'); } };
