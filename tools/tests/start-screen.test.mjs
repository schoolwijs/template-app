// Tests of the start screen of the engine in app/index.html, in headless Chrome: the choices, their pictures and their speakers.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

const VOICE = `<script>
  window.spoken = [];
  speechSynthesis.getVoices = () => [{ lang: 'nl-BE', name: 'Robot' }];
  speechSynthesis.speak = (u) => spoken.push(u.text);
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
</script>`;
// tile(label) is a choice. on() gives the labels of the choices that are on.
const TOOLS = `
  const tile = (label) => [...document.querySelectorAll('#start .sw-tile')].find((b) => b.textContent.trim() === label);
  const on = () => [...document.querySelectorAll('#start .sw-tile[aria-pressed="true"]')].map((b) => b.textContent.trim());
  const all = () => document.querySelector('#start .choice-all');`;
const onStart = (code, { settings = {}, preferences = {}, size = [1366, 550], voice = false } = {}) => inEngine(`${TOOLS}\n${code}`, {
  query: '', size, edit: (html) => (voice ? html.replace('<script type="module">', () => `${VOICE}<script type="module">`) : html),
  ctx: context({ mode: 'guest', assignment: null, variant: 'sjabloon-demo-tot-100', settings, preferences: { sound: true, reducedMotion: true, reading: 'default', readAloud: false, ...preferences } }),
});

describe('the start screen', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  describe('a choice with more than one answer', () => {
    test('a tap while everything is on chooses only that part', async () => {
      const r = await onStart(`const before = on(); tile('Ordenen').click(); return { before, after: on(), skills: settings().skills };`);
      assert.deepEqual(r, { before: ['Vergelijken', 'Ordenen', 'Koppelen'], after: ['Ordenen'], skills: ['ordenen'] });
    });

    test('the first tap also chooses only that part when the app turned on some parts', async () => {
      const settings = { skills: ['vergelijken', 'ordenen'] };
      const tapped = (label) => onStart(`tile('${label}').click(); return on();`, { settings });
      assert.deepEqual([await tapped('Vergelijken'), await tapped('Koppelen')], [['Vergelijken'], ['Koppelen']]);
    });

    test('the choice of the learner (leerling) for the previous series stays, and a tap changes one part', async () => {
      const r = await onStart(`tile('Koppelen').click(); tile('Vergelijken').click(); showStart(); const before = on(); tile('Koppelen').click(); return { before, after: on() };`);
      assert.deepEqual(r, { before: ['Vergelijken', 'Koppelen'], after: ['Vergelijken'] });
    });

    test('a next tap adds a part, or takes it away, but the last one stays', async () => {
      const r = await onStart(`tile('Koppelen').click(); tile('Vergelijken').click(); const two = [on(), settings().skills]; tile('Koppelen').click(); const one = on(); tile('Vergelijken').click(); return { two, one, last: on() };`);
      assert.deepEqual(r, { two: [['Vergelijken', 'Koppelen'], ['vergelijken', 'koppelen']], one: ['Vergelijken'], last: ['Vergelijken'] });
    });

    test('has a button Alles that puts everything on again, and that shows only when something is off', async () => {
      const r = await onStart(`const seen = () => getComputedStyle(all()).visibility; const before = seen(); tile('Ordenen').click(); const chosen = seen(); all().click(); return { text: all().textContent, before, chosen, after: seen(), on: on().length };`);
      assert.deepEqual(r, { text: 'Alles', before: 'hidden', chosen: 'visible', after: 'hidden', on: 3 });
    });

    test('shows a ✓ on each part that is on, without a change of size', async () => {
      const r = await onStart(`const mark = (label) => getComputedStyle(tile(label), '::after').content, width = () => tile('Koppelen').getBoundingClientRect().width;
        const before = width(); tile('Ordenen').click(); return { on: mark('Ordenen'), off: mark('Koppelen'), same: Math.abs(width() - before) < 1 };`);
      assert.deepEqual(r, { on: '"✓"', off: 'none', same: true });
    });
  });

  test('a choice with one answer has no Alles and no ✓', async () => {
    const r = await onStart(`EXERCISE.choices = [{ setting: 'aantal', label: 'Hoeveel?', options: [{ value: 5, label: '5' }, { value: 10, label: '10' }] }]; showStart();
      const mark = getComputedStyle(tile('10'), '::after').content; tile('5').click(); return { on: on(), all: Boolean(all()), mark, aantal: settings().aantal };`);
    assert.deepEqual(r, { on: ['5'], all: false, mark: 'none', aantal: 5 });
  });

  test('a choice can have a picture, next to its name', async () => {
    const r = await onStart(`for (const o of EXERCISE.choices[0].options) delete o.picture; EXERCISE.choices[0].options[1].picture = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>'; showStart();
      const box = tile('Ordenen').querySelector('.choice-picture svg').getBoundingClientRect(); return { drawn: box.width > 20 && box.height > 20, others: document.querySelectorAll('.choice-picture').length };`);
    assert.deepEqual(r, { drawn: true, others: 1 });
  });

  describe('reads aloud', () => {
    const speakers = "document.querySelectorAll('#start .read-aloud').length";

    test('the text and each choice with the setting voorlezen, after a tap', async () => {
      const r = await onStart(`const n = ${speakers}, before = spoken.length; document.querySelector('#startText .read-aloud').click(); tile('Ordenen').parentElement.querySelector('.read-aloud').click();
        return { n, before, spoken, on: on().length };`, { settings: { voorlezen: true }, voice: true });
      assert.equal(r.n, 4);
      assert.equal(r.before, 0);
      assert.match(r.spoken[0], /^Sjabloon: getallen tot 100\. Kiezen, slepen/);
      assert.equal(r.spoken[1], 'Ordenen');
      assert.equal(r.on, 3, 'a tap on a speaker chooses nothing');
    });

    test('the text and the choices with one speaker, when the learner (leerling) has the preference read aloud', async () => {
      const r = await onStart(`const n = ${speakers}; document.querySelector('#startText .read-aloud').click(); return { n, spoken };`, { preferences: { readAloud: true }, voice: true });
      assert.equal(r.n, 1);
      assert.match(r.spoken[0], /Wat oefen je\? Vergelijken, Ordenen, Koppelen\.$/);
    });

    test('nothing without the setting and the preference, or when the sound is off', async () => {
      assert.equal(await onStart(`return ${speakers};`, { voice: true }), 0);
      assert.equal(await onStart(`html.dataset.swSound = 'false'; showStart(); return ${speakers};`, { settings: { voorlezen: true }, voice: true }), 0);
    });
  });
});
