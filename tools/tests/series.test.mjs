// Tests of the series in the engine of app/index.html, in headless Chrome: how many questions come, which ones, and the score.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

// play(wrong) plays a whole series as a learner (leerling). wrong(item, n) says if question n gets a wrong answer first; the answer
// after a hint (tip) is always correct. `asked` has the ids in the order of the questions, `done` what sw.complete got.
// settled() waits until the engine handled the answer of sw.complete.
// pool(skill, ids) lets makeItem draw from these ids only. `steps` has the examples (voorbeelden) and the questions of the last
// series, in their order: 'example vergelijken 1', 'v1-3-7'.
const PLAY = `
  const saved = {}, progress = []; let done = null;
  sw.storage.get = async (k) => saved[k] ?? null; sw.storage.set = async (k, v) => { saved[k] = structuredClone(v); };
  sw.complete = async (c) => { done = c; return {}; };
  const settled = () => new Promise((ok) => setTimeout(ok, 50));
  sw.progress = (d, t) => { progress.push([d, t]); };
  const pools = {}, pool = (skill, ids) => { pools[skill] = ids; };
  const make = EXERCISE.makeItem;
  EXERCISE.makeItem = function (skill, level, rnd, inst) { const ids = pools[skill]; return ids ? this.itemFromId(ids[Math.floor(rnd() * ids.length)]) : make.call(this, skill, level, rnd, inst); };
  let steps = [];
  EXERCISE.example = (skill, level) => ({ html: \`<p id="test-example">example \${skill} \${level}</p>\` });
  const play = async (wrong) => { progress.length = 0; await startSeries(); return playOn(wrong); };
  // plays on from the question or the example that shows now
  const playOn = async (wrong = () => false) => {
    const asked = []; steps = []; done = null;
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

  describe('the questions that went wrong in the previous session', () => {
    test('come only when the learner (leerling) chose their skill (vaardigheid), and stay for later', async () => {
      const r = await run(`saved.repeat = ['o1-5-3-8', 'v1-3-7']; const asked = await play(); return { asked, repeat: saved.repeat };`);
      assert.equal(r.asked[0], 'v1-3-7');
      assert.ok(r.asked.every((id) => id.startsWith('v')));
      assert.deepEqual(r.repeat, ['o1-5-3-8']);
    });
  });

  describe('the chosen skills (vaardigheden)', () => {
    test('keep the order of the learning path, also when the learner taps them in another order', async () => {
      assert.deepEqual(await run('return chosenSkills();', { skills: ['koppelen', 'vergelijken'] }), ['vergelijken', 'koppelen']);
    });
  });

  describe('a question that comes again', () => {
    const note = "[...document.querySelectorAll('.header .sw-pill:not([hidden])')].map((x) => x.title).filter((x) => /nog eens/.test(x))";

    test('says so in the header, and only then', async () => {
      const r = await run(`await startSeries(); const seen = [];
        for (let i = 0; i < 60 && !$('practice').hidden; i++) {
          if (!state.awaiting) { nextStep(); continue; }
          const item = state.current; seen.push([item.id, ${note}.length]);
          await handleAnswer(item, seen.length <= 2 ? EXERCISE.wrongAnswer(item) : EXERCISE.correctAnswer(item)); await settled();
        } return seen;`);
      const again = r.filter(([, n]) => n);
      assert.equal(again.length, 1);
      assert.equal(again[0][0], r[0][0]);
      assert.equal(r[1][0], r[0][0], 'the second chance shows no note');
    });

    test('says so too when it comes from the previous session', async () => {
      const r = await run(`saved.repeat = ['v1-3-7']; await startSeries(); if (state.phase === 'voorbeeld') nextStep(); return ${note};`);
      assert.deepEqual(r, ['Deze vraag krijg je nog eens']);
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
    const end = "{ score: done.score, max: done.max, text: $('endScore').textContent, title: $('endTitle').textContent }";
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

  // The result card (resultaatkaart) of Schoolwijs is the only end screen. The app gives what comes on it.
  describe('the end of a series', () => {
    const FREE = { assignment: null };
    const TEXT = "EXERCISE.endText = () => '<p>Onthoud dit.</p>';";
    const screen = `{ start: !$('start').hidden, end: $('end').hidden ? null : { title: $('endTitle').textContent, score: $('endScore').textContent, text: $('endText').textContent,
      pills: $('endLevels').children.length, button: $('swDone')?.textContent ?? null }, focus: document.activeElement.id }`;
    const skill = { label: 'Vergelijken', level: 3, levels: 3, mastered: true };
    const card = { text: ['Onthoud dit.'], skills: [skill], color: '#4836b0' };
    const WAITING = { title: 'Reeks klaar!', score: '', text: '', pills: 0, button: null };

    for (const mode of ['learner', 'guest', 'preview']) {
      test(`in the mode ${mode} gives the card the score, the text and the levels`, async () => {
        const r = await run(`${TEXT} await play(); await settled(); return { done, screen: ${screen} };`, {}, { mode, ...FREE });
        assert.deepEqual(r, { done: { score: 10, max: 10, ...card }, screen: { start: false, end: WAITING, focus: '' } });
      });
    }

    test('on the digibord, a question of which the teacher showed the answer does not count in the score', async () => {
      const r = await run(`const assess = EXERCISE.assess; let n = 0; EXERCISE.assess = (...x) => ({ ...assess.apply(EXERCISE, x), shown: n++ % 2 === 0 });
        await play(); return { score: done.score, max: done.max };`, {}, { mode: 'classroom', assignment: null });
      assert.deepEqual(r, { score: 5, max: 5 });
    });

    test('an answer that the teacher (leerkracht) shows is no answer of the class (klas)', async () => {
      const r = await run(`const sent = []; sw.evidence.answer = async (a) => { sent.push(a); return {}; }; sw.evidence.milestone = async (id) => { sent.push(id); return {}; };
        const assess = EXERCISE.assess; EXERCISE.assess = (...x) => ({ ...assess.apply(EXERCISE, x), shown: true }); EXERCISE.endText = (s) => s.answered + ' ' + s.wrongIds.length;
        await play(); await settled(); return { sent, done: { ...done, color: undefined }, mastered: Object.values(model).some((m) => m.correct) };`, {}, { mode: 'classroom', ...FREE });
      assert.deepEqual(r.sent, []);
      assert.equal(r.mastered, false);
      assert.equal('score' in r.done, false, 'the card (resultaatkaart) shows no numbers');
      assert.deepEqual(r.done.text, ['0 0'], 'no answer, and no mistake');
    });

    test('on the classroom (digibord) does the same', async () => {
      const r = await run(`${TEXT} await play(); await settled(); return { done, screen: ${screen} };`, {}, { mode: 'classroom', ...FREE });
      assert.deepEqual(r, { done: { score: 10, max: 10, ...card }, screen: { start: false, end: WAITING, focus: '' } });
    });

    test('in a task (taak) has no new series under the card, because a learner makes a task once', async () => {
      const r = await run(`${TEXT} await play(); await settled(); return ${screen};`);
      assert.deepEqual([r.start, r.end], [false, WAITING]);
    });

    test('shows no score or text of its own while Schoolwijs saves the series', async () => {
      const r = await run(`${TEXT} sw.complete = (c) => { done = c; return new Promise(() => {}); }; await play(); return ${screen};`, {}, FREE);
      assert.deepEqual([r.start, r.end], [false, WAITING]);
    });

    test('shows the score, the text and a button when Schoolwijs could not save the series, because then no card comes', async () => {
      const r = await run(`${TEXT} let exits = 0; sw.exit = () => { exits++; }; sw.complete = async (c) => { done = c; throw new Error('geen verbinding'); };
        await play(); await settled(); const seen = ${screen}; $('swDone').click(); return { seen, exits };`, {}, FREE);
      assert.deepEqual(r, { seen: { start: false, end: { title: 'Alles in één keer juist!', score: '10 van de 10 juist', text: 'Onthoud dit.', pills: 1, button: 'Klaar' }, focus: 'swDone' }, exits: 1 });
    });

    for (const [name, code, changes] of [['in a live session (live sessie)', 'sw.live = {};', {}], ['without Schoolwijs', '', { mode: 'standalone', ...FREE }]]) {
      test(`${name} has no card, so the app shows everything itself, without a button`, async () => {
        const r = await run(`${TEXT} ${code} await play(); await settled(); return { max: done.max, screen: ${screen} };`, {}, changes);
        assert.deepEqual([r.max, r.screen.start, r.screen.end], [10, false, { title: 'Alles in één keer juist!', score: '10 van de 10 juist', text: 'Onthoud dit.', pills: 1, button: null }]);
      });
    }

    test('comes once, also after two taps on Afronden', async () => {
      const r = await run(`let calls = 0; sw.complete = async (c) => { calls++; done = c; }; await play(); finish(); await settled(); return calls;`, {}, FREE);
      assert.equal(r, 1);
    });

    // The learner closes the card with "Verder spelen": Schoolwijs sends the event continue.
    describe('"Verder spelen"', () => {
      const goOn = "testListeners.continue?.(); await settled();";
      const now = "{ practice: !$('practice').hidden, start: !$('start').hidden, shown: state.shown, last: progress.at(-1) }";

      test('starts the next series at once, with the choice and the levels of the first one', async () => {
        const r = await run(`showStart(); $('start').querySelector('[data-setting="skills"][aria-pressed="false"]').click(); const chosen = settings().skills;
          await play(); await settled(); const before = progress.length; ${goOn} return { before, now: ${now}, chosen, kept: settings().skills, level: skillModel('vergelijken').level };`, {}, FREE);
        assert.deepEqual(r.now, { practice: true, start: false, shown: 1, last: [0, 10] });
        assert.equal(r.chosen.length, 2);
        assert.deepEqual(r.kept, r.chosen);
        assert.ok(r.level > 1, 'the level stays');
      });

      test('gives a card again after the next series', async () => {
        const r = await run(`let calls = 0; const complete = sw.complete; sw.complete = async (c) => { calls++; return complete(c); };
          await play(); await settled(); ${goOn} await playOn(); await settled(); return calls;`, {}, FREE);
        assert.equal(r, 2);
      });

      // A tab from before a deploy, or a device with an old player (speler), gives no event.
      test('is also a button on the end screen, under the card, for a player that sends no event', async () => {
        const r = await run(`await play(); await settled(); const button = $('swAgain'), text = button?.textContent; button?.click(); await settled(); return { text, now: ${now} };`, {}, FREE);
        assert.deepEqual(r, { text: 'Nog een reeks', now: { practice: true, start: false, shown: 1, last: [0, 10] } });
      });

      test('has no such button in a task (taak)', async () => {
        assert.equal(await run(`await play(); await settled(); return $('swAgain');`), null);
      });

      test('keeps the next series when Schoolwijs answers late that the first one failed', async () => {
        const r = await run(`let fail; sw.complete = () => new Promise((ok, no) => { fail = no; });
          await startSeries(); const end = finish(); await settled(); ${goOn} fail(new Error('offline')); await end; await settled(); return ${now};`, {}, FREE);
        assert.deepEqual(r, { practice: true, start: false, shown: 1, last: [0, 10] });
      });

      test('changes nothing during a series, for example after Stoppen', async () => {
        const r = await run(`await startSeries(); nextStep(); const item = state.current; ${goOn} return { same: state.current === item, now: ${now} };`, {}, FREE);
        assert.deepEqual(r, { same: true, now: { practice: true, start: false, shown: 1, last: [0, 10] } });
      });

      test('changes nothing in a task (taak), because a learner makes a task once', async () => {
        const r = await run(`await play(); await settled(); ${goOn} return ${now}.practice;`);
        assert.equal(r, false);
      });
    });

    test('of an app without levels (niveaus) or a text gives only the score and the color', async () => {
      const r = await run(`EXERCISE.endText = undefined; await play(); return done;`, {}, {}, (text) => text.replace(/^const N = .*$/m, 'const N = 1;'));
      assert.deepEqual(r, { score: 10, max: 10, text: [], skills: [], color: '#4836b0' });
    });
  });

  // The card shows plain text.
  describe('the text for the card', () => {
    const cases = [
      ['a paragraph', '<p>Let op de <b>tijd</b> &amp; de vorm.</p>', ['Let op de tijd & de vorm.']],
      ['a list', '<p>Hier let je nog op:</p><ul class="tips"><li>de tijd (2×)</li>\n<li>tu of <strong>vous</strong></li></ul><p>Succes!</p>', ['Hier let je nog op:', ['de tijd (2×)', 'tu of vous'], 'Succes!']],
      ['italics and another language, as an example between quotation marks', '<p>Bij <i>ik</i>: alleen de stam. <span lang="en">Well <em>done!</em></span></p>', ['Bij ‘ik’: alleen de stam. ‘Well done!’']],
      ['paragraphs in a block', '<div><p>Eerst</p><p>dan</p></div>', ['Eerst', 'dan']],
      ['loose text', 'Goed <b>zo</b>', ['Goed zo']],
      ['nothing', '', []],
    ];
    test('keeps paragraphs and lists, without markup', async () => {
      const r = await run(`return ${JSON.stringify(cases.map(([, html]) => html))}.map(swCardText);`);
      cases.forEach(([name, , text], i) => assert.deepEqual(r[i], text, name));
    });
  });

  describe('the color for the card', () => {
    const color = async (accent) => run(`document.documentElement.style.setProperty('--app-accent', ${JSON.stringify(accent)}); return swCardColor() ?? null;`);
    test('is the accent of the app as #rrggbb', async () => {
      assert.deepEqual(await Promise.all(['var(--sw-green)', 'rgb(138, 47, 27)', 'teal'].map(color)), ['#366b52', '#8a2f1b', '#008080']);
    });
    test('stays away when it has no such form, because a wrong color must not stop the end of a series', async () => {
      assert.equal(await color('rgb(0 0 0 / 50%)'), null);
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

    test('gives its item, and then this series does not ask that item', async () => {
      const r = await run(`pool('vergelijken', ['v1-3-7', 'v1-2-9', 'v1-4-6']); EXERCISE.example = () => ({ item: 'v1-7-3', html: '<p id="test-example">x</p>' });
        return play();`, { aantal: 2 });
      assert.deepEqual([...r].sort(), ['v1-2-9', 'v1-4-6']);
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
