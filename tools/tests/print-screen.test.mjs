// Tests of the print screen in the engine of app/index.html, in headless Chrome: who can open it, and what Schoolwijs gets.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

// The demo prints nothing, so the test gives it a print part and the library.
const withPrint = (text) => text.replace('<script src="/_sdk/v1.js"></script>', '<script>window.PDFLib = {};</script><script src="/_sdk/v1.js"></script>')
  .replace('const sw = await connectToSchoolwijs();', "EXERCISE.print = { makeItems: () => [] };\nconst sw = await connectToSchoolwijs();");
const run = (code, changes) => inEngine(code, { query: '', edit: withPrint, ctx: context({ assignment: null, request: null, ...changes }) });
const screen = "{ print: !$('printSheet')?.hidden, start: !$('start').hidden, back: $('printBackButton') ? !$('printBackButton').hidden : null }";

describe('the print screen in Chrome', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  for (const mode of ['learner', 'guest', 'standalone']) {
    test(`in the mode ${mode} opens with the button on the start screen, and goes back`, async () => {
      const r = await run(`$('printButton').click(); const open = ${screen}; $('printBackButton').click(); return { open, after: !$('start').hidden };`, { mode });
      assert.deepEqual(r, { open: { print: true, start: false, back: true }, after: true });
    });
  }

  test('opens at once at the request (verzoek) print of Schoolwijs, without a way back', async () => {
    assert.deepEqual(await run(`return ${screen};`, { mode: 'teacher', learner: null, request: { type: 'print' } }), { print: true, start: false, back: false });
  });

  test('does not open for a teacher (leerkracht) without a request', async () => {
    assert.equal((await run(`return ${screen};`, { mode: 'teacher', learner: null })).start, true);
  });
});
