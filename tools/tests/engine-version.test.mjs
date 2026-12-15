// The engine has a version number, so that an app shows on which engine it runs. tools/engine-version.json keeps the number with a
// hash of what upgrade_motor.mjs copies: part 4 and the components. So the engine cannot change without a look at the number.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = readFileSync(join(ROOT, 'app', 'index.html'), 'utf8');
const saved = JSON.parse(readFileSync(join(ROOT, 'tools', 'engine-version.json'), 'utf8'));

// The same markers as in upgrade_motor.mjs.
const CSS_END = '/* <<< TEMPLATE-COMPONENTS */';
const components = html.slice(html.indexOf('/* >>> TEMPLATE-COMPONENTS'), html.indexOf(CSS_END) + CSS_END.length);
const engine = html.slice(html.indexOf('   4. ENGINE'));

test('the engine has the version of engine-version.json', () => {
  assert.equal(Number(/^const SW_ENGINE_VERSION = (\d+);/m.exec(engine)?.[1]), saved.version);
});

test('the engine did not change since this version', () => {
  const sha256 = createHash('sha256').update(components).update(engine).digest('hex');
  assert.equal(sha256, saved.sha256, 'The engine or the components changed. Raise SW_ENGINE_VERSION in app/index.html (once per pull request), '
    + `and put the same version and "sha256" of the new engine in tools/engine-version.json. This test shows that hash as the actual value.`);
});
