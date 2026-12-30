// Tests of the requests (verzoeken) of Schoolwijs in the engine of app/index.html: in headless Chrome, in a frame that nobody sees.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CHROME, HAS_CHROME, ask } from './engine-helper.mjs';

const { PDFDocument } = createRequire(import.meta.url)(fileURLToPath(new URL('../../libraries/pdf-lib.min.js', import.meta.url)));
const skip = HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)`;
const cards = { type: 'print', kind: 'cards', perPage: 45, pages: 1 };
const worksheet = { type: 'print', kind: 'worksheet', pages: 1, copies: 3 };
const classmates = [{ id: 'a', alias: 'Amina', avatar: '' }, { id: 'b', alias: 'Łukasz', avatar: '' }];
/** Runs this code after the exercise and before the engine. */
const first = (code) => (text) => text.replace('const sw = await connectToSchoolwijs();', () => `${code}\nconst sw = await connectToSchoolwijs();`);
/** Tells the page around the app what makeItems gets, as errors that do no harm. */
const logged = first(`{ const make = EXERCISE.print.makeItems; EXERCISE.print.makeItems = (chosen, { rnd, ...how }) => {
  parent.postMessage({ call: 'makeItems ' + JSON.stringify([chosen.skills.length, how]) }, '*'); return make.call(EXERCISE.print, chosen, { rnd, ...how }); }; }`);
const pagesOf = async ({ bytes }) => (await PDFDocument.load(bytes)).getPageCount();

describe('the request print in a frame that nobody sees', { skip }, () => {
  for (const [name, request, count, preset, pages, filename] of [
    ['45 cards (drilkaartjes) on a sheet', cards, 45, '5x9', 2, 'sjabloon-demo-tot-1000-drilkaartjes.pdf'],
    ['32 cards on a sheet, two sheets', { ...cards, perPage: 32, pages: 2 }, 64, '4x8', 4, 'sjabloon-demo-tot-1000-drilkaartjes.pdf'],
    ['18 cards on a sheet', { ...cards, perPage: 18 }, 18, '3x6', 2, 'sjabloon-demo-tot-1000-drilkaartjes.pdf'],
    ['a worksheet (invulblad) three times, and the answers once', worksheet, 30, '2x15', 4, 'sjabloon-demo-tot-1000-invulblad.pdf'],
    ['two worksheets, each three times', { ...worksheet, pages: 2 }, 60, '2x15', 8, 'sjabloon-demo-tot-1000-invulblad.pdf'],
  ]) {
    test(`gives one PDF with ${name}`, async () => {
      const { calls, pdfs } = await ask(request, { edit: logged, changes: { settings: { skills: ['ordenen'] } } });
      assert.deepEqual(calls, ['ready', `makeItems [1,{"count":${count},"kind":"${request.kind}","preset":"${preset}"}]`, 'print.pdf']);
      assert.equal(pdfs[0].filename, filename);
      assert.equal(await pagesOf(pdfs[0]), pages);
    });
  }

  test('makes a set (pakje) for each learner (leerling), with what they find hard', async () => {
    const { calls, pdfs } = await ask(cards, { edit: logged, changes: { classmates }, scores: { a: { 'v2-46-42': [0, 1] } } });
    const got = (scores) => `makeItems [4,${JSON.stringify({ count: 45, kind: 'cards', preset: '5x9', scores })}]`;
    assert.deepEqual(calls, ['ready', got({ 'v2-46-42': [0, 1] }), got({}), 'print.pdf']);
    assert.equal(await pagesOf(pdfs[0]), 4);
  });

  test('draws no screen', async () => {
    const { calls } = await ask(cards, { edit: (text) => text.replace('sw.ready();\nif (swRequestHandler)', "sw.ready();\nparent.postMessage({ call: 'screens ' + ['start', 'practice', 'printSheet'].filter((id) => $(id) && !$(id).hidden) }, '*');\nif (swRequestHandler)") });
    assert.deepEqual(calls, ['ready', 'screens ', 'print.pdf']);
  });

  for (const [name, options, message] of [
    ['the app cannot print', { edit: first('delete EXERCISE.print;') }, 'EXERCISE.print of vendor/pdf-lib.min.js ontbreekt'],
    ['the library is missing', { edit: first('delete window.PDFLib;') }, 'EXERCISE.print of vendor/pdf-lib.min.js ontbreekt'],
    ['makeItems fails', { edit: first("EXERCISE.print.makeItems = () => { throw new Error('geen getallen'); };") }, 'geen getallen'],
    ['makeItems gives nothing', { edit: first('EXERCISE.print.makeItems = () => [];') }, 'EXERCISE.print.makeItems gaf geen opgaven'],
    ['the scores of the class do not come', { changes: { classmates }, scores: null }, 'Geen resultaten'],
    ['there is no learner', { changes: { classmates: [] } }, 'Er is geen leerling om iets voor af te drukken'],
    ['Schoolwijs refuses the PDF', { edit: first("window.Schoolwijs.connect = ((connect) => async () => ({ ...await connect(), print: { pdf: async () => { throw new Error('te groot'); } } }))(window.Schoolwijs.connect);") }, 'te groot'],
    ['the size of the cards is unknown', { request: { ...cards, perPage: 7 } }, 'Dit kan niet op papier: {"type":"print","kind":"cards","perPage":7,"pages":1}'],
    ['the kind is unknown', { request: { type: 'print', kind: 'poster' } }, 'Dit kan niet op papier: {"type":"print","kind":"poster"}'],
  ]) {
    test(`tells the error and closes the app when ${name}`, async () => {
      const { request = cards, ...rest } = options, { calls } = await ask(request, rest);
      assert.deepEqual(calls, ['ready', `error: Uncaught Error: ${message}`, 'exit']);
    });
  }
});
