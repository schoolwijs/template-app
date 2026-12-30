// Tests of the print screen in the engine of app/index.html, in headless Chrome: who can open it, and what Schoolwijs gets.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

const run = (code, changes) => inEngine(code, { query: '', ctx: context({ assignment: null, request: null, ...changes }) });
const screen = "{ print: !$('printSheet')?.hidden, start: !$('start').hidden, back: $('printBackButton') ? !$('printBackButton').hidden : null }";

describe('the print screen in Chrome', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  for (const mode of ['learner', 'standalone']) {
    test(`in the mode ${mode} opens with the button on the start screen, and goes back`, async () => {
      const r = await run(`$('printButton').click(); const open = ${screen}; $('printBackButton').click(); return { open, after: !$('start').hidden };`, { mode });
      assert.deepEqual(r, { open: { print: true, start: false, back: true }, after: true });
    });
  }

  test('gives Schoolwijs cards (drilkaartjes) and a worksheet (invulblad) with the choices of the screen', async () => {
    const r = await run(`$('printButton').click();
      const tap = (label) => [...document.querySelectorAll('#printGroups .sw-tile')].find((b) => b.textContent === label).click();
      const pages = async () => { await swDownloadPrintPdf(); const { bytes, filename } = testPdfs.pop(); return [filename, (await PDFLib.PDFDocument.load(bytes)).getPageCount(), $('printStatus').textContent]; };
      tap('2 bladen (90)'); const cards = await pages(); tap('Invulblad'); const worksheet = await pages(); tap('Zonder'); return { cards, worksheet, withoutKey: (await pages())[1] };`);
    assert.deepEqual(r, { cards: ['sjabloon-demo-tot-1000-drilkaartjes.pdf', 4, 'PDF is klaar!'], worksheet: ['sjabloon-demo-tot-1000-invulblad.pdf', 2, 'PDF is klaar!'], withoutKey: 1 });
  });

  test('says it when the PDF fails', async () => {
    assert.equal(await run(`$('printButton').click(); EXERCISE.print.makeItems = () => { throw new Error('test'); }; await swDownloadPrintPdf(); return $('printStatus').textContent;`), 'De PDF kon niet worden gemaakt. Probeer opnieuw.');
  });

  for (const mode of ['guest', 'preview']) {
    test(`in the mode ${mode} has no button, because Schoolwijs has one beside the app`, async () => {
      assert.equal(await run("return !$('start').hidden && !$('printButton') && !$('printSheet');", { mode, learner: null }), true);
    });
  }

  test('does not open for a teacher (leerkracht) without a request', async () => {
    assert.equal((await run(`return ${screen};`, { mode: 'teacher', learner: null })).start, true);
  });
});
