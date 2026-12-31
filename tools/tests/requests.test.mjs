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

  test('puts the questions of a worksheet in the columns that the app chooses', async () => {
    const edit = (text) => logged(first("EXERCISE.print.worksheetPreset = '3x15';")(text));
    const { calls } = await ask(worksheet, { edit, changes: { settings: { skills: ['ordenen'] } } });
    assert.equal(calls[1], 'makeItems [1,{"count":45,"kind":"worksheet","preset":"3x15"}]');
  });

  test('makes a set (pakje) for each learner (leerling), with what they find hard', async () => {
    const { calls, pdfs } = await ask(cards, { edit: logged, changes: { classmates }, scores: { a: { 'v2-46-42': [0, 1] } } });
    const got = (scores) => `makeItems [4,${JSON.stringify({ count: 45, kind: 'cards', preset: '5x9', scores })}]`;
    assert.deepEqual(calls, ['ready', got({ 'v2-46-42': [0, 1] }), got({}), 'print.pdf']);
    assert.equal(await pagesOf(pdfs[0]), 4);
  });

  test('puts what a learner had wrong the last time on the cards of the demo', async () => {
    const edit = first(`{ const make = EXERCISE.print.makeItems; EXERCISE.print.makeItems = (...args) => { const items = make(...args); parent.postMessage({ call: items.slice(0, 5).map((i) => i.item.id).join() }, '*'); return items; }; }`);
    const scores = { a: { 'v2-46-42': [1, 0], 'v1-3-7': [0, 1], 'k1-3-5-7': [0], 'broken': [0], 'o1-9-4-6': [0.5] } };
    const { calls } = await ask(cards, { edit, scores, changes: { classmates: classmates.slice(0, 1), settings: { skills: ['vergelijken', 'ordenen'] } } });
    assert.match(calls[1], /^v1-[\d-]+,v2-46-42,v1-[\d-]+,o1-9-4-6,v1-/); // not what went well later, or another skill
  });

  test('draws no screen', async () => {
    const { calls } = await ask(cards, { edit: (text) => text.replace('sw.ready();\nif (swRequestHandler)', "sw.ready();\nparent.postMessage({ call: 'screens ' + ['start', 'practice', 'end'].filter((id) => $(id) && !$(id).hidden) }, '*');\nif (swRequestHandler)") });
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

const sheetRequest = { type: 'print', kind: 'sheet' };
const nobody = (sheet) => ({ sheet, learner: null, answers: [] });

describe('the request print for sheets (bladen) that the app marks', { skip }, () => {
  test('gives one PDF with a sheet and a code of its own for each learner (leerling)', async () => {
    const { calls, pdfs, codes } = await ask(sheetRequest, { changes: { classmates, class: { name: '4A' } } });
    assert.deepEqual(calls, ['ready', 'print.code', 'print.code', 'print.pdf']);
    assert.equal(pdfs[0].filename, 'sjabloon-demo-tot-1000-bladen.pdf');
    assert.equal(await pagesOf(pdfs[0]), 2);
    assert.notEqual(codes[0], codes[1]);
  });

  for (const [name, options, message] of [
    ['the app has no sheet', { changes: { classmates }, edit: first('delete EXERCISE.print.sheet;') }, 'Dit kan niet op papier: {"type":"print","kind":"sheet"}'],
    ['there is no class', {}, 'Dit kan niet op papier: {"type":"print","kind":"sheet"}'],
    ['the app fails while it draws', { changes: { classmates }, edit: first("EXERCISE.print.sheet = () => { throw new Error('geen plaats'); };") }, 'geen plaats'],
    ['Schoolwijs refuses the data of the code', { changes: { classmates }, edit: first("EXERCISE.print.sheet = () => 'x';") }, 'INVALID'],
  ]) {
    test(`tells the error and closes the app when ${name}`, async () => {
      assert.deepEqual((await ask(sheetRequest, options)).calls, ['ready', `error: Uncaught Error: ${message}`, 'exit']);
    });
  }
});

/** A picture of an empty page with 3 pixels for each mm. `colored` has [row, choice] of each box (vakje) of the demo that is colored in. */
function picture(colored) {
  const width = 630, height = 891, pixels = Buffer.alloc(width * height * 4, 255);
  for (const [row, choice] of colored) {
    const left = (96 + choice * 30) * 3, top = Math.round((64 + row * 15.5) * 3);
    for (let y = top; y < top + 18; y++) for (let x = left; x < left + 18; x++) pixels.fill(80, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  return { width, height, pixels: pixels.toString('base64') };
}

describe('the request marking (nakijken)', { skip }, () => {
  const changes = { classmates, settings: { skills: ['ordenen'] } };

  test('reads a sheet that the demo made: whose it is, and what is correct, wrong, empty or unsure', async () => {
    const { codes: [data] } = await ask(sheetRequest, { changes }), map = [3, 0, 0, 0, 3, 0, 0, 0];
    const image = picture([...Array.from({ length: 10 }, (_, row) => [row, 0]), [11, 0], [11, 2]]);
    const otherQuestions = data.slice(0, -1) + (data.endsWith('1') ? '0' : '1');
    const { calls, replies } = await ask({ type: 'marking' }, { changes, sheets: [{ id: 's1', data: data.padEnd(170, '0'), map, image }, { id: 's2', data: otherQuestions, map, image }] });
    assert.deepEqual(calls, ['ready', 'reply', 'reply', 'done']);
    const { sheet, learner, answers } = replies[0];
    assert.deepEqual([sheet, learner, answers.length], ['s1', 'a', 12]);
    for (const { prompt, expected, verdict, response } of answers.slice(0, 10)) {
      const chosen = /\d+/.exec(prompt)[0];
      assert.deepEqual([verdict, response], chosen === expected ? ['correct', undefined] : ['wrong', chosen]);
    }
    assert.deepEqual(answers.slice(10).map((a) => a.verdict), ['empty', 'unsure']);
    assert.deepEqual(answers[0].area, { x: 93, y: 61, w: 90, h: 12 });
    assert.deepEqual(replies[1], nobody('s2'), 'the questions of another version');
  });

  test('gives the app the picture, the data, the settings, the class, and the pixel of a place on the page', async () => {
    const edit = first(`EXERCISE.marking = ({ image, pixelAt, ...rest }) => ({ learner: 'b', answers: [{ got: [image.width, pixelAt(10, 20), rest] }] });`);
    const { replies } = await ask({ type: 'marking' }, { changes, edit, sheets: [{ id: 's1', data: '101', map: [2, 0, 5, 0, 3, 7, 0.1, 0] }] });
    assert.deepEqual(replies, [{ sheet: 's1', learner: 'b', answers: [{ got: [1, [12.5, 33.5], { data: '101', settings: { skills: ['ordenen'], aantal: 10 }, classmates }] }] }]);
  });

  test('replies without answers when the app fails on a sheet, and not again when Schoolwijs refuses the reply', async () => {
    const edit = first(`EXERCISE.marking = async ({ data }) => { if (data === 'broken') throw new Error('onleesbaar'); return { learner: 'a', answers: [{ prompt: data }] }; };`);
    const { calls, replies } = await ask({ type: 'marking' }, { changes, edit, sheets: [{ id: 's1', data: 'broken' }, { id: 's2', data: 'x'.repeat(41) }, { id: 's3', data: 'good' }] });
    assert.deepEqual(calls, ['ready', 'error: Uncaught Error: onleesbaar', 'reply', 'refused', 'error: Uncaught Error: INVALID', 'reply', 'done']);
    assert.deepEqual(replies, [nobody('s1'), { sheet: 's3', learner: 'a', answers: [{ prompt: 'good' }] }]);
  });

  test('tells the error and closes the app when the app cannot mark', async () => {
    assert.deepEqual((await ask({ type: 'marking' }, { changes, edit: first('delete EXERCISE.marking;') })).calls, ['ready', 'error: Uncaught Error: EXERCISE.marking ontbreekt', 'exit']);
  });
});
