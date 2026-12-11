// Tests van tools/upgrade_motor.mjs: node --test 'tools/tests/*.test.mjs'
// Een "oude" app is een kopie van app/ met een ander deel 4, andere componenten en eigen code in deel 3.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const UPGRADE = join(ROOT, 'tools', 'upgrade_motor.mjs');
const SJABLOON = readFileSync(join(ROOT, 'app', 'index.html'), 'utf8');

const MOTOR = '   4. MOTOR';
const CSS_BEGIN = '/* >>> SJABLOON-COMPONENTEN';
const CSS_EINDE = '/* <<< SJABLOON-COMPONENTEN */';
const DEEL_3 = '   3. APP-SPECIFIEK: vervang dit blok.';

const mappen = [];
after(() => mappen.forEach((m) => rmSync(m, { recursive: true, force: true })));

/** Een app met deze index.html, in een eigen vakmap. Geeft de map van de app. */
function app(html) {
  const map = mkdtempSync(join(tmpdir(), 'sw-upgrade-'));
  mappen.push(map);
  cpSync(join(ROOT, 'app'), join(map, 'app'), { recursive: true });
  writeFileSync(join(map, 'app', 'index.html'), html);
  return join(map, 'app');
}

const vervang = (tekst, oud, nieuw) => {
  assert.equal(tekst.split(oud).length, 2, `'${oud}' staat niet precies één keer in de tekst`);
  return tekst.replace(oud, () => nieuw);
};

const componenten = (t) => t.slice(t.indexOf(CSS_BEGIN), t.indexOf(CSS_EINDE) + CSS_EINDE.length);

/** Het sjabloon met eigen code in deel 3: zo ziet een app eruit na een geslaagde upgrade. */
const EIGEN = vervang(SJABLOON, DEEL_3, `${DEEL_3} EIGEN CODE`);
/** Dezelfde app op een oudere versie van het sjabloon. */
const OUD = vervang(vervang(EIGEN, MOTOR, `${MOTOR} (OUDE MOTOR)`), CSS_BEGIN, `${CSS_BEGIN} (OUDE COMPONENTEN)`);

function upgrade(...args) {
  const res = spawnSync(process.execPath, [UPGRADE, ...args], { encoding: 'utf8' });
  return { code: res.status, uit: res.stdout + res.stderr };
}

const index = (a) => readFileSync(join(a, 'index.html'), 'utf8');

describe('upgrade_motor.mjs', () => {
  test('zet deel 4 en de componenten van het sjabloon in de app, en laat de eigen code staan', () => {
    const a = app(OUD);
    const { code, uit } = upgrade(join(ROOT, 'app', 'index.html'), a);
    assert.equal(code, 0, uit);
    assert.match(uit, /✓ .*index\.html/);
    assert.equal(index(a), EIGEN);
  });

  test('bewaart het origineel in .check naast de app', () => {
    const a = app(OUD);
    upgrade(join(ROOT, 'app'), a);
    assert.equal(readFileSync(join(dirname(a), '.check', 'index.voor-upgrade.html'), 'utf8'), OUD);
  });

  test('zet de componenten vóór </style> van de lay-out als de markeringen ontbreken', () => {
    const a = app(vervang(OUD, componenten(OUD), ''));
    const { code, uit } = upgrade(join(ROOT, 'app'), a);
    assert.equal(code, 0, uit);
    const na = index(a);
    assert.equal(na.split(CSS_BEGIN).length, 2, 'de componenten staan er niet precies één keer');
    const k = na.indexOf('</style>', na.indexOf('   2. Lay-out'));
    assert.equal(na.slice(k - componenten(SJABLOON).length - 1, k), `${componenten(SJABLOON)}\n`);
    assert.ok(na.includes(`${DEEL_3} EIGEN CODE`));
  });

  test('een tweede upgrade verandert niets', () => {
    const a = app(OUD);
    upgrade(join(ROOT, 'app'), a);
    upgrade(join(ROOT, 'app'), a);
    assert.equal(index(a), EIGEN);
  });

  test('laat een app zonder deel 4 ongemoeid', () => {
    const zonder = vervang(OUD, MOTOR, '   4. IETS ANDERS');
    const a = app(zonder);
    const { code, uit } = upgrade(join(ROOT, 'app'), a);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ .*markering van deel 4 \(MOTOR\) niet \(precies één keer\) gevonden/);
    assert.equal(index(a), zonder);
  });

  test('weigert een sjabloon zonder deel 4 of componenten', () => {
    const a = app(OUD);
    const { code, uit } = upgrade(join(ROOT, 'README.md'), a);
    assert.equal(code, 2, uit);
    assert.match(uit, /is dit index\.html van het sjabloon\?/);
    assert.equal(index(a), OUD);
  });

  test('toont de hulp zonder app, en met --help', () => {
    assert.equal(upgrade(join(ROOT, 'app')).code, 2);
    const { code, uit } = upgrade('--help');
    assert.equal(code, 0, uit);
    assert.match(uit, /Gebruik:\n {4}node tools\/upgrade_motor\.mjs/);
  });
});
