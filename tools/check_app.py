#!/usr/bin/env python3
"""Controleer Schoolwijs hero apps tegen de regels uit https://www.schoolwijs.be/llms.txt.

Gebruik:
    python3 -I tools/check_app.py <app-map of map met apps> [...] [opties]

Een app-map is een map met schoolwijs.json, zoals app/ in dit sjabloon.
Geef je een hogere map op, dan worden alle schoolwijs.json eronder gecontroleerd.
De schermafdrukken komen in .check/ naast de app-map.

Eerst de regels van de upload, met check.mjs van Schoolwijs: het manifest, de doelcodes, de bestanden en wat niet
werkt in Schoolwijs. De checker haalt check.mjs bij elke start op van Schoolwijs. Met SW_CHECK_MJS=<pad> neemt hij
dat bestand.
Dan de regels van het sjabloon: sleutels (sw-sleutels-blok == manifest), window.Schoolwijs, de digibord-media query,
data-sw-reading, <script type=module src> en cover.svg.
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
import tempfile
import urllib.parse
import urllib.request

CHROME = os.environ.get("CHROME_BIN", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
FORMATEN = [(1920, 870, "digibord"), (1366, 550, "chromebook"), (1024, 610, "ipad-liggend"), (768, 870, "ipad-staand"), (390, 670, "gsm")]
CHECK_MJS = "https://www.schoolwijs.be/_sdk/check.mjs"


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


def haal_check_mjs() -> pathlib.Path | str:
    """check.mjs van Schoolwijs, met de regels van de upload zoals ze vandaag gelden. Geeft het pad of de fout."""
    eigen = os.environ.get("SW_CHECK_MJS")
    if eigen:
        return pathlib.Path(eigen) if pathlib.Path(eigen).is_file() else f"SW_CHECK_MJS: '{eigen}' bestaat niet"
    try:
        with urllib.request.urlopen(CHECK_MJS, timeout=60) as res:
            data = res.read()
    except OSError as e:
        return f"{CHECK_MJS} niet opgehaald ({e}). Zet SW_CHECK_MJS op een check.mjs op je computer"
    pad = pathlib.Path(tempfile.gettempdir()) / "schoolwijs-check.mjs"
    tmp = pad.with_name(f"{pad.name}.{os.getpid()}")
    tmp.write_bytes(data)
    tmp.replace(pad)
    return pad


def controleer_upload(app: pathlib.Path, check_mjs: pathlib.Path | str, r: Rapport):
    if isinstance(check_mjs, str):
        r.fout(check_mjs)
        return
    node = shutil.which("node")
    if not node:
        r.fout("node niet gevonden: de regels van de upload zijn niet gecontroleerd")
        return
    res = subprocess.run([node, str(check_mjs), str(app)], capture_output=True, text=True, timeout=120)
    voor = len(r.fouten)
    lijst = None
    for regel in res.stdout.splitlines():
        if regel.startswith("Fouten:"):
            lijst = r.fouten
        elif regel.startswith("Waarschuwingen:"):
            lijst = r.waarschuwingen
        elif regel.startswith("In orde:"):
            lijst = r.info
            r.info.append(regel)
        elif regel.startswith("Fout: "):
            r.fout(regel.removeprefix("Fout: "))
        elif regel.startswith("- ") and lijst is not None:
            lijst.append(regel.removeprefix("- "))
        elif not regel.strip():
            lijst = None
    if res.returncode != 0 and len(r.fouten) == voor:
        r.fout(f"check.mjs: {(res.stdout + res.stderr).strip()[-500:]}")


def lees_manifest(app: pathlib.Path) -> dict | None:
    """Het manifest, voor de regels van het sjabloon. Een ongeldig manifest meldt check.mjs."""
    try:
        m = json.loads((app / "schoolwijs.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return m if isinstance(m, dict) else None


class _Scripts(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.module_src: list[str] = []
        self._in_sleutels = False
        self.sleutels = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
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


def controleer_html(app: pathlib.Path, m: dict | None, r: Rapport):
    entry = app / ((m or {}).get("entry") or "index.html")
    if not entry.exists():
        return
    tekst = entry.read_text(encoding="utf-8")
    p = _Scripts()
    p.feed(tekst)
    for u in p.module_src:
        if not u.startswith("/_sdk/"):
            r.fout(f"<script type=module src={u}>: houd JS inline in index.html (modules laden niet vanaf file://)")
    if "window.Schoolwijs" not in tekst:
        r.fout("de app controleert niet of window.Schoolwijs bestaat (moet ook standalone werken)")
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
                         layout: str | None = None, items: pathlib.Path | None = None, alle: bool = False):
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
    extra = "&".join(x for x in delen if x)
    uit = vakmap / (".check" + "".join(f"-{x}" for x in namen if x))
    schermafdruk = schermafdruk and not extra  # de schermafdruk voor de notitie is die met de standaardvoorkeuren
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
    check_mjs = haal_check_mjs()
    ids: dict[str, pathlib.Path] = {}
    rood = 0
    for app in apps:
        try:
            naam = str(app.relative_to(pathlib.Path.cwd()))
        except ValueError:
            naam = str(app)
        r = Rapport(naam)
        controleer_upload(app, check_mjs, r)
        m = lees_manifest(app)
        if m and m.get("id"):
            if m["id"] in ids:
                r.fout(f"id '{m['id']}' wordt ook gebruikt door {ids[m['id']]}")
            ids[m["id"]] = app
        controleer_html(app, m, r)
        controleer_cover(app, m, r)
        if not args.statisch:
            controleer_dynamisch(app, m, r, not args.geen_schermafdruk, args.lees, args.geluid_uit,
                                 args.set, args.layout, args.items, args.alle)
        r.druk()
        rood += bool(r.fouten)
    print(f"\n{len(apps) - rood}/{len(apps)} apps groen")
    return 1 if rood else 0


if __name__ == "__main__":
    sys.exit(main())
