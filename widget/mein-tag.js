// Mein Tag: Widget für den iPhone-Homebildschirm (Scriptable)
// Gehört zu JATOS. Die Datei "bild.html" muss daneben in iCloud Drive > Scriptable liegen.
// Alle Daten bleiben auf dem iPhone. Zugangsdaten von Strava liegen im Schlüsselbund.

// ---------- Einstellungen ----------
const ORT = { lat: 52.52, lon: 13.4 }            // Wetter: Berlin
const GLAS = String(args.widgetParameter || "").trim().toLowerCase() === "glas"   // für den farblosen Homebildschirm
const QUELLE = "https://raw.githubusercontent.com/schwanke-tom-oss/JATOS/claude/project-thread-bn6owy/widget/"
const LETZTES = GLAS ? "letztes-glas.png" : "letztes.jpg"
const TIMER_SCHRIFT = "DINCondensed-Bold", TIMER_GROESSE = 29
const FEEDS = [                                  // alt = so viele Stunden darf eine Meldung alt sein
  { thema: "Polizei", url: "https://www.berlin.de/polizei/polizeimeldungen/index.php/rss", alt: 48 },
  { thema: "Bundestag", url: "https://www.bundestag.de/static/appdata/includes/rss/aktuellethemen.rss", alt: 120 },
  { thema: "Bundestag", url: "https://www.bundestag.de/static/appdata/includes/rss/hib.rss", alt: 72 },
  { thema: "Politik", url: "https://www.tagesschau.de/inland/index~rss2.xml", alt: 24 }
]
const KURSE = "https://raw.githubusercontent.com/schwanke-tom-oss/JATOS/kurse/kurse.json"
const WETTER = `https://api.open-meteo.com/v1/forecast?latitude=${ORT.lat}&longitude=${ORT.lon}&current=temperature_2m,weather_code,is_day,wind_gusts_10m&hourly=temperature_2m,weather_code,is_day,precipitation,precipitation_probability,snowfall,wind_gusts_10m&timezone=Europe%2FBerlin&forecast_days=3`
const STRAVA = "https://www.strava.com/api/v3", STRAVA_ANMELDUNG = "https://www.strava.com/oauth"
const S_KEY = "mein-tag-strava"

// ---------- Dateien ----------
const lokal = FileManager.local(), ORDNER = lokal.joinPath(lokal.documentsDirectory(), "mein-tag-daten")
if (!lokal.fileExists(ORDNER)) lokal.createDirectory(ORDNER, true)
const pfad = n => lokal.joinPath(ORDNER, n)
function lies(n) { try { return lokal.fileExists(pfad(n)) ? JSON.parse(lokal.readString(pfad(n))) : null } catch (e) { return null } }
function merke(n, w) { lokal.writeString(pfad(n), JSON.stringify(w)) }
// Größe des Widgets in Punkten (iPhone 18 Pro, am Bildschirmfoto gemessen). Große Symbole ohne Namen machen das Widget breiter und niedriger.
const GROSSE_SYMBOLE = (lies("groesse.json") || { gross: true }).gross
const BREITE = GROSSE_SYMBOLE ? 359.5 : 350, HOEHE = GROSSE_SYMBOLE ? 549 : 566, MX = BREITE / 342, MY = HOEHE / 554
const jetzt = new Date(), H = 36e5
const zwei = n => String(n).padStart(2, "0")
const tagText = d => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
const zeitText = d => `${tagText(d)}T${zwei(d.getHours())}:${zwei(d.getMinutes())}`
const protokoll = [], NAMEN = { wetter: "Wetter", kurse: "Börsenkurse", strava: "Läufe von Strava", nachrichten1: "Polizei Berlin", nachrichten2: "Bundestag aktuell", nachrichten3: "Bundestag kurz", nachrichten4: "Tagesschau" }
const melde = (was, ok, text) => protokoll.push({ was, ok, text: String(text || "") })

// bild.html kommt aus iCloud und wird lokal gemerkt, damit das Widget nicht auf iCloud warten muss
async function bildSeite() {
  const ziel = pfad("bild.html")
  if (config.runsInWidget && lokal.fileExists(ziel)) return lokal.readString(ziel)
  try {
    const w = FileManager.iCloud(), d = w.documentsDirectory()
    for (const q of [w.joinPath(d, "bild.html"), w.joinPath(w.joinPath(d, "mein-tag"), "bild.html")]) {
      if (!w.fileExists(q)) continue
      if (!w.isFileDownloaded(q)) await w.downloadFileFromiCloud(q)
      const s = w.readString(q); lokal.writeString(ziel, s); return s
    }
  } catch (e) { melde("iCloud", false, e) }
  if (lokal.fileExists(ziel)) return lokal.readString(ziel)
  throw new Error("bild.html fehlt. Sie gehört in iCloud Drive in den Ordner Scriptable.")
}

// ---------- Netz ----------
async function hole(url, art, kopf) {
  const r = new Request(url); r.timeoutInterval = 9; if (kopf) r.headers = kopf
  const a = art === "text" ? await r.loadString() : await r.loadJSON()
  const s = r.response && r.response.statusCode; if (s && s >= 400) { const e = new Error("Antwort " + s); e.status = s; throw e }
  return a
}
// Liefert frische Daten, sonst die letzten gemerkten. minuten = so lange gilt der Merker als frisch.
async function frisch(name, minuten, holen) {
  const alt = lies(name + ".json"), alter = alt ? (jetzt - new Date(alt.am)) / 6e4 : 1e9
  if (alt && alter < minuten && !config.runsInApp) return alt
  try { const w = await holen(alt && alt.w), n = { am: jetzt.toISOString(), w }; merke(name + ".json", n); melde(name, true); return n }
  catch (e) { melde(name, false, e.message || e); return alt }
}
const nurMeldungen = x => (String(x).match(/<item[\s>][\s\S]*?<\/item>/g) || []).slice(0, 25).map(i => i.replace(/<description[\s\S]*?<\/description>/g, "").replace(/<content:encoded[\s\S]*?<\/content:encoded>/g, "")).join("")

async function holeWetter() {
  const a = await frisch("wetter", 25, async () => { const j = await hole(WETTER); if (!j.hourly) throw new Error(j.reason || "keine Daten"); return j })
  if (!a) return null
  const alter = (jetzt - new Date(a.am)) / H; if (alter > 40) return null
  const w = Object.assign({}, a.w); if (alter > 1.5) delete w.current          // alte Messung weglassen, die Vorhersage gilt noch
  return w
}
async function holeNachrichten() {
  const alle = await Promise.all(FEEDS.map((f, i) => frisch("nachrichten" + (i + 1), 20, async () => { const x = nurMeldungen(await hole(f.url, "text")); if (!x) throw new Error("keine Meldungen"); return x })))
  return FEEDS.map((f, i) => ({ thema: f.thema, alt: f.alt, xml: alle[i] ? alle[i].w : "" }))
}

// ---------- Strava ----------
const stravaDa = () => Keychain.contains(S_KEY)
async function stravaToken() {
  const s = JSON.parse(Keychain.get(S_KEY))
  if (s.bis * 1000 > Date.now() + 5 * 6e4) return s.token
  return await stravaTausch(s, { grant_type: "refresh_token", refresh_token: s.neu })
}
async function stravaTausch(s, felder) {
  const r = new Request(STRAVA_ANMELDUNG + "/token"); r.method = "POST"; r.timeoutInterval = 15
  r.headers = { "Content-Type": "application/x-www-form-urlencoded" }
  const f = Object.assign({ client_id: s.id, client_secret: s.geheim }, felder)
  r.body = Object.keys(f).map(k => k + "=" + encodeURIComponent(f[k])).join("&")
  const a = await r.loadJSON()
  if (!a.access_token) throw new Error("Strava hat die Anmeldung abgelehnt")
  Keychain.set(S_KEY, JSON.stringify({ id: s.id, geheim: s.geheim, token: a.access_token, neu: a.refresh_token, bis: a.expires_at }))
  return a.access_token
}
const knapp = a => ({ id: a.id, sport_type: a.sport_type || a.type, start_date_local: a.start_date_local, distance: a.distance, moving_time: a.moving_time, suffer_score: a.suffer_score })
async function holeStrava() {
  if (!stravaDa()) return null
  const a = await frisch("strava", 30, async alt => {
    const kopf = { Authorization: "Bearer " + await stravaToken() }, heute = tagText(jetzt)
    let liste
    if (alt && alt.ganz === heute) {                                          // tagsüber nur die neuesten, einmal am Tag alles
      const neu = (await hole(STRAVA + "/athlete/activities?per_page=15", "json", kopf)).map(knapp), ids = new Set(neu.map(x => x.id))
      liste = neu.concat(alt.liste.filter(x => !ids.has(x.id)))
    } else {
      liste = []; const ab = Math.floor(jetzt / 1000) - 415 * 86400
      for (let s = 1; s <= 5; s++) { const t = await hole(`${STRAVA}/athlete/activities?after=${ab}&per_page=200&page=${s}`, "json", kopf); liste = liste.concat(t.map(knapp)); if (t.length < 200) break }
      liste.sort((x, y) => x.start_date_local < y.start_date_local ? 1 : -1)
    }
    const l = liste.find(x => /Run/.test(x.sport_type) && x.distance > 500); let lauf = alt && alt.lauf
    if (l && (!lauf || lauf.id !== l.id)) {
      const d = await hole(`${STRAVA}/activities/${l.id}`, "json", kopf); let z = []
      try { z = await hole(`${STRAVA}/activities/${l.id}/zones`, "json", kopf) } catch (e) { melde("Pulszonen", false, e.message) }
      lauf = Object.assign(knapp(d), { map: d.map, splits_metric: (d.splits_metric || []).map(x => ({ distance: x.distance, moving_time: x.moving_time })), zonen: Array.isArray(z) ? z : [] })
    }
    return { ganz: heute, liste, lauf: l ? lauf : null }
  })
  return a && a.w
}
async function stravaVerbinden() {
  const a = new Alert(); a.title = "Strava verbinden"; a.message = "Client-ID und Clientschlüssel stehen auf strava.com/settings/api. Sie bleiben im Schlüsselbund deines iPhones."
  a.addTextField("Client-ID"); a.addSecureTextField("Clientschlüssel (Client Secret)"); a.addAction("Weiter"); a.addCancelAction("Abbrechen")
  if (await a.presentAlert() < 0) return
  const s = { id: a.textFieldValue(0).trim(), geheim: a.textFieldValue(1).trim() }; if (!s.id || !s.geheim) return await sag("Es fehlt etwas", "Bitte beide Felder ausfüllen.")
  const probe = String(Math.random()).slice(2)
  Safari.open(`${STRAVA_ANMELDUNG}/authorize?client_id=${encodeURIComponent(s.id)}&response_type=code&redirect_uri=${encodeURIComponent("http://localhost/mein-tag")}&approval_prompt=force&scope=read,activity:read_all&state=${probe}`)
  const b = new Alert(); b.title = "Adresse einfügen"; b.message = "Tippe in Safari auf „Autorisieren“. Danach zeigt Safari einen Fehler, das ist richtig so. Kopiere dort die ganze Adresse aus der Adresszeile und füge sie hier ein."
  b.addTextField("http://localhost/mein-tag?…"); b.addAction("Fertig"); b.addCancelAction("Abbrechen")
  if (await b.presentAlert() < 0) return
  const u = b.textFieldValue(0), code = (u.match(/[?&]code=([^&\s]+)/) || [])[1], st = (u.match(/[?&]state=([^&\s]+)/) || [])[1]
  if (!code || st !== probe) return await sag("Das hat nicht geklappt", "In der Adresse fehlt der Code. Bitte noch einmal von vorne und die ganze Adresse kopieren.")
  try { await stravaTausch(s, { grant_type: "authorization_code", code }); if (lokal.fileExists(pfad("strava.json"))) lokal.remove(pfad("strava.json")); await sag("Strava ist verbunden", "Deine Läufe kommen ab jetzt automatisch.") }
  catch (e) { await sag("Das hat nicht geklappt", e.message) }
}

// ---------- JATOS und Health ----------
function jatosAnnehmen(b64) {
  let s = String(b64).trim().replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="
  let j = null; try { j = JSON.parse(Data.fromBase64String(s).toRawString()) } catch (e) {}
  if (!j || j.v !== 1 || !j.dienste) throw new Error("Das sind keine Daten von JATOS.")
  merke("jatos.json", j); return j
}
function healthAnnehmen(text) {
  const alt = lies("health.json"), am = zeitText(jetzt), schritte = alt && alt.am.slice(0, 10) === tagText(jetzt) ? alt.schritte || {} : {}
  const z = String(text).split(/\r?\n/), i = z.findIndex(x => /^\s*schritte\s*$/i.test(x)); if (i >= 0) { let s = 0; for (const x of z.slice(i + 1)) { const v = parseFloat(x.trim().replace(/\.(?=\d{3})/g, "").replace(",", ".")); if (!isFinite(v)) break; s += v } schritte[jetzt.getHours()] = Math.round(s) }
  merke("health.json", { am, text: String(text).slice(0, 20000), schritte })
}

// ---------- Bild malen ----------
// Scriptable verkleinert große Bilder im Widget auf etwa 500 Pixel. In der Auflösung des Bildschirms gezeichnet bleibt es scharf.
function scharf(b) { const z = new DrawContext(); z.size = new Size(BREITE, HOEHE); z.respectScreenScale = true; z.opaque = !GLAS; z.drawImageInRect(b, new Rect(0, 0, BREITE, HOEHE)); return z.getImage() }
// Für das blaue Widget in der App Scripting: Bild und Timer in iCloud Drive > Scriptable ablegen. Scripting zeigt sie nur an.
function blauAblegen(a) {
  try {
    const w = FileManager.iCloud(), d = w.documentsDirectory(), min = new Date(jetzt); min.setSeconds(0, 0)
    w.write(w.joinPath(d, "mein-tag-blau.jpg"), Data.fromBase64String(a.png))
    const l = Object.assign({ x: 0, y: 0 }, lies("lage.json")), s = lies("strava.json"), lauf = s && s.w && s.w.lauf
    w.writeString(w.joinPath(d, "mein-tag-blau.json"), JSON.stringify({ am: jetzt.getTime(), lauf: lauf ? lauf.id : null, timer: a.timer ? { x: a.timer.x / 342 + l.x / BREITE, y: a.timer.y / 554 + l.y / HOEHE, ende: min.getTime() + a.timer.minuten * 6e4 } : null }))
  } catch (e) { melde("Blaues Widget", false, e.message || e) }
}
async function maleBild(ohneTimer) {
  const jatos = lies("jatos.json")
  const [wetter, feeds, strava, kurse] = await Promise.all([holeWetter(), holeNachrichten(), holeStrava(), frisch("kurse", 8, async () => { const k = await hole(KURSE); if (!k.k) throw new Error("keine Kurse"); return k })])
  const roh = { jetzt: jetzt.toISOString(), jatos, wetter, feeds, strava, kurse: kurse && kurse.w, merk: lies("depottag.json"), health: lies("health.json") }
  const web = new WebView(); await web.loadHTML(await bildSeite())
  const a = JSON.parse(await web.evaluateJavaScript(`(async () => { try { completion(JSON.stringify(await MeinTag.malen(${JSON.stringify(roh)}, 1050, ${!!ohneTimer}, ${GLAS}, ${Math.round(1050 * HOEHE / BREITE)}, false))) } catch (e) { completion(JSON.stringify({ kaputt: String(e && e.message || e) })) } })(); null`, true))
  if (a.kaputt || !a.png) throw new Error(a.kaputt || "kein Bild")
  if (a.merk) merke("depottag.json", a.merk)
  for (const k in a.fehler) melde("Bild: " + k, false, a.fehler[k])
  const bild = Image.fromData(Data.fromBase64String(a.png)); lokal.writeImage(pfad(LETZTES), bild)
  if (ohneTimer && !GLAS) blauAblegen(a)
  return { bild, timer: a.timer, lauf: strava && strava.lauf && strava.lauf.id }
}

// ---------- Widget ----------
const HIER = "scriptable:///run?scriptName=" + encodeURIComponent(Script.name())
function hinweis(titel, text) {
  const w = new ListWidget(); w.backgroundColor = new Color("#05080f"); w.setPadding(20, 20, 20, 20); w.url = HIER
  const a = w.addText(titel); a.font = Font.boldSystemFont(17); a.textColor = Color.white(); w.addSpacer(6)
  const b = w.addText(text); b.font = Font.systemFont(14); b.textColor = new Color("#b4c0d6"); b.minimumScaleFactor = .7; return w
}
// Das kleine Widget malt nur das Bild für das blaue Widget und zeigt, wann es zuletzt geklappt hat.
async function baueMotor() {
  let text = "Bild von " + zeitText(jetzt).slice(11) + " Uhr"
  try { await maleBild(true) } catch (e) { text = "Klappt gerade nicht: " + (e.message || e) }
  const f = protokoll.find(p => p.was === "Blaues Widget"); if (f) text = "Ablegen klappt nicht: " + f.text
  const w = hinweis("Mein Tag", text); w.url = HIER + "&blau=1"; w.refreshAfterDate = new Date(jetzt.getTime() + 15 * 6e4); return w
}
async function baueWidget() {
  const J = lies("jatos.json")
  if (!J) return hinweis("Noch keine Daten", "Öffne JATOS, gehe in die Einstellungen und tippe auf „Widget aktualisieren“.")
  if (J.ende && tagText(jetzt) > J.ende) return hinweis("Dienste sind veraltet", "Tippe in JATOS wieder einmal auf „Widget aktualisieren“.")
  const w = new ListWidget(); w.setPadding(0, 0, 0, 0); w.backgroundColor = new Color("#05080f"); w.url = HIER
  let naechste = jetzt.getTime() + 15 * 6e4, o
  try { o = await maleBild(true) } catch (e) {
    melde("Bild", false, e.message || e)
    if (!lokal.fileExists(pfad(LETZTES))) return hinweis("Das Bild fehlt", String(e.message || e))
    const alt = scharf(lokal.readImage(pfad(LETZTES))); if (GLAS) { const s = w.addStack(); s.size = new Size(BREITE, HOEHE); s.backgroundImage = alt; s.addSpacer() } else w.backgroundImage = alt; w.refreshAfterDate = new Date(jetzt.getTime() + 5 * 6e4); return w
  }
  // Farbig: das Bild ist der Hintergrund. Glas: das iPhone wirft Hintergründe weg, darum liegt das Bild dort in einer Lage im Inhalt.
  let f = w
  if (GLAS) { f = w.addStack(); f.size = new Size(BREITE, HOEHE); f.layoutVertically(); f.backgroundImage = scharf(o.bild) } else w.backgroundImage = scharf(o.bild)
  // Durchsichtige Lage über dem Bild: der mitlaufende Timer und der Lauf zum Antippen
  const lage = Object.assign({ x: 0, y: 0 }, lies("lage.json")), zeile = 34, yLauf = 272 * MY, hLauf = 92
  const oben = o.timer ? Math.max(0, o.timer.y * MY - 26 + lage.y) : 160
  f.addSpacer(oben)
  const t = f.addStack(); t.size = new Size(BREITE, zeile); t.layoutHorizontally(); t.centerAlignContent(); t.addSpacer()
  if (o.timer) {
    const ziel = new Date(jetzt); ziel.setSeconds(0, 0); const ende = new Date(ziel.getTime() + o.timer.minuten * 6e4)
    const k = t.addStack(); k.size = new Size(110, zeile); k.centerAlignContent(); k.addSpacer()
    const d = k.addDate(ende); d.applyTimerStyle(); d.font = new Font(TIMER_SCHRIFT, TIMER_GROESSE); d.textColor = Color.white(); d.rightAlignText(); d.lineLimit = 1; d.minimumScaleFactor = .7
    t.addSpacer(Math.max(0, BREITE - o.timer.x * MX - lage.x))
    naechste = Math.min(naechste, Math.max(ende.getTime() + 2000, jetzt.getTime() + 6e4))
  }
  f.addSpacer(Math.max(0, yLauf - oben - zeile))
  const l = f.addStack(); l.size = new Size(BREITE, hLauf); l.addSpacer(); if (o.lauf) l.url = "https://www.strava.com/activities/" + o.lauf
  f.addSpacer()
  w.refreshAfterDate = new Date(naechste)
  return w
}

// ---------- Menü in der App ----------
async function neueFassung() {
  try {
    const s = await hole(QUELLE + "mein-tag.js?" + Date.now(), "text"), b = await hole(QUELLE + "bild.html?" + Date.now(), "text")
    if (!s.startsWith("// Mein Tag") || !b.includes("MeinTag")) throw new Error("Die Dateien sind nicht vollständig.")
    let w = lokal; try { w = FileManager.iCloud(); w.documentsDirectory() } catch (e) { w = lokal }
    const d = w.documentsDirectory(); w.writeString(w.joinPath(d, "bild.html"), b); lokal.writeString(pfad("bild.html"), b); w.writeString(w.joinPath(d, Script.name() + ".js"), s)
    await sag("Neue Fassung ist da", "Öffne Mein Tag jetzt noch einmal.")
  } catch (e) { await sag("Das hat nicht geklappt", e.message) }
}
async function sag(titel, text) { const a = new Alert(); a.title = titel; a.message = text; a.addAction("OK"); await a.presentAlert() }
async function vorschau() { const w = await baueWidget(); if (w.presentExtraLargePortrait) await w.presentExtraLargePortrait(); else await w.presentLarge() }
async function pruefen() {
  try { const o = await maleBild(false); melde("Bild", true); await QuickLook.present(o.bild, true) } catch (e) { melde("Bild", false, e.message || e) }
  const j = lies("jatos.json"), h = lies("health.json")
  melde("JATOS", !!j, j ? "Stand " + String(j.am).replace("T", " ") : "noch nichts angekommen"); melde("Strava", stravaDa(), stravaDa() ? "verbunden" : "nicht verbunden"); melde("Health", !!h, h ? "Stand " + h.am.replace("T", " ") : "kein Kurzbefehl")
  await sag("Prüfung", protokoll.map(p => Object.assign(p, { was: NAMEN[p.was] || p.was })).map(p => (p.ok ? "✅ " : "❌ ") + p.was + (p.text ? ": " + p.text : "")).join("\n"))
}
async function timerSchieben() {
  const alt = Object.assign({ x: 0, y: 0 }, lies("lage.json")), a = new Alert(); a.title = "Timer verschieben"; a.message = "Punkte nach rechts und nach unten. Minus geht nach links und nach oben."
  a.addTextField("nach rechts", String(alt.x)); a.addTextField("nach unten", String(alt.y)); a.addAction("Speichern"); a.addCancelAction("Abbrechen")
  if (await a.presentAlert() < 0) return
  const z = i => parseFloat(a.textFieldValue(i).replace(",", ".")) || 0; merke("lage.json", { x: z(0), y: z(1) }); await vorschau()
}
async function groesse() {
  const a = new Alert(); a.title = "Wie sehen deine App-Symbole aus?"; a.message = "Danach richtet sich die Größe des Widgets."; a.addAction("Groß, ohne Namen"); a.addAction("Normal, mit Namen"); a.addCancelAction("Abbrechen")
  const n = await a.presentAlert(); if (n < 0) return
  merke("groesse.json", { gross: n === 0 }); await sag("Gespeichert", "Das Widget passt sich beim nächsten Laden an.")
}
// Neu malen und danach das blaue Widget in Scripting neu laden
async function blauAuffrischen() {
  try { await maleBild(true); Safari.open("scripting://run/" + encodeURIComponent("Mein Tag Blau") + "?neu=1") }
  catch (e) { await sag("Das hat nicht geklappt", e.message || String(e)) }
}
async function menue() {
  const a = new Alert(); a.title = "Mein Tag"; const p = ["Vorschau zeigen", "Alles prüfen", stravaDa() ? "Strava neu verbinden" : "Strava verbinden", "Timer verschieben", "JATOS-Daten aus der Zwischenablage", "Neue Fassung holen", "Blaues Widget auffrischen", "Widget-Größe"]
  p.forEach(x => a.addAction(x)); a.addCancelAction("Schließen")
  const n = await a.presentSheet()
  if (n === 0) await vorschau(); if (n === 1) await pruefen(); if (n === 2) await stravaVerbinden(); if (n === 3) await timerSchieben()
  if (n === 5) await neueFassung(); if (n === 6) await blauAuffrischen(); if (n === 7) await groesse()
  if (n === 4) { try { jatosAnnehmen(String(Pasteboard.pasteString() || "").replace(/^.*daten=/, "")); await sag("Angekommen", "Dein Widget nutzt jetzt die neuen Daten."); await vorschau() } catch (e) { await sag("Das hat nicht geklappt", "In der Zwischenablage liegen keine Daten von JATOS.") } }
}

// ---------- Start ----------
const daten = args.queryParameters && args.queryParameters.daten
const health = (args.plainTexts && args.plainTexts[0]) || (typeof args.shortcutParameter === "string" ? args.shortcutParameter : "")
if (config.runsInWidget) { Script.setWidget(config.widgetFamily === "small" ? await baueMotor() : await baueWidget()) }
else if (args.queryParameters && args.queryParameters.blau) await blauAuffrischen()
else if (daten) { try { jatosAnnehmen(daten); await vorschau() } catch (e) { await sag("Das hat nicht geklappt", e.message) } }
else if (health) { healthAnnehmen(health); Script.setShortcutOutput("Mein Tag: Health ist angekommen") }
else await menue()
Script.complete()
