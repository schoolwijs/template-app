#!/usr/bin/env python3
"""Controleer Schoolwijs hero apps tegen de regels uit https://www.schoolwijs.be/llms.txt.

Gebruik:
    python3 -I tools/check_app.py <app-map of map met apps> [...] [opties]

Een app-map is een map met schoolwijs.json, zoals app/ in dit sjabloon.
Geef je een hogere map op, dan worden alle schoolwijs.json eronder gecontroleerd.
De schermafdrukken komen in .check/ naast de app-map.
Heeft schoolwijs.json varianten (variants, schemaVersion 2), dan controleert het elke variant: het manifest met de
velden van de variant, de cover en de browsertest met ?variant=<id> (schermafdrukken in .check-<id>/).

Statisch: manifest, sleutels (sw-sleutels-blok == manifest), verboden API's, externe bronnen,
URL's die geladen of geopend worden (een regel met sw-tekst-url slaat die over), cover.svg,
bestandstypes en -groottes. Of een doelcode in de doelencatalogus staat, controleert check.mjs
van Schoolwijs (zie README.md).
Dynamisch (headless Chrome, uit te schakelen met --statisch):
  - ?shot=start|voorbeeld|vraag|juist|feedback|uitleg op 1920×870, 1366×550, 1024×610, 768×870 en 390×670 (feedback: na een
    eerste fout; met een tip is dat de tweede kans, de vraag opnieuw met de tip en het vorige antwoord)
    (exacte viewport via het DevTools-protocol, zie browser_check.mjs; vereist node ≥ 22):
    geen overloop, geen afgeknipte tekst/knoppen, geen kaart of knop die buiten haar container valt of een
    andere bedekt, geen JS- of consolefouten; per lay-out (data-layout): gestapeld = beeld ≥ 28 % van de
    hoogte, podium = beeld en paneel overlappen niet; geen groot leeg vlak in #oefen (een lege wand van ≥ 25 %
    van de breedte en ≥ 50 % van de hoogte, of ≥ 40 % van het vlak)
  - ?shot=autoplay: de hele reeks automatisch spelen; complete precies één keer
  - schermafdrukken van ?shot=feedback op alle formaten in <vakmap>/.check/
  - <vakmap>/schermafdruk.png = feedback op 1366×550 (voor de notitie; --geen-schermafdruk om over te slaan)
  - --lees large|dyslexia en --geluid-uit: dezelfde test met die voorkeur van de leerling (in .check-<voorkeur>/)
  - --set k=v (herhaalbaar) en --layout <naam>: elke meting met &set.k=v en &layout=<naam> (in .check-…/)
  - --items <bestand>: per regel een item-id; elk item ook als vraag, juist, feedback en uitleg op de 5 formaten
  - --alle: alle problemen van de matrix, niet enkel de eerste 12
  Elk probleem eindigt met de query om het na te spelen: [shot=…&skill=…&niveau=…&item=…], te gebruiken met
  node tools/browser_check.mjs --foto app/index.html "<query>" <formaat> uit.png

Exitcode 0 = alles groen, 1 = minstens één fout, 2 = een onbekende optie of een pad dat niet bestaat (de checker
test dan niets). Waarschuwingen laten de exitcode ongemoeid.
"""

from __future__ import annotations

import argparse
import html.parser
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import urllib.parse

CHROME = os.environ.get("CHROME_BIN", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
FORMATEN = [(1920, 870, "digibord"), (1366, 550, "chromebook"), (1024, 610, "ipad-liggend"), (768, 870, "ipad-staand"), (390, 670, "gsm")]
GRADES = {str(i) for i in range(1, 7)} | {f"s{i}" for i in range(1, 7)}
VAKKEN = {
    "wiskunde", "nederlands", "frans", "engels", "latijn", "wetenschap-en-techniek", "natuurwetenschappen",
    "techniek", "biologie", "chemie", "fysica", "geschiedenis", "aardrijkskunde", "ict", "informatica",
    "digitale-competentie", "economie", "burgerschap", "lichamelijke-opvoeding", "muzische-vorming",
    "kunst-en-cultuur",
}
XP_PLAFOND = {"perCorrect": 10, "perMilestone": 20, "perComplete": 30, "dailyCap": 150}
EXTENSIES = {"html", "htm", "css", "js", "mjs", "json", "txt", "md", "csv", "xml", "svg", "png", "jpg", "jpeg", "gif",
             "webp", "avif", "ico", "woff", "woff2", "ttf", "otf", "mp3", "ogg", "wav", "m4a", "mp4", "webm", "map"}
SETTING_TYPES = {"integer", "boolean", "choice", "multi", "text", "app"}
# Het langste tekstveld dat de upload aanvaardt; label geldt voor vaardigheden, fouttypes en mijlpalen.
LIMIETEN = {"title": 60, "summary": 160, "description": 4000, "label": 80}
# De velden die een variant mag vervangen; de andere velden horen bij de bundle (docs/sdk-v1.md §5 van Schoolwijs).
VARIANT_VELDEN = ("title", "summary", "description", "icon", "cover", "languages", "grades", "subjects", "duration",
                  "modes", "skills", "errorTypes", "milestones", "settings", "xp")
MAX_VARIANTEN = 30
APP_ID = re.compile(r"[a-z0-9-]{2,40}")
# Een doelcode: de doelenset en het block-ID, zoals lo:l4-2-2-17 (https://www.schoolwijs.be/doelen/llms.txt).
DOELCODE = re.compile(r"(lo|so[123]):[a-z0-9-]{1,60}")
VERBODEN = [
    (r"(?<![\w.])(window\.)?alert\s*\(", "alert() is geblokkeerd: toon meldingen in de pagina"),
    (r"(?<![\w.])(window\.)?confirm\s*\(", "confirm() is geblokkeerd"),
    (r"(?<![\w.])(window\.)?prompt\s*\(", "prompt() is geblokkeerd"),
    (r"(?<![\w.])eval\s*\(", "eval() is geblokkeerd"),
    (r"new\s+Function\s*\(", "new Function() is geblokkeerd"),
    (r"document\.cookie", "cookies zijn geblokkeerd"),
    (r"indexedDB", "IndexedDB is geblokkeerd"),
    (r"new\s+(Shared)?Worker\s*\(", "web workers zijn geblokkeerd"),
    (r"WebAssembly", "WebAssembly is geblokkeerd"),
    (r"getUserMedia|mediaDevices", "camera/microfoon zijn geblokkeerd"),
    (r"<iframe", "geen iframes (externe inhoud is geblokkeerd)"),
    (r"\sdownload\s*=", "downloads zijn geblokkeerd"),
]


class Rapport:
    def __init__(self, naam: str):
        self.naam = naam
        self.fouten: list[str] = []
        self.waarschuwingen: list[str] = []
        self.info: list[str] = []

    def fout(self, m: str):
        self.fouten.append(m)

    def let_op(self, m: str):
        self.waarschuwingen.append(m)

    def druk(self):
        status = "GROEN" if not self.fouten else "ROOD "
        print(f"[{status}] {self.naam}")
        for m in self.fouten:
            print(f"   ✗ {m}")
        for m in self.waarschuwingen:
            print(f"   ! {m}")
        for m in self.info:
            print(f"   · {m}")


# ------------------------------------------------------------------ statisch


def varianten(m: dict | None) -> list[dict]:
    """De varianten van de bundle; leeg zonder varianten."""
    v = (m or {}).get("variants")
    return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []


def app_manifesten(m: dict | None) -> list[dict]:
    """Het manifest van elke app: de bundle met de velden van een variant, of de bundle zelf zonder varianten."""
    bundle = {k: v for k, v in (m or {}).items() if k != "variants"}
    if not varianten(m):
        return [bundle]
    return [{**bundle, **{k: v for k, v in x.items() if k in VARIANT_VELDEN}, "id": x.get("id")} for x in varianten(m)]


def controleer_varianten(m: dict, r: Rapport):
    """De lijst variants: schemaVersion 2, 1 tot 30 varianten, elk met een eigen id en enkel velden die ze mag vervangen."""
    v = m["variants"]
    if m.get("schemaVersion") != 2:
        r.fout("variants: enkel bij schemaVersion 2")
    if not isinstance(v, list) or not 1 <= len(v) <= MAX_VARIANTEN:
        r.fout(f"variants: een lijst van 1 tot {MAX_VARIANTEN} varianten")
        return
    gezien = {m.get("id")}
    for i, x in enumerate(v):
        if not isinstance(x, dict):
            r.fout(f"variants[{i}] is geen object")
            continue
        vid = x.get("id")
        if not APP_ID.fullmatch(str(vid or "")):
            r.fout(f"variants[{i}].id '{vid}' voldoet niet aan [a-z0-9-]{{2,40}}")
        elif vid in gezien:
            r.fout(f"variants[{i}].id '{vid}' staat al in de bundle")
        gezien.add(vid)
        for k in x:
            if k != "id" and k not in VARIANT_VELDEN:
                r.fout(f"variants[{i}].{k}: een variant kan dit veld niet vervangen")


def controleer_manifest(app: pathlib.Path, r: Rapport) -> dict | None:
    p = app / "schoolwijs.json"
    try:
        m = json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        r.fout(f"schoolwijs.json is geen geldige JSON: {e}")
        return None
    if m.get("schemaVersion") not in (1, 2):
        r.fout("schemaVersion moet 1 of 2 zijn")
    if not APP_ID.fullmatch(str(m.get("id", ""))):
        r.fout(f"id '{m.get('id')}' voldoet niet aan [a-z0-9-]{{2,40}}")
    if "variants" in m:
        controleer_varianten(m, r)
        controleer_teksten(m, r)
        for am in app_manifesten(m):
            controleer_app(app, am, Voorvoegsel(r, f"variant {am.get('id')}: "))
    else:
        controleer_app(app, m, r)
    for u in m.get("uses", []):
        if u != "storage":
            r.fout(f"onbekende capability '{u}' (enkel 'storage' bestaat)")
    entry = m.get("entry", "index.html")
    if not (app / entry).exists():
        r.fout(f"entry '{entry}' bestaat niet")
    for veld in ("license", "source"):
        if veld in m:
            r.let_op(f"'{veld}' staat in het manifest: alleen invullen als het klopt")
    return m


class Voorvoegsel:
    """Een rapport dat elke melding begint met `voor`, zoals de naam van een variant."""

    def __init__(self, r: Rapport, voor: str):
        self.r, self.voor = r, voor

    def fout(self, m: str):
        self.r.fout(self.voor + m)

    def let_op(self, m: str):
        self.r.let_op(self.voor + m)


def controleer_teksten(m: dict, r: Rapport):
    for veld in ("title", "summary"):
        if not str(m.get(veld, "")).strip():
            r.fout(f"'{veld}' ontbreekt")
    for veld in ("title", "summary", "description"):
        if len(str(m.get(veld) or "")) > LIMIETEN[veld]:
            r.fout(f"'{veld}' is langer dan {LIMIETEN[veld]} tekens")


def controleer_app(app: pathlib.Path, m: dict, r: Rapport | Voorvoegsel):
    """De velden van één app: zonder varianten de bundle, met varianten de bundle met de velden van de variant."""
    controleer_teksten(m, r)
    for g in m.get("grades", []):
        if g not in GRADES:
            r.fout(f"onbekende grade '{g}' (toegelaten: 1–6, s1–s6)")
    if not m.get("grades"):
        r.let_op("geen grades opgegeven (filter in de bibliotheek)")
    for s in m.get("subjects", []):
        if s != s.lower():
            r.fout(f"subject '{s}' moet lowercase zijn")
        elif s not in VAKKEN:
            r.let_op(f"subject '{s}' staat niet in de afgesproken lijst ({', '.join(sorted(VAKKEN))})")
    if not m.get("subjects"):
        r.fout("geen subjects opgegeven")
    for mo in m.get("modes", []):
        if mo not in ("learner", "classroom"):
            r.fout(f"onbekende mode '{mo}' in modes (enkel learner/classroom)")
    for k, v in (m.get("xp") or {}).items():
        if k not in XP_PLAFOND:
            r.fout(f"onbekend xp-veld '{k}'")
        elif not isinstance(v, int) or v < 0 or v > XP_PLAFOND[k]:
            r.fout(f"xp.{k}={v} valt buiten het plafond ({XP_PLAFOND[k]})")
    for k, v in (m.get("skills") or {}).items():
        if not isinstance(v, dict) or not v.get("label"):
            r.fout(f"skill '{k}' heeft geen label")
        elif not isinstance(v.get("goals", []), list):
            r.fout(f"skill '{k}': goals moet een lijst zijn")
        elif not v.get("goals"):
            r.let_op(f"skill '{k}' heeft geen doel: zoek een doelcode op https://www.schoolwijs.be/doelen/llms.txt")
        else:
            for g in v["goals"]:
                if not isinstance(g, str) or not DOELCODE.fullmatch(g):
                    r.fout(f"skill '{k}': '{g}' is geen doelcode zoals lo:l4-2-2-17")
        if isinstance(v, dict) and len(str(v.get("label") or "")) > LIMIETEN["label"]:
            r.fout(f"skill '{k}': het label is langer dan {LIMIETEN['label']} tekens")
    for soort in ("errorTypes", "milestones"):
        for k, v in (m.get(soort) or {}).items():
            if not isinstance(v, str) or not v.strip():
                r.fout(f"{soort}.{k} heeft geen label")
            elif len(v) > LIMIETEN["label"]:
                r.fout(f"{soort}.{k}: het label is langer dan {LIMIETEN['label']} tekens")
    n_milestones = len(m.get("milestones") or {})
    if n_milestones and not 2 <= n_milestones <= 5:
        r.let_op(f"{n_milestones} mijlpalen (richtlijn: 2–5)")
    app_settings = 0
    for k, s in (m.get("settings") or {}).items():
        t = s.get("type")
        if t not in SETTING_TYPES:
            r.fout(f"setting '{k}': onbekend type '{t}'")
        if t != "app" and not s.get("label"):
            r.fout(f"setting '{k}' heeft geen label")
        if t == "app":
            app_settings += 1
        if t == "text" and s.get("maxLength", 0) > 200:
            r.fout(f"setting '{k}': maxLength > 200")
        if t in ("choice", "multi") and not s.get("options"):
            r.fout(f"setting '{k}' heeft geen options")
    if app_settings > 1:
        r.fout("maximaal één setting van type 'app'")
    cover = m.get("cover")
    if not cover:
        r.let_op("geen cover in het manifest")
    elif not (app / cover).exists():
        r.fout(f"cover '{cover}' bestaat niet")


class _Scripts(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.extern: list[tuple[str, str]] = []  # (tag, url)
        self.module_src: list[str] = []
        self._in_sleutels = False
        self.sleutels = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for attr in ("src", "href", "poster", "data"):
            if a.get(attr):
                self.extern.append((tag, a[attr]))
        if tag == "script" and a.get("type") == "module" and a.get("src"):
            self.module_src.append(a["src"])
        if tag == "script" and a.get("id") == "sw-sleutels":
            self._in_sleutels = True

    def handle_endtag(self, tag):
        if tag == "script":
            self._in_sleutels = False

    def handle_data(self, data):
        if self._in_sleutels:
            self.sleutels += data


def toegelaten_url(u: str) -> bool:
    u = u.strip()
    if u.startswith("/_sdk/"):
        return True
    if u.startswith(("#", "data:", "javascript:void")):
        return True
    if u.startswith("/") or re.match(r"^[a-z][a-z0-9+.-]*:", u, re.I) or u.startswith("//"):
        return False
    return True  # relatief


# Een URL telt enkel als de app ze laadt of opent: ze staat vlak na een van deze stukken code.
_LAADT = "|".join([
    r"""(?<![\w-])(?:src|href|srcset|poster|data|action|formaction|background)\s*[=:]\s*\\?["'`]?""",  # attribuut of eigenschap
    r"""\bsetAttribute\(\s*["'](?:src|href|srcset|poster|data|action)["']\s*,\s*["'`]""",
    r"""\burl\(\s*\\?["']?""",  # CSS
    r"""\bfetch\([^)]*?["'`]""",
    r"""\bimport\s*\([^)]*?["'`]""", r"""\bimport\b[^;'"`]*?\bfrom\s*["'`]""", r"""\bimport\s*["'`]""", r"""@import\s+(?:url\(\s*)?["']?""",
    r"""\bnew\s+(?:URL|Request|Audio|Image|EventSource|WebSocket|Worker|SharedWorker)\([^)]*?["'`]""",
    r"""\.open\(\s*["'`][A-Za-z]+["'`]\s*,\s*["'`]""",  # XMLHttpRequest.open('GET', …)
    r"""\b(?:sendBeacon|importScripts)\(\s*["'`]""",
    r"""\blocation(?:\.href)?\s*=\s*["'`]""", r"""\blocation\.(?:assign|replace)\(\s*["'`]""", r"""\bopen\(\s*["'`]""",
    r"""<(?:link|script)\b[^>]*""",  # binnen een <link>- of <script>-tag
])
LAADT = re.compile(rf"(?:{_LAADT})\s*$")
URL = re.compile(r"(?:https?|wss?)://[^\s'\"`<>)]+")


def geladen_urls(tekst: str) -> list[tuple[int, str]]:
    """De URL's die geladen of geopend worden (src=, href=, url(), fetch(), import, new URL(), XMLHttpRequest,
    location, <link>, <script> …), met hun regelnummer. Een regel met sw-tekst-url slaat de controle over."""
    gevonden = []
    for nr, regel in enumerate(tekst.splitlines(), 1):
        if "sw-tekst-url" in regel:
            continue
        for m in URL.finditer(regel):
            u = m.group(0)
            if u.startswith(("http://www.w3.org/", "https://www.w3.org/")):
                continue
            voor = regel[max(0, m.start() - 200):m.start()]
            if LAADT.search(voor) or "XMLHttpRequest" in regel:
                gevonden.append((nr, u))
    return gevonden


def controleer_html(app: pathlib.Path, m: dict | None, r: Rapport):
    entry = app / ((m or {}).get("entry") or "index.html")
    if not entry.exists():
        return
    tekst = entry.read_text(encoding="utf-8")
    p = _Scripts()
    p.feed(tekst)
    for tag, u in p.extern:
        if not toegelaten_url(u):
            r.fout(f"externe bron <{tag}> {u[:80]} (alleen relatieve paden en /_sdk/)")
    for u in p.module_src:
        if not u.startswith("/_sdk/"):
            r.fout(f"<script type=module src={u}>: houd JS inline in index.html (modules laden niet vanaf file://)")
    for patroon, uitleg in VERBODEN:
        if re.search(patroon, tekst):
            r.fout(uitleg)
    for u in re.findall(r"url\(\s*['\"]?([^'\")]+)", tekst):
        if not toegelaten_url(u):
            r.fout(f"externe url() in CSS: {u[:80]}")
    if re.search(r"@import", tekst):
        r.fout("@import in CSS: alles inline houden")
    for nr, u in geladen_urls(tekst):
        r.let_op(f"URL in de code: {u[:80]} (regel {nr}): wordt geblokkeerd als ze geladen of geopend wordt. "
                 f"Is het enkel tekst, zet dan sw-tekst-url in commentaar op die regel")
    if "window.Schoolwijs" not in tekst:
        r.fout("de app controleert niet of window.Schoolwijs bestaat (moet ook standalone werken)")
    if re.search(r"\blocalStorage\b", tekst):
        r.let_op("localStorage gebruikt: in de speler is dat de SDK-shim; liefst sw.storage")
    if not re.search(r"@media[^{]*min-width:\s*1600px", tekst):
        r.fout("geen digibord-media query (min-width: 1600px) and (min-height: 800px) met 1,5× tekst")
    if "data-sw-reading" not in tekst:
        r.let_op("geen regel voor html[data-sw-reading='large']")
    # sleutelblok
    if not p.sleutels.strip():
        r.fout("geen <script type=application/json id=sw-sleutels> met de gebruikte sleutels")
        return
    try:
        s = json.loads(p.sleutels)
    except Exception as e:  # noqa: BLE001
        r.fout(f"sw-sleutels is geen geldige JSON: {e}")
        return
    if m is not None:
        # Eén index.html dient alle varianten: de code gebruikt de sleutels van alle varianten samen.
        for soort in ("skills", "errorTypes", "milestones", "settings"):
            code = set(s.get(soort, []))
            mani = set().union(*((am.get(soort) or {}).keys() for am in app_manifesten(m)))
            if code - mani:
                r.fout(f"{soort} in de code maar niet in het manifest: {sorted(code - mani)}")
            if mani - code:
                r.let_op(f"{soort} in het manifest maar niet in sw-sleutels: {sorted(mani - code)}")
    # grootte
    if len(tekst.encode()) > 10 * 1024 * 1024:
        r.fout("index.html is groter dan 10 MB")


def controleer_cover(app: pathlib.Path, m: dict | None, r: Rapport):
    # Elke variant kan een eigen cover hebben: controleer elk bestand één keer.
    for naam in dict.fromkeys(am.get("cover") or "cover.svg" for am in app_manifesten(m)):
        controleer_svg(app / naam, naam, r)


def controleer_svg(pad: pathlib.Path, naam: str, r: Rapport):
    if not pad.exists():
        r.fout(f"{naam} ontbreekt")
        return
    t = pad.read_text(encoding="utf-8")
    root = re.search(r"<svg\b[^>]*>", t)
    if not root:
        r.fout(f"{naam} heeft geen <svg>-element")
        return
    a = root.group(0)
    if not re.search(r'viewBox\s*=\s*"0 0 960 540"', a):
        r.fout(f'{naam}: viewBox moet "0 0 960 540" zijn')
    if not re.search(r'width\s*=\s*"960"', a) or not re.search(r'height\s*=\s*"540"', a):
        r.fout(f"{naam}: width/height moeten 960 en 540 zijn")
    if re.search(r"<text\b", t):
        r.let_op(f"{naam} bevat <text>: geen titeltekst (Schoolwijs toont de titel al)")
    if re.search(r'(href|src)\s*=\s*"(https?:)?//', t) or "@import" in t or "<image" in t and "data:" not in t:
        r.fout(f"{naam} verwijst naar externe bestanden of fonts")


def controleer_bestanden(app: pathlib.Path, r: Rapport):
    totaal = 0
    n = 0
    for f in app.rglob("*"):
        if f.is_dir():
            continue
        n += 1
        totaal += f.stat().st_size
        ext = f.suffix.lower().lstrip(".")
        if f.name.startswith("."):
            r.fout(f"verborgen bestand in de app-map: {f.relative_to(app)} (zip wordt geweigerd)")
        elif ext not in EXTENSIES:
            r.fout(f"bestandstype niet toegelaten: {f.relative_to(app)}")
        if f.stat().st_size > 10 * 1024 * 1024:
            r.fout(f"bestand groter dan 10 MB: {f.relative_to(app)}")
    if n > 500:
        r.fout(f"{n} bestanden (max 500)")
    if totaal > 25 * 1024 * 1024:
        r.fout("app groter dan 25 MB")


# ------------------------------------------------------------------ dynamisch


def _slug(x: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", x.lower()).strip("-")[:40]


def _naspelen(t: dict) -> str:
    """De query om een scherm na te spelen met browser_check.mjs --foto (met het item als de motor het meldde)."""
    q = t.get("query") or f"shot={t.get('shot')}"
    if t.get("item") and "item=" not in q:
        q += f"&item={urllib.parse.quote(t['item'], safe='')}"
    return q


def controleer_dynamisch(app: pathlib.Path, m: dict | None, r: Rapport, schermafdruk: bool,
                         lees: str | None = None, geluid_uit: bool = False, sets: list[str] | None = None,
                         layout: str | None = None, items: pathlib.Path | None = None, alle: bool = False,
                         variant: str | None = None):
    if not pathlib.Path(CHROME).exists():
        r.let_op(f"Chrome niet gevonden op {CHROME}: dynamische controle overgeslagen (zet CHROME_BIN)")
        return
    node = shutil.which("node")
    if not node:
        r.let_op("node niet gevonden: dynamische controle overgeslagen")
        return
    entry = (m or {}).get("entry") or "index.html"
    vakmap = app.parent
    delen = [f"lees={lees}" if lees else "", "geluid=uit" if geluid_uit else ""]
    namen = [lees, "geluid-uit" if geluid_uit else None]
    for kv in sets or []:
        k, _, v = kv.partition("=")
        waarde = urllib.parse.quote(v.strip(), safe='[]",:/')
        delen.append(f"set.{k.strip()}={waarde}")
        namen.append(_slug(f"{k}-{v}"))
    if layout:
        delen.append(f"layout={layout}")
        namen.append(f"layout-{_slug(layout)}")
    if os.environ.get("SW_QUERY"):
        delen.append(os.environ["SW_QUERY"].lstrip("?&"))
        namen.append(_slug(os.environ["SW_QUERY"]))
    # De schermafdruk voor de notitie is die met de standaardvoorkeuren, bij varianten die van de eerste.
    schermafdruk = schermafdruk and not any(delen)
    if variant:
        delen.append(f"variant={variant}")
        namen.append(variant)
    extra = "&".join(x for x in delen if x)
    uit = vakmap / (".check" + "".join(f"-{x}" for x in namen if x))
    if uit.exists():
        shutil.rmtree(uit)
    script = pathlib.Path(__file__).with_name("browser_check.mjs")
    cmd = [node, str(script), str((app / entry).resolve()), str(uit)]
    n_items = 0
    if items:
        if not items.is_file():
            r.fout(f"--items: {items} bestaat niet")
            return
        n_items = sum(1 for x in items.read_text(encoding="utf-8").splitlines() if x.split("#")[0].strip())
        cmd += ["--items", str(items.resolve())]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=620 + 20 * n_items,
                             env={**os.environ, "CHROME_BIN": CHROME, "SW_QUERY": extra})
        data = json.loads(res.stdout or "{}")
    except (subprocess.TimeoutExpired, json.JSONDecodeError) as e:
        r.fout(f"browsertest mislukt: {e}")
        return
    if data.get("fout"):
        r.fout(f"browsertest mislukt: {data['fout']}")
        return
    for t in data.get("resultaten", []):
        shot = "tweede kans" if t["shot"] == "feedback" and t.get("tip") else t["shot"]
        waar = f"{shot} @ {t.get('formaat')} {t['w']}×{t['h']}"
        q = f" [{_naspelen(t)}]"
        if not t.get("klaar"):
            r.fout(f"{waar}: de app kwam niet klaar (data-sw-shot-ready ontbreekt){q}")
        if t.get("fouten"):
            r.fout(f"{waar}: JS-fouten {t.get('foutLijst')}{q}")
        for c in t.get("consoleFouten", []):
            r.fout(f"{waar}: console: {c}{q}")
        if (t.get("breedte") or 0) > t["w"] + 1:
            r.fout(f"{waar}: inhoud te breed, de pagina wordt {t.get('breedte')} px i.p.v. {t['w']} px (gsm zoomt uit){q}")
        if (t.get("overloopY") or 0) > 2 or (t.get("overloopX") or 0) > 2:
            r.fout(f"{waar}: past niet zonder scrollen (overloop {t.get('overloopX')}×{t.get('overloopY')} px){q}")
        for g in t.get("geknipt", []) + t.get("bedekt", []) + t.get("layoutFouten", []):
            r.fout(f"{waar}: {g}{q}")
    a = data.get("autoplay") or {}
    try:
        auto = json.loads(a.get("autoplay") or "{}")
    except json.JSONDecodeError:
        auto = {}
    if not auto:
        r.fout("autoplay: de reeks liep niet tot het einde (data-sw-autoplay ontbreekt)")
    else:
        if auto.get("complete") != 1:
            r.fout(f"autoplay: evidence.complete werd {auto.get('complete')} keer opgeroepen (moet 1 zijn)")
        if a.get("fouten") or a.get("consoleFouten"):
            r.fout(f"autoplay: fouten {a.get('foutLijst')} {a.get('consoleFouten')}")
        r.info.append(f"autoplay: {auto.get('antwoorden')} antwoorden ({auto.get('tips', 0)} na een tip) in {auto.get('stappen')} stappen, complete={auto.get('complete')}, "
                      f"mijlpalen={auto.get('mijlpalen')}, eindniveaus={auto.get('model')}")
        if auto.get("volgorde"):
            r.info.append(f"volgorde: {auto['volgorde']}")
    mx = data.get("matrix") or {}
    toon = None if alle else 12
    if mx.get("overgeslagen"):
        r.let_op(f"matrix: {mx['overgeslagen']}")
    else:
        probs = mx.get("problemen", [])
        for pr in probs[:toon]:
            r.fout(f"matrix: {pr}")
        if toon and len(probs) > toon:
            r.fout(f"matrix: … en nog {len(probs) - toon} probleem/problemen (alle: --alle)")
        if mx.get("afgebroken"):
            r.let_op("matrix: afgebroken na 520 s (niet alle combinaties gemeten)")
        r.info.append(f"matrix: {mx.get('combinaties')} schermen (vaardigheid × niveau × voorbeeld/vraag/juist/tweede kans of feedback/uitleg), "
                      f"{mx.get('metingen')} metingen op 5 formaten, {len(probs)} probleem/problemen")
    it = data.get("items")
    if it is not None:
        probs = it.get("problemen", [])
        for pr in probs[:toon]:
            r.fout(f"items: {pr}")
        if toon and len(probs) > toon:
            r.fout(f"items: … en nog {len(probs) - toon} probleem/problemen (alle: --alle)")
        if it.get("afgebroken"):
            r.let_op("items: afgebroken (niet alle items gemeten)")
        r.info.append(f"items: {it.get('ids')} items, {it.get('combinaties')} schermen (vraag/juist/feedback/uitleg), "
                      f"{it.get('metingen')} metingen op 5 formaten, {len(probs)} probleem/problemen")
    if extra:
        r.info.append(f"elke meting met: {extra}")
    if data.get("layouts") and len(set(data["layouts"].values())) > 1:
        r.info.append("lay-out: " + ", ".join(f"{k}={v}" for k, v in data["layouts"].items()))
    elif data.get("layouts") or data.get("layout"):
        r.info.append(f"lay-out: {next(iter((data.get('layouts') or {}).values()), None) or data['layout']}")
    r.info.append(f"browsertest: {data.get('duur')} s, {data.get('parallel')} pagina's tegelijk")
    r.info.append(f"schermafdrukken: {uit}")
    if schermafdruk:
        bron = uit / "feedback-chromebook-1366x550.png"
        if bron.exists():
            shutil.copyfile(bron, vakmap / "schermafdruk.png")
            r.info.append(f"schermafdruk voor de notitie: {vakmap / 'schermafdruk.png'}")


# ------------------------------------------------------------------ main


def vind_apps(paden: list[pathlib.Path]) -> list[pathlib.Path]:
    apps = []
    for p in paden:
        p = p.resolve()
        if (p / "schoolwijs.json").exists():
            apps.append(p)
            continue
        for m in sorted(p.rglob("schoolwijs.json")):
            if ".check" in m.parts or "node_modules" in m.parts:
                continue
            apps.append(m.parent)
    return apps


def controleer_paden(ap: argparse.ArgumentParser, paden: list[pathlib.Path]):
    """Een onbekende optie of een pad dat niet bestaat is een fout, geen app-map. Zo test de checker nooit stil
    iets anders dan gevraagd: zsh geeft "--lees large" uit een variabele door als één woord."""
    for p in paden:
        s = str(p)
        if s.startswith("-"):
            hint = (" Een optie en haar waarde kwamen als één woord binnen: schrijf ze los (--lees large),"
                    " of zet ze in zsh in een array: opties=(--lees large); check_app.py $opties app") if " " in s else ""
            ap.error(f"onbekende optie '{s}'.{hint}")
        if not p.exists():
            ap.error(f"'{s}' bestaat niet. Geef een app-map (met schoolwijs.json) of een map met apps.")
        if not vind_apps([p]):
            ap.error(f"geen app in '{s}': er staat geen schoolwijs.json in of onder die map.")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter,
                                 allow_abbrev=False)
    ap.add_argument("paden", nargs="+", type=pathlib.Path)
    ap.add_argument("--statisch", action="store_true", help="alleen statische controles (geen Chrome)")
    ap.add_argument("--geen-schermafdruk", action="store_true", help="schermafdruk.png niet (over)schrijven")
    ap.add_argument("--lees", choices=["large", "dyslexia"], help="test met de leesvoorkeur van de leerling (uitvoer in .check-<lees>/)")
    ap.add_argument("--geluid-uit", action="store_true", help="test zonder geluid, zoals de voorkeur sound: false")
    ap.add_argument("--set", action="append", default=[], metavar="K=V",
                    help="instelling voor elke meting, als &set.K=V (herhaalbaar), bv. --set stroom=b")
    ap.add_argument("--layout", choices=["naast", "gestapeld", "podium", "eigen"], help="lay-out voor elke meting, als &layout=<naam>")
    ap.add_argument("--items", type=pathlib.Path, metavar="BESTAND",
                    help="per regel een item-id: test die items ook als vraag, feedback en uitleg op de 5 formaten")
    ap.add_argument("--alle", action="store_true", help="toon alle problemen van de matrix, niet enkel de eerste 12")
    args = ap.parse_args()
    for kv in args.set:
        if not re.fullmatch(r"[A-Za-z0-9_-]+=.*", kv):
            ap.error(f"--set verwacht K=V, niet '{kv}'")
    if args.items and not args.items.is_file():
        ap.error(f"--items: '{args.items}' bestaat niet")
    controleer_paden(ap, args.paden)
    apps = vind_apps(args.paden)
    ids: dict[str, pathlib.Path] = {}
    rood = 0
    for app in apps:
        try:
            naam = str(app.relative_to(pathlib.Path.cwd()))
        except ValueError:
            naam = str(app)
        r = Rapport(naam)
        m = controleer_manifest(app, r)
        # De id van de bundle en van elke variant: Schoolwijs weigert een id die al in een andere map staat.
        for i in dict.fromkeys(x for x in [(m or {}).get("id"), *(am.get("id") for am in app_manifesten(m))] if x):
            if i in ids:
                r.fout(f"id '{i}' wordt ook gebruikt door {ids[i]}")
            ids[i] = app
        controleer_html(app, m, r)
        controleer_cover(app, m, r)
        controleer_bestanden(app, r)
        if not args.statisch:
            # Een variant speelt met ?variant=<id>, zoals standalone. Elke melding noemt dan de variant.
            for n, vid in enumerate([x.get("id") for x in varianten(m)] or [None]):
                sub = Rapport(naam) if vid else r
                controleer_dynamisch(app, m, sub, not args.geen_schermafdruk and n == 0, args.lees, args.geluid_uit,
                                     args.set, args.layout, args.items, args.alle, vid)
                if vid:
                    r.fouten += [f"variant {vid}: {x}" for x in sub.fouten]
                    r.waarschuwingen += [f"variant {vid}: {x}" for x in sub.waarschuwingen]
                    r.info += [f"variant {vid}: {x}" for x in sub.info]
        r.druk()
        rood += bool(r.fouten)
    print(f"\n{len(apps) - rood}/{len(apps)} apps groen")
    return 1 if rood else 0


if __name__ == "__main__":
    sys.exit(main())
