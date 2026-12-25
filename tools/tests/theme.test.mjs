// The checker shows an app with the theme.css and the letters of Schoolwijs, as a learner (leerling) sees it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CHROME, HAS_CHROME } from './engine-helper.mjs';

const TOOLS = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'sw-theme-'));
after(() => rmSync(dir, { recursive: true, force: true }));

// A theme with a color of its own, and one font. The page says in console.error what it got, because the checker shows that.
mkdirSync(join(dir, 'theme/fonts'), { recursive: true });
copyFileSync(join(TOOLS, 'fonts/wide.woff2'), join(dir, 'theme/fonts/test.woff2'));
writeFileSync(join(dir, 'theme/theme.css'), "@font-face { font-family: 'Nunito'; font-weight: 700; src: url('./fonts/test.woff2') format('woff2'); }\n:root { --sw-bg: rgb(1, 2, 3); }");
writeFileSync(join(dir, 'index.html'), `<!doctype html><link rel="stylesheet" href="/_sdk/v1/theme.css"><p>Tekst</p><script type="module">
  const loaded = async (font) => { try { return (await document.fonts.load(font)).length; } catch (e) { return e.name; } };
  console.error(JSON.stringify({ background: getComputedStyle(document.documentElement).getPropertyValue('--sw-bg').trim(), nunito: await loaded('700 16px Nunito'), verdana: await loaded('16px Verdana'), verdanaBold: await loaded('800 16px Verdana') }));
  document.documentElement.dataset.swShotReady = '1';
</script>`);

const photo = (theme) => spawnSync(process.execPath, [join(TOOLS, 'browser_check.mjs'), '--foto', join(dir, 'index.html'), 'scherm=start', 'gsm', join(dir, 'foto.png')],
  { encoding: 'utf8', env: { ...process.env, SW_THEME: theme } });

describe('the theme of Schoolwijs in the checker', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  test('gives an app theme.css, its fonts, and the same letters for dyslexia on each computer', () => {
    const { consoleErrors } = JSON.parse(photo(join(dir, 'theme')).stdout);
    assert.deepEqual(JSON.parse(consoleErrors[0]), { background: 'rgb(1, 2, 3)', nunito: 1, verdana: 1, verdanaBold: 1 });
  });

  test('stops when there is no theme, because other letters give other results', () => {
    const { stdout, status } = photo(join(dir, 'bestaat-niet'));
    assert.equal(status, 2);
    assert.match(JSON.parse(stdout).error, /theme\.css.*SW_THEME/);
  });
});
