// Tests of the series in the engine of app/index.html, in headless Chrome: how many questions come, which ones, and the score.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

// play(wrong) plays a whole series as a learner (leerling). wrong(item, n) says if question n gets a wrong answer first; the answer
// after a hint (tip) is always correct. `asked` has the ids in the order of the questions, `done` what evidence.complete got.
// pool(skill, ids) lets makeItem draw from these ids only. `steps` has the examples (voorbeelden) and the questions of the last
// series, in their order: 'example vergelijken 1', 'v1-3-7'.
const PLAY = `
  const saved = {}, progress = []; let done = null;
  sw.storage.get = async (k) => saved[k] ?? null; sw.storage.set = async (k, v) => { saved[k] = structuredClone(v); };
  sw.evidence.complete = async (c) => { done = c; return {}; };
  sw.progress = (d, t) => { progress.push([d, t]); };
  const pools = {}, pool = (skill, ids) => { pools[skill] = ids; };
  const make = EXERCISE.makeItem;
  EXERCISE.makeItem = function (skill, level, rnd, inst) { const ids = pools[skill]; return ids ? this.itemFromId(ids[Math.floor(rnd() * ids.length)]) : make.call(this, skill, level, rnd, inst); };
  let steps = [];
  EXERCISE.example = (skill, level) => ({ html: \`<p id="test-example">example \${skill} \${level}</p>\` });
  const play = async (wrong = () => false) => {
    const asked = []; steps = []; completed = false; done = null; progress.length = 0;
    await startSeries();
    for (let i = 0; i < 500 && !$('practice').hidden; i++) {
      if (state.phase === 'voorbeeld') steps.push($('test-example').textContent);
      if (!state.awaiting) { nextStep(); continue; }
      const item = state.current, hint = state.hintFor === item.id;
      if (!hint) { asked.push(item.id); steps.push(item.id); }
      await handleAnswer(item, !hint && wrong(item, asked.length) ? EXERCISE.wrongAnswer(item) : EXERCISE.correctAnswer(item));
    }
    while (!done) await new Promise((ok) => setTimeout(ok, 0)); // the engine saves first, and then reports the end
    return asked;
  };`;
const pairs = (n) => JSON.stringify(Array.from({ length: n }, (_, i) => `v1-1-${i + 2}`));
const run = (code, settings = {}, changes = {}, edit = undefined) => inEngine(`${PLAY}\n${code}`, {
  edit, query: '', ctx: context({ variant: 'sjabloon-demo-tot-100', settings: { skills: ['vergelijken'], aantal: 10, ...settings }, ...changes }),
});
/** The level of each question: an id of the demo starts with the letter of the skill (vaardigheid) and the level. */
const levels = (asked) => asked.map((id) => Number(id[1]));
const skillModel = (changes = {}) => ({ level: 1, streak: 0, wrongStreak: 0, correct: 0, wrong: 0, mastered: false, seen: [], ...changes });

describe('a series in Chrome', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  describe('the length', () => {
    test('is exactly aantal, also with mistakes', async () => {
      const r = await run(`const asked = await play((item, n) => n % 3 === 1); return { n: asked.length, done, last: progress.at(-1) };`);
      assert.equal(r.n, 10);
      assert.equal(r.done.max, 10);
      assert.deepEqual(r.last, [10, 10]);
    });

    test('a wrong item comes back after 3 other questions, in the place of a new one', async () => {
      const r = await run(`return play((item, n) => n === 1);`);
      assert.equal(r.length, 10);
      assert.equal(r[4], r[0]);
      assert.equal(new Set(r).size, 9);
    });

    test('a mistake at the end does not come back in this series, but at the front of the next session', async () => {
      const r = await run(`const first = await play((item, n) => n >= 9); return { first, repeat: saved.repeat, second: await play() };`);
      assert.equal(r.first.length, 10);
      assert.deepEqual(r.repeat, r.first.slice(8));
      assert.deepEqual(r.second.slice(0, 2), r.first.slice(8));
    });
  });

  // The player (speler) of Schoolwijs has a bar with the finished questions. A second count in the app is one ahead during a question.
  describe('the count of the questions', () => {
    const header = "return { hidden: $('progress').hidden, text: $('progress').textContent, progress };";

    for (const mode of ['learner', 'preview', 'classroom']) {
      test(`in the mode ${mode} is only in the bar of Schoolwijs, from the first question`, async () => {
        const r = await run(`await startSeries(); ${header}`, {}, { mode });
        assert.equal(r.hidden, true);
        assert.deepEqual(r.progress, [[0, 10]]);
      });
    }

    test('for a guest (gast) is in the app, because there is no bar', async () => {
      const r = await run(`await startSeries(); nextStep(); ${header}`, {}, { mode: 'guest' }); // after the example (voorbeeld)
      assert.equal(r.hidden, false);
      assert.match(r.text, /Vraag 1 van 10/);
    });

    test('goes up in the bar when the question is finished, not at the hint (tip) after a first mistake', async () => {
      const r = await run(`await startSeries(); nextStep();
        const item = state.current; await handleAnswer(item, EXERCISE.wrongAnswer(item));
        const atHint = { hint: state.hintFor === item.id, last: progress.at(-1) };
        await handleAnswer(item, EXERCISE.correctAnswer(item)); return { atHint, last: progress.at(-1) };`);
      assert.deepEqual(r, { atHint: { hint: true, last: [0, 10] }, last: [1, 10] });
    });
  });

  describe('the score', () => {
    const end = "{ ...done, text: $('endScore').textContent, title: $('endTitle').textContent }";
    const alone = { mode: 'standalone' }; // Schoolwijs shows the score itself

    test('each question is one point, also a retry: one mistake in 10 gives 9 of 10', async () => {
      const r = await run(`await play((item, n) => n === 1); return ${end};`, {}, alone);
      assert.deepEqual(r, { score: 9, max: 10, text: '9 van de 10 juist', title: 'Goed gedaan!' });
    });

    test('a correct answer after a hint gives no point', async () => {
      const r = await run(`const hints = []; sw.evidence.answer = async (a) => { if (a.hints) hints.push(a.correct); return {}; };
        await play(() => true); return { hints, end: ${end} };`, {}, alone);
      assert.ok(r.hints.length > 0 && r.hints.every(Boolean), 'the learner answered correctly after each hint');
      assert.deepEqual(r.end, { score: 0, max: 10, text: '0 van de 10 juist', title: 'Dit lukte nog niet' });
    });

    test('everything correct is the maximum', async () => {
      const r = await run(`await play(); return ${end};`, {}, alone);
      assert.deepEqual(r, { score: 10, max: 10, text: '10 van de 10 juist', title: 'Alles in één keer juist!' });
    });
  });

  // The result card (resultaatkaart) of Schoolwijs has the score. It covers the app, so the learner reads the end screen first.
  describe('the end screen', () => {
    const end = `{ done, exits, title: $('endTitle').textContent, score: $('endScore').textContent, text: $('endText').textContent, pills: $('endLevels').children.length,
      eyebrow: document.querySelector('#end .sw-eyebrow').checkVisibility(), button: $('swDone')?.checkVisibility() ? $('swDone').textContent : null, focus: document.activeElement.id, described: $('swDone')?.getAttribute('aria-describedby') }`;
    const COUNT_EXITS = "let exits = 0; sw.exit = () => { exits++; }; EXERCISE.endText = () => '<p>Onthoud dit.</p>';";
    const LATER = { title: 'Reeks klaar!', score: '', text: 'Onthoud dit.', pills: 1, eyebrow: false, button: 'Klaar', focus: 'swDone', described: 'endText' };

    for (const mode of ['learner', 'guest', 'preview']) {
      test(`in the mode ${mode} stays until the button Klaar, and leaves the score to the card`, async () => {
        const r = await run(`${COUNT_EXITS} await play(); const end = ${end}; $('swDone').click(); return { end, exits };`, {}, { mode });
        assert.deepEqual(r, { end: { ...LATER, done: { score: 10, max: 10, card: 'later' }, exits: 0 }, exits: 1 });
      });
    }

    test('on the classroom (digibord) does the same, without a score', async () => {
      const r = await run(`${COUNT_EXITS} await play(); return ${end};`, {}, { mode: 'classroom' });
      assert.deepEqual(r, { ...LATER, done: { card: 'later' }, exits: 0 });
    });

    test('has no button in a live session (live sessie), because the class goes on together', async () => {
      const r = await run(`${COUNT_EXITS} sw.live = {}; await play(); return ${end};`);
      assert.equal(r.button, null);
      assert.deepEqual(r.done, { score: 10, max: 10 });
    });

    test('has no button without Schoolwijs, and then it shows the score', async () => {
      const r = await run(`${COUNT_EXITS} await play(); return ${end};`, {}, { mode: 'standalone' });
      assert.deepEqual([r.button, r.title, r.score, r.eyebrow], [null, 'Alles in één keer juist!', '10 van de 10 juist', true]);
      assert.deepEqual(r.done, { score: 10, max: 10 });
    });

    test('without a text or levels (niveaus) has nothing to read, so the card comes by itself', async () => {
      const r = await run(`EXERCISE.endText = undefined; await play(); return ${end};`.replace('exits,', ''), {}, {}, (text) => text.replace(/^const N = .*$/m, 'const N = 1;'));
      assert.deepEqual([r.button, r.score, r.done], [null, '10 van de 10 juist', { score: 10, max: 10 }]);
    });

    test('has one button after a second series', async () => {
      const r = await run(`${COUNT_EXITS} await play(); await play(); return document.querySelectorAll('#end button').length;`);
      assert.equal(r, 1);
    });
  });

  describe('the choice of the questions', () => {
    test('asks each item of a small pool once, before one comes again', async () => {
      const r = await run(`pool('vergelijken', ${pairs(10)}); const all = []; for (let i = 0; i < 20; i++) all.push(await play()); return all;`);
      for (const asked of r) assert.equal(new Set(asked).size, 10, asked.join(' '));
    });

    test('keeps its length when the pool is empty: then the item of the longest time ago comes again, and it can score', async () => {
      const r = await run(`pool('vergelijken', ${pairs(4)}); return { asked: await play(), score: done.score };`);
      assert.equal(new Set(r.asked.slice(0, 4)).size, 4);
      assert.deepEqual(r.asked.slice(4), [...r.asked.slice(0, 4), ...r.asked.slice(0, 2)]);
      assert.equal(r.score, 10);
    });

    test('never shows the same item twice in a row, also with mistakes in a very small pool', async () => {
      const r = await run(`pool('vergelijken', ${pairs(2)}); const all = []; for (let i = 0; i < 5; i++) all.push(await play((item, n) => n % 2 === 0)); return all;`);
      for (const asked of r) { assert.equal(asked.length, 10); asked.forEach((id, i) => assert.notEqual(id, asked[i - 1], asked.join(' '))); }
    });

    test('takes another chosen skill (vaardigheid) when the pool of one skill is empty', async () => {
      const r = await run(`pool('vergelijken', ${pairs(3)}); return play();`, { skills: ['vergelijken', 'ordenen'] });
      assert.equal(r.length, 10);
      assert.equal(new Set(r).size, 10, r.join(' '));
    });

    test('a key says that two items ask the same: 3 and 7 is the same question as 7 and 3', async () => {
      const r = await run(`pool('vergelijken', ['v1-3-7', 'v1-7-3', 'v2-3-7', 'v1-4-9']); return (await play()).slice(0, 2);`);
      assert.ok(r.includes('v1-4-9'), r.join(' '));
    });
  });

  describe('the level (niveau)', () => {
    test('goes up after 3 correct answers in a row', async () => {
      const r = await run(`return play();`);
      assert.deepEqual(levels(r), [1, 1, 1, 2, 2, 2, 3, 3, 3, 3]);
    });

    test('needs 3 correct answers in a row again after a mistake', async () => {
      const r = await run(`return play((item, n) => n === 2);`);
      assert.deepEqual(levels(r).slice(0, 7), [1, 1, 1, 1, 1, 1, 2]);
    });

    test('goes down after 2 mistakes in a row', async () => {
      const r = await run(`saved.model = { vergelijken: ${JSON.stringify(skillModel({ level: 2, seen: [1] }))} }; return play((item, n) => n <= 2);`);
      assert.deepEqual(levels(r).slice(0, 3), [2, 2, 1]);
    });

    test('goes up after 3 correct answers too in progress that an older engine saved during its quick start', async () => {
      const r = await run(`saved.model = { vergelijken: ${JSON.stringify(skillModel({ seen: [1], quick: true }))} }; return play();`);
      assert.deepEqual(levels(r).slice(0, 4), [1, 1, 1, 2]);
    });

    test('of an app without levels does not count: the skills mix after 2 correct answers', async () => {
      const r = await inEngine(`${PLAY}\nreturn play();`, {
        query: '', edit: (t) => t.replace('levels: 3,', 'levels: 1,'),
        ctx: context({ variant: 'sjabloon-demo-tot-100', settings: { skills: ['vergelijken', 'ordenen'], aantal: 10 } }),
      });
      assert.deepEqual(r.slice(0, 3).map((id) => id[0]), ['v', 'v', 'o']);
    });
  });

  describe('the example (voorbeeld)', () => {
    const examples = (steps) => steps.filter((s) => s.startsWith('example'));

    test('comes at a new skill, and not at a higher level', async () => {
      const r = await run(`await play(); return steps;`);
      assert.equal(r[0], 'example vergelijken 1');
      assert.deepEqual(examples(r), ['example vergelijken 1']);
    });

    test('of a higher level comes after a mistake at that level, before the next question', async () => {
      const r = await run(`await play((item, n) => n === 4); return steps;`);
      assert.deepEqual(examples(r), ['example vergelijken 1', 'example vergelijken 2']);
      assert.equal(r[5], 'example vergelijken 2');
    });

    test('of a higher level does not come after a mistake at an easier question from the previous session', async () => {
      const r = await run(`saved.model = { vergelijken: ${JSON.stringify(skillModel({ level: 3, seen: [1, 2], missed: [2] }))} }; saved.repeat = ['v2-3-7'];
        await play((item, n) => n === 1); return steps;`);
      assert.equal(r[0], 'v2-3-7');
      assert.deepEqual(examples(r), []);
    });

    test('comes before a question from the previous session that went wrong at that level', async () => {
      const r = await run(`saved.model = { vergelijken: ${JSON.stringify(skillModel({ level: 2, seen: [1], missed: [2] }))} }; saved.repeat = ['v2-3-7'];
        await play(); return steps;`);
      assert.deepEqual(r.slice(0, 2), ['example vergelijken 2', 'v2-3-7']);
      assert.equal(examples(r).length, 1);
    });

    test('comes at the first level (startNiveau) that the teacher (leerkracht) chose', async () => {
      const r = await run(`await play(); return steps;`, { startNiveau: 2 });
      assert.equal(r[0], 'example vergelijken 2');
      assert.match(r[1], /^v2-/);
    });

    test('does not come again in the next series', async () => {
      const r = await run(`await play(); await play(); return steps;`);
      assert.deepEqual(examples(r), []);
    });

    test('comes with a question of the same skill after it', async () => {
      const both = skillModel({ level: 2, seen: [1], missed: [2] });
      const r = await run(`const all = [];
        for (let i = 0; i < 10; i++) { saved.model = ${JSON.stringify({ vergelijken: both, ordenen: both })}; await play(); all.push(steps); }
        return all;`, { skills: ['vergelijken', 'ordenen'] });
      for (const steps of r) {
        assert.equal(examples(steps).length, 2, steps.join(' | '));
        steps.forEach((step, i) => { if (step.startsWith('example')) assert.equal(steps[i + 1][0], step.split(' ')[1][0], steps.join(' | ')); });
      }
    });

    test('is saved as seen before the learner (leerling) answers', async () => {
      const r = await run(`await startSeries(); return { phase: state.phase, seen: saved.model?.vergelijken.seen };`);
      assert.deepEqual(r, { phase: 'voorbeeld', seen: [1] });
    });
  });

  describe('a teacher (leerkracht) who tries the app in preview', () => {
    test('goes on in the next series: no example again, and the level stays', async () => {
      const r = await run(`await play(); const asked = await play(); return { asked, steps };`, {}, { mode: 'preview' });
      assert.deepEqual(r.steps, r.asked);
      assert.equal(levels(r.asked)[0], 3);
    });
  });

  describe('the saved progress', () => {
    test('of a skill without a level does not count: the skill starts again at the first level', async () => {
      const r = await run(`saved.model = { vergelijken: { niveau: 2, reeks: 1, gezien: [1, 2] } }; const asked = await play(); return { n: asked.length, first: asked[0], done, level: saved.model.vergelijken.level };`);
      assert.equal(r.n, 10);
      assert.match(r.first, /^v1-/);
      assert.equal(r.done.score, 10);
      assert.ok(Number.isInteger(r.level), `the level in the storage is ${r.level}`);
    });

    test('of the classroom (digibord) stays empty', async () => {
      const r = await run(`await startSeries(); nextStep(); await handleAnswer(state.current, EXERCISE.correctAnswer(state.current)); return { answers: state.answers, saved };`, {}, { mode: 'classroom' });
      assert.deepEqual(r, { answers: 1, saved: {} });
    });

    test('of another skill stays', async () => {
      const r = await run(`saved.model = { vergelijken: { level: 2, streak: 0, wrongStreak: 0, correct: 4, wrong: 1, mastered: false, seen: [1, 2], quick: false }, ordenen: { niveau: 2 } };
        return (await play())[0];`);
      assert.match(r, /^v2-/);
    });
  });
});
