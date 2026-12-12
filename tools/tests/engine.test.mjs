// Tests of the engine and the components in app/index.html, in headless Chrome with a fake Schoolwijs (sw).
// node --test 'tools/tests/*.test.mjs'. They are skipped if Chrome is missing.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, inEngine } from './engine-helper.mjs';

describe('the engine in Chrome', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  describe('the text of a response', () => {
    test('keeps the signs < and > that are not a tag', async () => {
      const r = await inEngine(`return ['1 < 27 < 32', 'a < b en b > c', 'i<j and j>k', 'x<y>z'].map(clip);`);
      assert.deepEqual(r, ['1 < 27 < 32', 'a < b en b > c', 'i<j and j>k', 'x<y>z']);
    });

    test('removes real HTML tags', async () => {
      const r = await inEngine(`return [clip('<b>vet</b> en <span class="x">tekst</span><br/>'), swClip('Kleiner dan <em>10</em> < 20')];`);
      assert.deepEqual(r, ['vet en tekst', 'Kleiner dan 10 < 20']);
    });
  });
});
