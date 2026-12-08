#!/usr/bin/env python3
"""Controleer Schoolwijs hero apps tegen de regels uit https://www.schoolwijs.be/llms.txt.

Gebruik:
    python3 -I tools/check_app.py <app-map of map met apps> [...] [opties]

Een app-map is een map met schoolwijs.json, zoals app/ in dit sjabloon.
Geef je een hogere map op, dan worden alle schoolwijs.json eronder gecontroleerd.
De schermafdrukken komen in .check/ naast de app-map.

Statisch: manifest, sleutels (sw-sleutels-blok == manifest), verboden API's, externe bronnen,
cover.svg, bestandstypes en -groottes. Of een doelcode in de doelencatalogus staat, controleert
check.mjs van Schoolwijs (zie README.md).
Dynamisch (headless Chrome, uit te schakelen met --statisch):
  - ?shot=start|voorbeeld|vraag|feedback op 1920×870, 1366×550, 1024×610, 768×870 en 390×670
    (exacte viewport via het DevTools-protocol, zie browser_check.mjs; vereist node ≥ 22):
    geen overloop, geen afgeknipte tekst/knoppen, geen JS- of consolefouten
  - ?shot=autoplay: de hele reeks automatisch spelen; complete precies één keer
  - schermafdrukken van ?shot=feedback op alle formaten in <vakmap>/.check/
  - <vakmap>/schermafdruk.png = feedback op 1366×550 (voor de notitie; --geen-schermafdruk om over te slaan)
  - --lees large|dyslexia en --geluid-uit: dezelfde test met die voorkeur van de leerling (in .check-<voorkeur>/)

Exitcode 0 = alles groen, 1 = minstens één fout. Waarschuwingen laten de exitcode ongemoeid.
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


def controleer_manifest(app: pathlib.Path, r: Rapport) -> dict | None:
    p = app / "schoolwijs.json"
    try:
        m = json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        r.fout(f"schoolwijs.json is geen geldige JSON: {e}")
        return None
    if m.get("schemaVersion") != 1:
        r.fout("schemaVersion moet 1 zijn")
    if not re.fullmatch(r"[a-z0-9-]{2,40}", str(m.get("id", ""))):
        r.fout(f"id '{m.get('id')}' voldoet niet aan [a-z0-9-]{{2,40}}")
    for veld in ("title", "summary"):
        if not str(m.get(veld, "")).strip():
            r.fout(f"'{veld}' ontbreekt")
    for veld in ("title", "summary", "description"):
        if len(str(m.get(veld) or "")) > LIMIETEN[veld]:
            r.fout(f"'{veld}' is langer dan {LIMIETEN[veld]} tekens")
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
    for u in m.get("uses", []):
        if u != "storage":
            r.fout(f"onbekende capability '{u}' (enkel 'storage' bestaat)")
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
    entry = m.get("entry", "index.html")
    if not (app / entry).exists():
        r.fout(f"entry '{entry}' bestaat niet")
    for veld in ("license", "source"):
        if veld in m:
            r.let_op(f"'{veld}' staat in het manifest: alleen invullen als het klopt")
    return m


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
    for u in re.findall(r"https?://[^\s'\"<>)]+", tekst):
        if not u.startswith(("http://www.w3.org/", "https://www.w3.org/")):
            r.let_op(f"URL in de code: {u[:80]} (wordt geblokkeerd als ze geladen wordt)")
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
        for soort in ("skills", "errorTypes", "milestones", "settings"):
            code = set(s.get(soort, []))
            mani = set((m.get(soort) or {}).keys())
            if code - mani:
                r.fout(f"{soort} in de code maar niet in het manifest: {sorted(code - mani)}")
            if mani - code:
                r.let_op(f"{soort} in het manifest maar niet in sw-sleutels: {sorted(mani - code)}")
    # grootte
    if len(tekst.encode()) > 10 * 1024 * 1024:
        r.fout("index.html is groter dan 10 MB")


def controleer_cover(app: pathlib.Path, m: dict | None, r: Rapport):
    pad = app / ((m or {}).get("cover") or "cover.svg")
    if not pad.exists():
        r.fout("cover.svg ontbreekt")
        return
    t = pad.read_text(encoding="utf-8")
    root = re.search(r"<svg\b[^>]*>", t)
    if not root:
        r.fout("cover.svg heeft geen <svg>-element")
        return
    a = root.group(0)
    if not re.search(r'viewBox\s*=\s*"0 0 960 540"', a):
        r.fout('cover.svg: viewBox moet "0 0 960 540" zijn')
    if not re.search(r'width\s*=\s*"960"', a) or not re.search(r'height\s*=\s*"540"', a):
        r.fout("cover.svg: width/height moeten 960 en 540 zijn")
    if re.search(r"<text\b", t):
        r.let_op("cover.svg bevat <text>: geen titeltekst (Schoolwijs toont de titel al)")
    if re.search(r'(href|src)\s*=\s*"(https?:)?//', t) or "@import" in t or "<image" in t and "data:" not in t:
        r.fout("cover.svg verwijst naar externe bestanden of fonts")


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


def controleer_dynamisch(app: pathlib.Path, m: dict | None, r: Rapport, schermafdruk: bool,
                         lees: str | None = None, geluid_uit: bool = False):
    if not pathlib.Path(CHROME).exists():
        r.let_op(f"Chrome niet gevonden op {CHROME}: dynamische controle overgeslagen (zet CHROME_BIN)")
        return
    node = shutil.which("node")
    if not node:
        r.let_op("node niet gevonden: dynamische controle overgeslagen")
        return
    entry = (m or {}).get("entry") or "index.html"
    vakmap = app.parent
    extra = "&".join(x for x in (f"lees={lees}" if lees else "", "geluid=uit" if geluid_uit else "") if x)
    uit = vakmap / (".check" + "".join(f"-{x}" for x in (lees, "geluid-uit" if geluid_uit else None) if x))
    schermafdruk = schermafdruk and not extra  # de schermafdruk voor de notitie is die met de standaardvoorkeuren
    if uit.exists():
        shutil.rmtree(uit)
    script = pathlib.Path(__file__).with_name("browser_check.mjs")
    try:
        res = subprocess.run([node, str(script), str((app / entry).resolve()), str(uit)], capture_output=True, text=True,
                             timeout=620, env={**os.environ, "CHROME_BIN": CHROME, "SW_QUERY": extra})
        data = json.loads(res.stdout or "{}")
    except (subprocess.TimeoutExpired, json.JSONDecodeError) as e:
        r.fout(f"browsertest mislukt: {e}")
        return
    if data.get("fout"):
        r.fout(f"browsertest mislukt: {data['fout']}")
        return
    for t in data.get("resultaten", []):
        waar = f"{t['shot']} @ {t.get('formaat')} {t['w']}×{t['h']}"
        if not t.get("klaar"):
            r.fout(f"{waar}: de app kwam niet klaar (data-sw-shot-ready ontbreekt)")
        if t.get("fouten"):
            r.fout(f"{waar}: JS-fouten {t.get('foutLijst')}")
        for c in t.get("consoleFouten", []):
            r.fout(f"{waar}: console: {c}")
        if (t.get("breedte") or 0) > t["w"] + 1:
            r.fout(f"{waar}: inhoud te breed, de pagina wordt {t.get('breedte')} px i.p.v. {t['w']} px (gsm zoomt uit)")
        if (t.get("overloopY") or 0) > 2 or (t.get("overloopX") or 0) > 2:
            r.fout(f"{waar}: past niet zonder scrollen (overloop {t.get('overloopX')}×{t.get('overloopY')} px)")
        for g in t.get("geknipt", []):
            r.fout(f"{waar}: {g}")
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
    if mx.get("overgeslagen"):
        r.let_op(f"matrix: {mx['overgeslagen']}")
    else:
        probs = mx.get("problemen", [])
        for pr in probs[:12]:
            r.fout(f"matrix: {pr}")
        if len(probs) > 12:
            r.fout(f"matrix: … en nog {len(probs) - 12} probleem/problemen")
        if mx.get("afgebroken"):
            r.let_op("matrix: afgebroken na 520 s (niet alle combinaties gemeten)")
        r.info.append(f"matrix: {mx.get('combinaties')} schermen (vaardigheid × niveau × voorbeeld/vraag/feedback/uitleg), "
                      f"{mx.get('metingen')} metingen op 5 formaten, {len(probs)} probleem/problemen")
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


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("paden", nargs="+", type=pathlib.Path)
    ap.add_argument("--statisch", action="store_true", help="alleen statische controles (geen Chrome)")
    ap.add_argument("--geen-schermafdruk", action="store_true", help="schermafdruk.png niet (over)schrijven")
    ap.add_argument("--lees", choices=["large", "dyslexia"], help="test met de leesvoorkeur van de leerling (uitvoer in .check-<lees>/)")
    ap.add_argument("--geluid-uit", action="store_true", help="test zonder geluid, zoals de voorkeur sound: false")
    args = ap.parse_args()
    apps = vind_apps(args.paden)
    if not apps:
        print("Geen apps gevonden (map met schoolwijs.json).")
        return 1
    ids: dict[str, pathlib.Path] = {}
    rood = 0
    for app in apps:
        try:
            naam = str(app.relative_to(pathlib.Path.cwd()))
        except ValueError:
            naam = str(app)
        r = Rapport(naam)
        m = controleer_manifest(app, r)
        if m and m.get("id"):
            if m["id"] in ids:
                r.fout(f"id '{m['id']}' wordt ook gebruikt door {ids[m['id']]}")
            ids[m["id"]] = app
        controleer_html(app, m, r)
        controleer_cover(app, m, r)
        controleer_bestanden(app, r)
        if not args.statisch:
            controleer_dynamisch(app, m, r, not args.geen_schermafdruk, args.lees, args.geluid_uit)
        r.druk()
        rood += bool(r.fouten)
    print(f"\n{len(apps) - rood}/{len(apps)} apps groen")
    return 1 if rood else 0


if __name__ == "__main__":
    sys.exit(main())
