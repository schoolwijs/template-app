#!/usr/bin/env node
// Breng een app op de laatste versie van het sjabloon, zonder de app-eigen code te raken (geen dependencies, Node ≥ 22).
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const HULP = `Breng een app op de laatste versie van het sjabloon, zonder de app-eigen code te raken.

Gebruik:
    node tools/upgrade_motor.mjs <index.html van het nieuwe sjabloon> <app-map> [meer app-mappen…]

Haal het nieuwe sjabloon op met git clone https://github.com/schoolwijs/template-app.

Wat het doet in index.html:
  - deel 4 (MOTOR, tot het einde van het bestand) wordt dat van het nieuwe sjabloon;
  - het CSS-blok tussen /* >>> SJABLOON-COMPONENTEN */ en /* <<< SJABLOON-COMPONENTEN */ wordt dat van
    het sjabloon (ontbreekt het, dan wordt het vlak voor </style> ingevoegd);
  - een kopie van het origineel komt in <vakmap>/.check/index.voor-upgrade.html.
Deel 1–3, de sleutels en het manifest blijven ongemoeid. Draai daarna de checker.`;

const MOTOR = '/* ============================================================================\n   4. MOTOR';
const CSS_BEGIN = '/* >>> SJABLOON-COMPONENTEN';
const CSS_EINDE = '/* <<< SJABLOON-COMPONENTEN */';

/** Het CSS-blok van de componenten, of null als de markeringen ontbreken. */
function cssBlok(s) {
  const i = s.indexOf(CSS_BEGIN);
  const j = i < 0 ? -1 : s.indexOf(CSS_EINDE, i);
  return j < 0 ? null : s.slice(i, j + CSS_EINDE.length);
}

function upgrade(bron, app) {
  const f = join(app, 'index.html');
  let s = readFileSync(f, 'utf8');
  if (s.split(MOTOR).length !== 2) return `✗ ${f}: markering van deel 4 (MOTOR) niet (precies één keer) gevonden`;
  const uit = join(dirname(app), '.check');
  mkdirSync(uit, { recursive: true });
  copyFileSync(f, join(uit, 'index.voor-upgrade.html'));
  s = s.slice(0, s.indexOf(MOTOR)) + bron.slice(bron.indexOf(MOTOR));
  const nieuweCss = cssBlok(bron);
  const oud = cssBlok(s);
  if (oud) s = s.replace(oud, () => nieuweCss);
  else {
    // Zonder markeringen: aan het einde van deel 2 (lay-out), vóór de app-eigen CSS.
    const LAYOUT = '   2. Lay-out';
    const k = s.includes(LAYOUT) ? s.indexOf('</style>', s.indexOf(LAYOUT)) : s.indexOf('</style>');
    s = `${s.slice(0, k)}${nieuweCss}\n${s.slice(k)}`;
  }
  writeFileSync(f, s);
  return `✓ ${f}`;
}

const [sjabloonArg, ...apps] = process.argv.slice(2);
if (sjabloonArg === '-h' || sjabloonArg === '--help') {
  console.log(HULP);
  process.exit(0);
}
if (!sjabloonArg || !apps.length) {
  console.log(HULP);
  process.exit(2);
}
let sjabloon = resolve(sjabloonArg);
if (statSync(sjabloon).isDirectory()) sjabloon = join(sjabloon, 'index.html');
const bron = readFileSync(sjabloon, 'utf8');
if (!bron.includes(MOTOR) || !cssBlok(bron)) {
  console.log(`✗ ${sjabloon}: geen deel 4 (MOTOR) of geen blok SJABLOON-COMPONENTEN: is dit index.html van het sjabloon?`);
  process.exit(2);
}
let ok = true;
for (const app of apps) {
  const r = upgrade(bron, resolve(app));
  ok &&= r.startsWith('✓');
  console.log(r);
}
console.log('Draai nu de checker op deze apps.');
process.exitCode = ok ? 0 : 1;
