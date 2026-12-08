#!/usr/bin/env python3
"""Breng een app op de laatste versie van het sjabloon, zonder de app-eigen code te raken.

Gebruik:
    python3 -I tools/upgrade_motor.py <index.html van het nieuwe sjabloon> <app-map> [meer app-mappen…]

Haal het nieuwe sjabloon op met git clone https://github.com/schoolwijs/template-app.

Wat het doet in index.html:
  - deel 4 (MOTOR, tot het einde van het bestand) wordt dat van het nieuwe sjabloon;
  - het CSS-blok tussen /* >>> SJABLOON-COMPONENTEN */ en /* <<< SJABLOON-COMPONENTEN */ wordt dat van
    het sjabloon (ontbreekt het, dan wordt het vlak voor </style> ingevoegd);
  - een kopie van het origineel komt in <vakmap>/.check/index.voor-upgrade.html.
Deel 1–3, de sleutels en het manifest blijven ongemoeid. Draai daarna de checker.
"""
from __future__ import annotations

import pathlib
import shutil
import sys

MOTOR = "/* ============================================================================\n   4. MOTOR"
CSS_BEGIN = "/* >>> SJABLOON-COMPONENTEN"
CSS_EINDE = "/* <<< SJABLOON-COMPONENTEN */"


def css_blok(s: str) -> str:
    i = s.index(CSS_BEGIN)
    j = s.index(CSS_EINDE, i) + len(CSS_EINDE)
    return s[i:j]


def upgrade(sjabloon: pathlib.Path, app: pathlib.Path) -> str:
    bron = sjabloon.read_text(encoding="utf-8")
    f = app / "index.html"
    s = f.read_text(encoding="utf-8")
    if s.count(MOTOR) != 1:
        return f"✗ {f}: markering van deel 4 (MOTOR) niet (precies één keer) gevonden"
    uit = app.parent / ".check"
    uit.mkdir(exist_ok=True)
    shutil.copyfile(f, uit / "index.voor-upgrade.html")
    s = s[: s.index(MOTOR)] + bron[bron.index(MOTOR):]
    nieuw_css = css_blok(bron)
    if CSS_BEGIN in s:
        oud = css_blok(s)
        s = s.replace(oud, nieuw_css)
    else:
        # zonder markeringen: aan het einde van deel 2 (lay-out), vóór de app-eigen CSS
        LAYOUT = "   2. Lay-out"
        k = s.index("</style>", s.index(LAYOUT)) if LAYOUT in s else s.index("</style>")
        s = s[:k] + nieuw_css + "\n" + s[k:]
    f.write_text(s, encoding="utf-8")
    return f"✓ {f}"


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    sjabloon = pathlib.Path(sys.argv[1]).resolve()
    if sjabloon.is_dir():
        sjabloon = sjabloon / "index.html"
    ok = True
    for a in sys.argv[2:]:
        r = upgrade(sjabloon, pathlib.Path(a).resolve())
        ok &= r.startswith("✓")
        print(r)
    print("Draai nu de checker op deze apps.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
