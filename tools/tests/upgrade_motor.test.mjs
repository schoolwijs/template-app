// Tests of tools/upgrade_motor.mjs: node --test 'tools/tests/*.test.mjs'
// An "old" app is a copy of app/ with another part 4, other components and own code in part 3.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const UPGRADE = join(ROOT, 'tools', 'upgrade_motor.mjs');
const TEMPLATE = readFileSync(join(ROOT, 'app', 'index.html'), 'utf8');

const ENGINE = '   4. ENGINE';
const CSS_BEGIN = '/* >>> TEMPLATE-COMPONENTS';
const CSS_END = '/* <<< TEMPLATE-COMPONENTS */';
const PART_3 = '   3. APP-SPECIFIC: replace this block.';

const dirs = [];
after(() => dirs.forEach((m) => rmSync(m, { recursive: true, force: true })));

/** An app with this index.html, in its own folder. Gives the folder of the app. */
function app(html) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-upgrade-'));
  dirs.push(dir);
  cpSync(join(ROOT, 'app'), join(dir, 'app'), { recursive: true });
  writeFileSync(join(dir, 'app', 'index.html'), html);
  return join(dir, 'app');
}

const replaceOnce = (text, old, fresh) => {
  assert.equal(text.split(old).length, 2, `'${old}' is not in the text exactly once`);
  return text.replace(old, () => fresh);
};

const components = (t) => t.slice(t.indexOf(CSS_BEGIN), t.indexOf(CSS_END) + CSS_END.length);

/** The template with own code in part 3: this is how an app looks after a successful upgrade. */
const OWN = replaceOnce(TEMPLATE, PART_3, `${PART_3} EIGEN CODE`);
/** The same app on an older version of the template. */
const OLD = replaceOnce(replaceOnce(OWN, ENGINE, `${ENGINE} (OLD ENGINE)`), CSS_BEGIN, `${CSS_BEGIN} (OUDE COMPONENTEN)`);

function upgrade(...args) {
  const res = spawnSync(process.execPath, [UPGRADE, ...args], { encoding: 'utf8' });
  return { code: res.status, out: res.stdout + res.stderr };
}

const index = (a) => readFileSync(join(a, 'index.html'), 'utf8');

describe('upgrade_motor.mjs', () => {
  test('puts part 4 and the components of the template in the app, and keeps the own code', () => {
    const a = app(OLD);
    const { code, out } = upgrade(join(ROOT, 'app', 'index.html'), a);
    assert.equal(code, 0, out);
    assert.match(out, /✓ .*index\.html/);
    assert.equal(index(a), OWN);
  });

  test('tells from which version of the engine to which one', () => {
    const VERSION = /^const SW_ENGINE_VERSION = (\d+);\n/m, now = VERSION.exec(TEMPLATE)[1];
    assert.match(upgrade(join(ROOT, 'app'), app(OLD.replace(VERSION, 'const SW_ENGINE_VERSION = 0;\n'))).out, new RegExp(`✓ .*: motor 0 → ${now}\n`));
    assert.match(upgrade(join(ROOT, 'app'), app(OLD.replace(VERSION, ''))).out, new RegExp(`✓ .*: motor zonder versie → ${now}\n`));
  });

  test('keeps the original in .check next to the app', () => {
    const a = app(OLD);
    upgrade(join(ROOT, 'app'), a);
    assert.equal(readFileSync(join(dirname(a), '.check', 'index.before-upgrade.html'), 'utf8'), OLD);
  });

  test('puts the components before the </style> of the layout when the markers are missing', () => {
    const a = app(replaceOnce(OLD, components(OLD), ''));
    const { code, out } = upgrade(join(ROOT, 'app'), a);
    assert.equal(code, 0, out);
    const upgraded = index(a);
    assert.equal(upgraded.split(CSS_BEGIN).length, 2, 'the components are not there exactly once');
    const k = upgraded.indexOf('</style>', upgraded.indexOf('   2. Layout'));
    assert.equal(upgraded.slice(k - components(TEMPLATE).length - 1, k), `${components(TEMPLATE)}\n`);
    assert.ok(upgraded.includes(`${PART_3} EIGEN CODE`));
  });

  test('a second upgrade changes nothing', () => {
    const a = app(OLD);
    upgrade(join(ROOT, 'app'), a);
    upgrade(join(ROOT, 'app'), a);
    assert.equal(index(a), OWN);
  });

  test('leaves an app without part 4 alone', () => {
    const without = replaceOnce(OLD, ENGINE, '   4. IETS ANDERS');
    const a = app(without);
    const { code, out } = upgrade(join(ROOT, 'app'), a);
    assert.equal(code, 1, out);
    assert.match(out, /✗ .*markering van deel 4 \(ENGINE\) niet \(precies één keer\) gevonden/);
    assert.equal(index(a), without);
  });

  test('refuses a template without part 4 or components', () => {
    const a = app(OLD);
    const { code, out } = upgrade(join(ROOT, 'README.md'), a);
    assert.equal(code, 2, out);
    assert.match(out, /is dit index\.html van het sjabloon\?/);
    assert.equal(index(a), OLD);
  });

  test('shows the help without an app, and with --help', () => {
    assert.equal(upgrade(join(ROOT, 'app')).code, 2);
    const { code, out } = upgrade('--help');
    assert.equal(code, 0, out);
    assert.match(out, /Gebruik:\n {4}node tools\/upgrade_motor\.mjs/);
  });
});
