#!/usr/bin/env python3
"""Kursdienst für die JATOS-App.

Holt alle paar Minuten die aktuellen Kurse einer festen Liste von Wertpapieren bei
Lang & Schwarz (ls-tc.de) und Krypto-Kurse bei Kraken und legt sie als kleine Dateien ab.
Die App lädt nur diese Dateien. So verlässt keine Angabe über ein einzelnes Depot das Gerät,
und niemand braucht einen eigenen Zugangsschlüssel.

Ausgabe (Zweig "kurse"):
  kurse.json    aktueller Kurs je ISIN in Euro, Zeitpunkt, Schlusskurs vom Vortag
  verlauf.json  Schlusskurse: täglich für die letzten Monate, wöchentlich für die Jahre davor
  ids.json      Zuordnung ISIN -> Nummer bei Lang & Schwarz (spart Suchanfragen)
  wetter.json   aktuelles Wetter für große Städte (Open-Meteo, ohne Schlüssel). Die App nimmt die Stadt,
                die ihrem Heimatort am nächsten liegt. So steht kein Wohnort in diesem Dienst.

Nur Python-Standardbibliothek, keine Zugangsdaten.
"""
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

BERLIN = ZoneInfo('Europe/Berlin')
HIER = os.path.dirname(os.path.abspath(__file__))
ALT = os.environ.get('KURS_ALT', 'alt')
AUS = os.environ.get('KURS_AUS', 'out')
DEBUG = os.environ.get('DEBUG', '').lower() in ('1', 'true', 'yes')
ALLES = os.environ.get('ALLES', '').lower() in ('1', 'true', 'yes')
LS = 'https://www.ls-tc.de'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
KRYPTO = {'BTC': 'XBTEUR', 'ETH': 'ETHEUR', 'XRP': 'XRPEUR', 'SOL': 'SOLEUR', 'ADA': 'ADAEUR', 'DOGE': 'XDGEUR', 'LTC': 'LTCEUR', 'DOT': 'DOTEUR', 'LINK': 'LINKEUR'}
PAUSE = 0.25
ZAHL = r'[+\-−–]?\d{1,3}(?:\.\d{3})*,\d+'


def log(*a):
    print(*a, flush=True)


def hol(url, versuche=3, timeout=25):
    letzter = None
    for i in range(versuche):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'de-DE,de;q=0.9'})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception as e:  # noqa: BLE001
            letzter = e
            time.sleep(1.5 * (i + 1))
    raise letzter


def lade(pfad, leer):
    try:
        with open(pfad, encoding='utf-8') as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return leer


def schreib(name, obj):
    with open(os.path.join(AUS, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'), sort_keys=True)


def lese_liste():
    out = []
    with open(os.path.join(HIER, 'liste.txt'), encoding='utf-8') as f:
        for z in f:
            k = z.split('#')[0].strip().upper()
            if k and k not in out:
                out.append(k)
    return out


def de(s):
    return float(s.replace('.', '').replace('−', '-').replace('–', '-').replace(',', '.'))


def iso(t):
    return t.astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def zeitpunkt(uhr, jetzt):
    """Die Seite zeigt nur die Uhrzeit (deutsche Zeit). Daraus den Zeitpunkt bauen."""
    teile = [int(x) for x in uhr.split(':')]
    t = jetzt.astimezone(BERLIN).replace(hour=teile[0], minute=teile[1], second=teile[2] if len(teile) > 2 else 0, microsecond=0)
    if t > jetzt + dt.timedelta(minutes=10):
        t -= dt.timedelta(days=1)
    return iso(t)


# ---------- Lang & Schwarz ----------
def ls_suche(isin):
    j = json.loads(hol(f'{LS}/_rpc/json/.lstc/instrument/search/main?q={urllib.parse.quote(isin)}&localeId=2'))
    for x in j if isinstance(j, list) else []:
        if (x.get('isin') or '').upper() == isin and x.get('instrumentId'):
            return {'id': x['instrumentId'], 'link': x.get('link') or '', 'name': (x.get('displayname') or '').strip()}
    return None


def ls_seite(link, jetzt, zeigen=False):
    """Aktueller Kurs von der Wertpapier-Seite: Kurs, Veränderung, Uhrzeit."""
    roh = hol(LS + link)
    felder = {}
    for m in re.finditer(r'<[^>]*\bfield="([A-Za-z_]+)"[^>]*>\s*([^<]*?)\s*<', roh):
        felder.setdefault(m.group(1), html.unescape(m.group(2)))
    text = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<script.*?</script>|<style.*?</style>|<[^>]+>', ' ', roh, flags=re.S)))
    m = re.search(rf'({ZAHL})\s*€\s*({ZAHL})\s*({ZAHL})\s*%\s*(\d\d:\d\d(?::\d\d)?)', text)
    if zeigen:
        log('   Felder:', json.dumps(felder, ensure_ascii=False)[:900])
        i = m.start() if m else text.find('ISIN')
        log('   Text  :', text[max(0, i - 200):i + 400])
    if m:
        p, diff = de(m.group(1)), de(m.group(2))
        if p > 0:
            return {'p': round(p, 4), 'vt': round(p - diff, 4), 't': zeitpunkt(m.group(4), jetzt)}
    # Ersatz: die Felder der Live-Anzeige
    try:
        p = de(felder.get('mid') or '')
        uhr = next((v for v in felder.values() if re.fullmatch(r'\d\d:\d\d:\d\d', v or '')), None)
        if p > 0 and uhr:
            vt = None
            for k in ('change', 'diff', 'abs'):
                if re.fullmatch(ZAHL, felder.get(k) or ''):
                    vt = round(p - de(felder[k]), 4)
                    break
            return {'p': round(p, 4), 'vt': vt, 't': zeitpunkt(uhr, jetzt)}
    except Exception:  # noqa: BLE001
        pass
    return None


def ls_chart(iid, reihe):
    j = json.loads(hol(f'{LS}/_rpc/json/instrument/chart/dataForInstrument?instrumentId={iid}&marketId=1&quotetype=mid&series={reihe}&localeId=2'))
    daten = (((j.get('series') or {}).get(reihe) or {}).get('data')) or []
    vortag = None
    for pl in ((j.get('info') or {}).get('plotlines')) or []:
        if pl.get('id') == 'previousDay' and pl.get('value'):
            vortag = float(pl['value'])
    return [(int(ms), float(v)) for ms, v in daten if v], vortag


def ls_intraday(iid, jetzt):
    """Ersatzweg, falls die Seite nicht lesbar ist: letzter Punkt der Tageskurve."""
    daten, vortag = ls_chart(iid, 'intraday')
    if not daten:
        return None
    ms, v = daten[-1]
    t = dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc)
    if jetzt - t > dt.timedelta(hours=20) or v <= 0:
        return None
    return {'p': round(v, 4), 'vt': round(vortag, 4) if vortag else None, 't': iso(t)}


def ls_verlauf(iid):
    daten, _ = ls_chart(iid, 'history')
    return sorted(((dt.datetime(1970, 1, 1) + dt.timedelta(milliseconds=ms)).date().isoformat(), round(v, 4)) for ms, v in daten if v > 0)


# ---------- Kraken (Krypto in Euro) ----------
def kraken(pfad):
    j = json.loads(hol('https://api.kraken.com/0/public/' + pfad))
    if j.get('error'):
        raise RuntimeError(str(j['error']))
    return j['result']


def kr_kurs(paar, jetzt):
    r = kraken('Ticker?pair=' + paar)
    d = next(iter(r.values()))
    p = float(d['c'][0])
    tage = kr_verlauf(paar, 1440)
    heute = jetzt.date().isoformat()
    vor = [v for d2, v in tage if d2 < heute]
    return {'p': round(p, 6 if p < 10 else 2), 'vt': vor[-1] if vor else None, 't': iso(jetzt), 'q': 'kr'}, tage


def kr_verlauf(paar, minuten):
    r = kraken(f'OHLC?pair={paar}&interval={minuten}')
    reihe = next(v for k, v in r.items() if k != 'last')
    return sorted((dt.datetime.fromtimestamp(int(x[0]), dt.timezone.utc).date().isoformat(), round(float(x[4]), 6 if float(x[4]) < 10 else 2)) for x in reihe if float(x[4]) > 0)


# ---------- Verlauf ausdünnen: letzte Monate täglich, davor ein Kurs pro Woche ----------
def ausduennen(reihe, heute):
    ab_tag = (heute - dt.timedelta(days=110)).isoformat()
    ab_woche = (heute - dt.timedelta(days=366 * 6)).isoformat()
    bis = heute.isoformat()
    wochen, tage = {}, []
    for d, v in sorted(reihe):
        if d >= bis or d < ab_woche:
            continue
        if d >= ab_tag:
            tage.append([d, v])
        else:
            j, kw, _ = dt.date.fromisoformat(d).isocalendar()
            wochen[(j, kw)] = [d, v]  # der letzte Handelstag der Woche gewinnt
    return [wochen[k] for k in sorted(wochen)] + tage


# Große Städte in Deutschland und Nachbarländern: Name, Breite, Länge
STAEDTE = [('Berlin', 52.52, 13.40), ('Hamburg', 53.55, 9.99), ('München', 48.14, 11.58), ('Köln', 50.94, 6.96),
           ('Frankfurt', 50.11, 8.68), ('Stuttgart', 48.78, 9.18), ('Düsseldorf', 51.23, 6.78), ('Leipzig', 51.34, 12.37),
           ('Dresden', 51.05, 13.74), ('Hannover', 52.37, 9.73), ('Nürnberg', 49.45, 11.08), ('Bremen', 53.08, 8.80),
           ('Rostock', 54.09, 12.10), ('Kiel', 54.32, 10.14), ('Magdeburg', 52.13, 11.62), ('Erfurt', 50.98, 11.03),
           ('Potsdam', 52.40, 13.07), ('Schwerin', 53.63, 11.41), ('Mainz', 50.00, 8.27), ('Saarbrücken', 49.24, 6.99),
           ('Freiburg', 47.99, 7.85), ('Münster', 51.96, 7.63), ('Kassel', 51.31, 9.48), ('Regensburg', 49.01, 12.10),
           ('Cottbus', 51.76, 14.33), ('Stettin', 53.43, 14.55), ('Frankfurt (Oder)', 52.35, 14.55), ('Greifswald', 54.09, 13.38),
           ('Wien', 48.21, 16.37), ('Zürich', 47.38, 8.54), ('Amsterdam', 52.37, 4.90), ('Kopenhagen', 55.68, 12.57), ('Prag', 50.08, 14.44)]


def wetter_art(code, wolken):
    if code in (95, 96, 99):
        return 'gewitter'
    if code in (71, 73, 75, 77, 85, 86):
        return 'schnee'
    if code in (51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82):
        return 'regen'
    if code in (45, 48):
        return 'nebel'
    if code == 3 or (wolken is not None and wolken >= 80):
        return 'wolkig'
    return 'klar'


def wetter(jetzt):
    """Aktuelles Wetter aller Städte in einer Anfrage. Bei einem Fehler bleibt der letzte Stand."""
    alt = lade(os.path.join(ALT, 'wetter.json'), {}) or {}
    try:
        q = urllib.parse.urlencode({'latitude': ','.join(f'{s[1]:.2f}' for s in STAEDTE),
                                    'longitude': ','.join(f'{s[2]:.2f}' for s in STAEDTE),
                                    'current': 'weather_code,cloud_cover,precipitation,is_day,temperature_2m', 'timezone': 'UTC'})
        roh = json.loads(hol('https://api.open-meteo.com/v1/forecast?' + q, versuche=2, timeout=20))
        liste = roh if isinstance(roh, list) else [roh]
        o = {}
        for (name, la, lo), r in zip(STAEDTE, liste):
            c = r.get('current') or {}
            code = c.get('weather_code')
            if code is None:
                continue
            tmp = c.get('temperature_2m')
            o[name] = [la, lo, wetter_art(int(code), c.get('cloud_cover')), int(code), c.get('precipitation') or 0,
                       round(tmp, 1) if isinstance(tmp, (int, float)) else None]
        if o:
            schreib('wetter.json', {'v': 1, 'stand': iso(jetzt), 's': o})
            log(f'Wetter für {len(o)} Städte')
            return
    except Exception as ex:  # noqa: BLE001
        log('Wetter nicht abrufbar:', type(ex).__name__, ex)
    if alt:
        schreib('wetter.json', alt)


def main():
    jetzt = dt.datetime.now(dt.timezone.utc)
    lokal = jetzt.astimezone(BERLIN)
    heute = lokal.date()
    os.makedirs(AUS, exist_ok=True)
    liste = lese_liste()
    alt_k = (lade(os.path.join(ALT, 'kurse.json'), {}) or {}).get('k', {})
    alt_v = lade(os.path.join(ALT, 'verlauf.json'), {}) or {}
    ids = lade(os.path.join(ALT, 'ids.json'), {}) or {}
    wp = [x for x in liste if x not in KRYPTO]
    kr = [x for x in liste if x in KRYPTO]
    kurse = {k: v for k, v in alt_k.items() if k in liste}
    werktag = lokal.weekday() < 5
    # Nur holen, was gerade gehandelt wird: Europa bis kurz nach Xetra-Schluss, US-Werte bis kurz nach US-Schluss, am Wochenende nichts
    offen_fuer = lambda isin: werktag and dt.time(7, 20) <= lokal.time() <= (dt.time(22, 15) if isin.startswith('US') else dt.time(17, 45))
    offen = [x for x in wp if offen_fuer(x)]
    fehlt = [x for x in wp if x not in kurse]
    log(f'{lokal:%d.%m.%Y %H:%M} Uhr · {len(wp)} Wertpapiere ({len(offen)} offen), {len(kr)} Krypto')

    fehler, neu = [], 0
    # 1. Aktuelle Kurse der Wertpapiere
    if offen or ALLES or fehlt:
        ziel = wp if ALLES else list(dict.fromkeys(offen + fehlt))
        for n, isin in enumerate(ziel):
            try:
                e = ids.get(isin)
                if not e or not e.get('link'):
                    e = ls_suche(isin)
                    time.sleep(PAUSE)
                    if not e:
                        fehler.append(f'{isin}: bei Lang & Schwarz nicht gefunden')
                        continue
                    ids[isin] = e
                k = None
                try:
                    k = ls_seite(e['link'], jetzt, DEBUG and n < 3)
                except Exception as ex:  # noqa: BLE001
                    log(f'   {isin}: Seite nicht lesbar ({ex})')
                if not k:
                    k = ls_intraday(e['id'], jetzt)
                    if k:
                        log(f'   {isin}: Kurs aus der Tageskurve')
                if not k:
                    fehler.append(f'{isin}: kein Kurs lesbar')
                    continue
                k['q'] = 'ls'
                if k.get('vt') is None and isin in kurse:
                    k['vt'] = kurse[isin].get('vt')
                kurse[isin] = k
                neu += 1
                if DEBUG:
                    log(f'   {isin} {e.get("name", "")[:28]:28} {k["p"]:>12} € · Vortag {k.get("vt")} · {k["t"]}')
            except Exception as ex:  # noqa: BLE001
                fehler.append(f'{isin}: {type(ex).__name__} {ex}')
            time.sleep(PAUSE)

    # 2. Krypto (läuft rund um die Uhr, am Wochenende holt der Dienst trotzdem nichts)
    kr_tage = {}
    for sym in (kr if (werktag or ALLES) else [x for x in kr if x not in kurse]):
        try:
            kurse[sym], kr_tage[sym] = kr_kurs(KRYPTO[sym], jetzt)
            neu += 1
            if DEBUG:
                log(f'   {sym:6} {kurse[sym]["p"]:>12} € · Vortag {kurse[sym].get("vt")}')
        except Exception as ex:  # noqa: BLE001
            fehler.append(f'{sym}: {type(ex).__name__} {ex}')
        time.sleep(PAUSE)

    # 3. Verlauf: einmal am Tag komplett, sonst nur was fehlt
    v_k = {k: v for k, v in (alt_v.get('k') or {}).items() if k in liste}
    tag_neu = alt_v.get('tag') != heute.isoformat()
    versucht = alt_v.get('versucht') or ''
    darf = not versucht or (jetzt - dt.datetime.fromisoformat(versucht.replace('Z', '+00:00'))) > dt.timedelta(minutes=50)
    v_ziel = liste if ALLES or (tag_neu and darf and werktag) else [x for x in liste if x not in v_k]
    v_fehl = 0
    if v_ziel:
        log(f'Verlauf für {len(v_ziel)} Werte …')
        for isin in v_ziel:
            try:
                if isin in KRYPTO:
                    tage = kr_tage.get(isin) or kr_verlauf(KRYPTO[isin], 1440)
                    wochen = kr_verlauf(KRYPTO[isin], 10080)
                    erster = tage[0][0] if tage else '9999'
                    reihe = [x for x in wochen if x[0] < erster] + tage
                elif isin in ids:
                    reihe = ls_verlauf(ids[isin]['id'])
                else:
                    continue
                h = ausduennen(reihe, jetzt.date() if isin in KRYPTO else heute)
                if h:
                    v_k[isin] = h
                else:
                    v_fehl += 1
            except Exception as ex:  # noqa: BLE001
                v_fehl += 1
                fehler.append(f'{isin}: Verlauf {type(ex).__name__} {ex}')
            time.sleep(PAUSE)
    verlauf = {'v': 1, 'stand': iso(jetzt) if v_ziel else alt_v.get('stand', iso(jetzt)), 'k': v_k,
               'tag': heute.isoformat() if (v_ziel and v_fehl <= len(v_ziel) // 3) or not tag_neu else alt_v.get('tag', ''),
               'versucht': iso(jetzt) if v_ziel else versucht}

    schreib('kurse.json', {'v': 1, 'stand': iso(jetzt), 'k': kurse, 'n': len(kurse), 'fehler': len(fehler)})
    schreib('verlauf.json', verlauf)
    schreib('ids.json', ids)
    wetter(jetzt)
    with open(os.path.join(AUS, 'README.md'), 'w', encoding='utf-8') as f:
        f.write('Automatisch erzeugte Kursdateien für die JATOS-App. Nicht von Hand ändern, sie werden alle paar Minuten überschrieben.\n')
    log(f'{neu} Kurse neu, {len(kurse)} in der Datei, Verlauf für {len(v_k)} Werte, {len(fehler)} Fehler')
    for f in fehler[:60]:
        log('  !', f)
    if not kurse:
        sys.exit(1)


if __name__ == '__main__':
    main()
