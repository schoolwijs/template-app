// The hint (tip) that the learner (leerling) can ask before the answer.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

describe('the hint before the answer in Chrome', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  /** Keeps what goes to Schoolwijs. `ask` does what <sw-guide> does when the learner opens the hint. */
  const SETUP = `
    const sent = []; sw.evidence.answer = async (a) => { sent.push([a.correct, a.hints ?? 0]); return {}; };
    const item = state.current, model = skillModel(item.skill), early = () => $('panel').querySelector('.is-early');
    const ask = () => { early().removeAttribute('waits'); early().dispatchEvent(new Event('open', { bubbles: true })); };
    const right = () => handleAnswer(item, EXERCISE.correctAnswer(item)), wrong = () => handleAnswer(item, EXERCISE.wrongAnswer(item));`;

  test('a question without hintBefore has no hint before the answer', async () => {
    assert.equal(await inEngine(`delete EXERCISE.hintBefore; showQuestion(state.current); return $('panel').querySelector('.is-early');`), null);
  });

  test('an answer after that hint counts as one with help: XP, but nothing for the level (niveau)', async () => {
    const r = await inEngine(`${SETUP} const waits = early().hasAttribute('waits'); ask(); await right(); return { waits, sent, streak: model.streak, correct: model.correct };`);
    assert.deepEqual(r, { waits: true, sent: [[true, 1]], streak: 0, correct: 1 });
  });

  test('an answer without that hint counts as always, and the button goes away', async () => {
    const r = await inEngine(`${SETUP} await right(); return { waits: early().hasAttribute('waits'), shown: getComputedStyle(early()).visibility, sent, streak: model.streak };`);
    assert.deepEqual(r, { waits: false, shown: 'hidden', sent: [[true, 0]], streak: 1 });
  });

  test('the second chance (tweede kans) has only the hint about the mistake', async () => {
    const r = await inEngine(`${SETUP} ask(); await wrong(); return { early: early(), hints: $('panel').querySelectorAll(':scope > .hint-box').length, sent };`);
    assert.deepEqual(r, { early: null, hints: 1, sent: [[false, 1]] });
  });

  test('the hint waits again when the same question comes back in the series (reeks)', async () => {
    const r = await inEngine(`${SETUP} ask(); await wrong(); await wrong(); showQuestion(item); return early().hasAttribute('waits');`);
    assert.equal(r, true);
  });

  test('with read aloud on, a speaker reads the hint', async () => {
    const r = await inEngine(`const said = []; speechSynthesis.getVoices = () => [{ lang: 'nl-BE', name: 'Testje' }]; speechSynthesis.speak = (u) => said.push(u.text);
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      EXERCISE.hintBefore = () => 'Begin bij <b>5</b>.'; showQuestion(state.current); $('panel').querySelector('.is-early .read-aloud').click(); return said;`, { ctx: context({ preferences: { sound: true, reducedMotion: true, reading: 'default', readAloud: true } }) });
    assert.deepEqual(r, ['Tip: Begin bij 5.']);
  });

  test('an error in hintBefore does not stop the question', async () => {
    const r = await inEngine(`EXERCISE.hintBefore = () => { throw new Error('kapot'); }; showQuestion(state.current); return { early: $('panel').querySelector('.is-early'), errors: JSON.parse(html.dataset.swErrorList), tiles: $('panel').querySelectorAll('.sw-tile').length };`);
    assert.deepEqual(r, { early: null, errors: ['kapot'], tiles: 2 });
  });

  for (const layout of ['podium', 'naast', 'gestapeld']) for (const size of [[1366, 768], [390, 670]]) {
    test(`the hint before the answer covers nothing and moves nothing in ${layout} at ${size[0]} px`, async () => {
      const r = await inEngine(`const box = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
        const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        ${SETUP} await frame(); const look = () => ({ stage: box($('stage')), font: getComputedStyle(html).fontSize });
        const before = look(), hint = box(early()), check = box($('panel').querySelector('.check-row .status')); ask(); await frame(); const open = look();
        await wrong(); await wrong(); await frame(); return { before, open, after: look(), hint, check };`, { size, query: `scherm=vraag&vaardigheid=sorteren&indeling=${layout}` });
      assert.deepEqual(r.open, r.before);
      assert.deepEqual(r.after, r.before);
      const [left, top, right, bottom] = r.hint, [l, t, r2, b] = r.check;
      assert.ok(left >= r2 || right <= l || top >= b || bottom <= t, `the hint ${r.hint} covers the text of Check ${r.check}`);
      assert.ok(bottom <= size[1] && right <= size[0], `the hint ${r.hint} is on the screen`);
    });
  }
});
