#!/usr/bin/env node
// Bring an app to the latest version of the template (sjabloon), without touching the own code of the app (no dependencies, Node ≥ 22).
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const HELP = `Breng een app op de laatste versie van het sjabloon, zonder de app-eigen code te raken.

Gebruik:
    node tools/upgrade_motor.mjs <index.html van het nieuwe sjabloon> <app-map> [meer app-mappen…]

Haal het nieuwe sjabloon op met git clone https://github.com/schoolwijs/template-app.

Wat het doet in index.html:
  - deel 4 (ENGINE, tot het einde van het bestand) wordt dat van het nieuwe sjabloon;
  - het CSS-blok tussen /* >>> TEMPLATE-COMPONENTS */ en /* <<< TEMPLATE-COMPONENTS */ wordt dat van
    het sjabloon (ontbreekt het, dan wordt het vlak voor </style> ingevoegd);
  - een kopie van het origineel komt in <vakmap>/.check/index.before-upgrade.html.
Deel 1–3, de sleutels en het manifest blijven ongemoeid. Draai daarna de checker.`;

const ENGINE = '/* ============================================================================\n   4. ENGINE';
const CSS_BEGIN = '/* >>> TEMPLATE-COMPONENTS';
const CSS_END = '/* <<< TEMPLATE-COMPONENTS */';

/** The CSS block of the components, or null if the markers are missing. */
function cssBlock(s) {
  const i = s.indexOf(CSS_BEGIN);
  const j = i < 0 ? -1 : s.indexOf(CSS_END, i);
  return j < 0 ? null : s.slice(i, j + CSS_END.length);
}

/** The version of the engine. An engine from before the version numbers has none. */
const version = (s) => /^const SW_ENGINE_VERSION = (\d+);/m.exec(s)?.[1] ?? 'zonder versie';

function upgrade(source, app) {
  const f = join(app, 'index.html');
  let s = readFileSync(f, 'utf8');
  if (s.split(ENGINE).length !== 2) return `✗ ${f}: markering van deel 4 (ENGINE) niet (precies één keer) gevonden`;
  const out = join(dirname(app), '.check');
  const from = version(s);
  mkdirSync(out, { recursive: true });
  copyFileSync(f, join(out, 'index.before-upgrade.html'));
  s = s.slice(0, s.indexOf(ENGINE)) + source.slice(source.indexOf(ENGINE));
  const newCss = cssBlock(source);
  const old = cssBlock(s);
  if (old) s = s.replace(old, () => newCss);
  else {
    // Without markers: at the end of part 2 (layout), before the own CSS of the app.
    const LAYOUT = '   2. Layout';
    const k = s.includes(LAYOUT) ? s.indexOf('</style>', s.indexOf(LAYOUT)) : s.indexOf('</style>');
    s = `${s.slice(0, k)}${newCss}\n${s.slice(k)}`;
  }
  writeFileSync(f, s);
  return `✓ ${f}: motor ${from} → ${version(s)}`;
}

const [templateArg, ...apps] = process.argv.slice(2);
if (templateArg === '-h' || templateArg === '--help') {
  console.log(HELP);
  process.exit(0);
}
if (!templateArg || !apps.length) {
  console.log(HELP);
  process.exit(2);
}
let template = resolve(templateArg);
if (statSync(template).isDirectory()) template = join(template, 'index.html');
const source = readFileSync(template, 'utf8');
if (!source.includes(ENGINE) || !cssBlock(source)) {
  console.log(`✗ ${template}: geen deel 4 (ENGINE) of geen blok TEMPLATE-COMPONENTS: is dit index.html van het sjabloon?`);
  process.exit(2);
}
let ok = true;
for (const app of apps) {
  const r = upgrade(source, resolve(app));
  ok &&= r.startsWith('✓');
  console.log(r);
}
console.log('Draai nu de checker op deze apps.');
process.exitCode = ok ? 0 : 1;
