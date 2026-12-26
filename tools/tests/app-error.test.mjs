// What the engine does when the app makes an error: it names the item (opgave) for Schoolwijs, and the learner (leerling) can go on.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

const START = `
  const named = [], sent = [], uncaught = [], progress = [];
  sw.progress = (done) => { progress.push(done); };
  sw.item = (id) => { named.push(id); };
  sw.evidence.answer = async (a) => { sent.push(a.item); return {}; };
  addEventListener('error', (e) => { uncaught.push([e.message, named.at(-1)]); });
  const assess = EXERCISE.assess, breakApp = () => { EXERCISE.assess = () => { throw new Error('kapot'); }; }, repairApp = () => { EXERCISE.assess = assess; };
  const answer = (correct = true) => handleAnswer(state.current, correct ? EXERCISE.correctAnswer(state.current) : EXERCISE.wrongAnswer(state.current));
  const next = () => $('panel').querySelector('.feedback .next');
  model = {}; await startSeries(); while (!state.awaiting) nextStep();`;
const run = (code) => inEngine(`${START}\n${code}`, {
  query: '', ctx: context({ variant: 'sjabloon-demo-tot-100', settings: { skills: ['vergelijken'], aantal: 3 } }),
});

describe('an error of the app', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  test('the engine names the item on the screen, and none on the end screen', async () => {
    const r = await run(`const first = [named.at(-1), state.current.id]; while (!$('practice').hidden) { if (state.awaiting) await answer(); else nextStep(); await new Promise((ok) => setTimeout(ok, 0)); } return { first, end: named.at(-1) };`);
    assert.equal(r.first[0], r.first[1]);
    assert.equal(r.end, null);
  });

  test('works with a Schoolwijs that does not know sw.item', async () => {
    const r = await run(`delete sw.item; await answer(); nextStep(); return state.phase;`);
    assert.ok(['vraag', 'voorbeeld'].includes(r), r);
  });

  test('an error in assess reaches Schoolwijs with the item, and the learner can go on', async () => {
    const r = await run(`const broken = state.current.id, shown = state.shown; breakApp(); await answer(); repairApp();
      const screen = { uncaught: [...uncaught], errors: html.dataset.swErrors, title: $('panel').querySelector('.feedback .title').textContent, button: next().textContent };
      next().click(); while (!state.awaiting) nextStep();
      return { ...screen, broken, sent, shown: [shown, state.shown], again: state.current.id === broken };`);
    assert.deepEqual(r.uncaught, [['Uncaught Error: kapot', r.broken]]);
    assert.equal(r.errors, '1');
    assert.equal(r.title, 'Er ging iets mis');
    assert.equal(r.button, 'Volgende');
    assert.deepEqual(r.sent, []);
    assert.deepEqual(r.shown, [1, 1], 'another question comes in its place');
    assert.equal(r.again, false);
  });

  test('an error at the second chance (tweede kans) keeps the first mistake', async () => {
    const r = await run(`const id = state.current.id, shown = state.shown; await answer(false); const phase = state.phase, bar = [progress.at(-1)]; breakApp(); await answer(); repairApp(); bar.push(progress.at(-1));
      const title = $('panel').querySelector('.feedback .title').textContent; next().click(); while (!state.awaiting) nextStep();
      return { phase, title, id, sent, bar, shown: [shown, state.shown] };`);
    assert.equal(r.phase, 'tip');
    assert.equal(r.title, 'Er ging iets mis');
    assert.deepEqual(r.sent, [r.id]);
    assert.deepEqual(r.shown, [1, 2]);
    assert.deepEqual(r.bar, [0, 1], 'the question counts in the bar of the player (speler)');
  });
});
