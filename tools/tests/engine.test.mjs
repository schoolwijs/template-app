// Tests of the engine and the components in app/index.html, in headless Chrome with a fake Schoolwijs (sw).
// node --test 'tools/tests/*.test.mjs'. They are skipped if Chrome is missing.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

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

  describe('the level (niveau) during a series', () => {
    test('is not in the header: only the skill (vaardigheid)', async () => {
      const r = await inEngine(`return { text: $('levelPill').textContent, title: $('levelPill').title, hidden: $('levelPill').hidden };`, { query: 'scherm=vraag&vaardigheid=vergelijken&niveau=2' });
      assert.deepEqual(r, { text: 'Vergelijken', title: 'Vergelijken', hidden: false });
    });

    test('goes up and down without a message', async () => {
      const r = await inEngine(`const item = state.current, m = skillModel(item.skill); m.level = 1;
        const up = [1, 2, 3].flatMap(() => updateModel(item, true, true)), high = m.level;
        const down = [1, 2].flatMap(() => updateModel(item, false, true));
        return { up, high, down, low: m.level };`);
      assert.deepEqual(r, { up: [], high: 2, down: [], low: 1 });
    });

    test('gives a message when the learner (leerling) masters the skill', async () => {
      const r = await inEngine(`const item = state.current; skillModel(item.skill).level = 3; return [1, 2, 3].map(() => updateModel(item, true, true));`);
      assert.deepEqual(r, [[], [], ['Je beheerst Vergelijken!']]);
    });

    test('an app can ask for more questions before the learner masters the skill, and a mistake takes a question away', async () => {
      const r = await inEngine(`EXERCISE.masteredItems = 3; const skill = state.current.skill, give = (id, correct = true) => updateModel({ id, skill }, correct, true);
        skillModel(skill).level = 3;
        return [give('a'), give('a'), give('a'), give('b'), give('b', false), give('c'), give('b'), skillModel(skill).mastered];`);
      assert.deepEqual(r, [[], [], [], [], [], [], ['Je beheerst Vergelijken!'], true]);
    });

    test('an app can write the message of mastery (beheersing) itself', async () => {
      const r = await inEngine(`EXERCISE.masteredText = (skill) => 'Je kan ' + skill + '!'; const item = state.current; skillModel(item.skill).level = 3; return [1, 2, 3].map(() => updateModel(item, true, true))[2];`);
      assert.deepEqual(r, ['Je kan vergelijken!']);
    });

    test('a correct answer with help does not count for the level and for mastery (beheersing)', async () => {
      const r = await inEngine(`const item = state.current, m = skillModel(item.skill); m.level = 3; m.streak = 2;
        const messages = updateModel(item, true, true, true);
        return { messages, mastered: m.mastered, streak: m.streak, correct: m.correct };`);
      assert.deepEqual(r, { messages: [], mastered: false, streak: 2, correct: 1 });
    });
  });

  test('the automatic series of the checker also reaches a higher level (niveau)', async () => {
    const r = await inEngine(`while (!html.dataset.swAutoplay) await new Promise((ok) => setTimeout(ok, 10));
      return Math.max(...Object.values(JSON.parse(html.dataset.swAutoplay).model));`, { query: 'scherm=automatisch' });
    assert.ok(r >= 2, `the highest level was ${r}`);
  });

  test('the demo never shows the same example (voorbeeld) at two levels (niveaus)', async () => {
    const r = await inEngine(`return EXERCISE.skills.map((skill) => [1, 2, 3].map((level) => EXERCISE.example(skill, level)?.html).filter(Boolean));`);
    for (const texts of r) assert.equal(new Set(texts).size, texts.length, texts[0]);
    assert.ok(r.some((texts) => texts.length > 1), 'one skill (vaardigheid) shows an example at a higher level');
  });

  describe('the end screen', () => {
    test('shows the level (niveau) of each skill (vaardigheid) as dots, and says it to a screen reader', async () => {
      const r = await inEngine(`Object.assign(skillModel('vergelijken'), { level: 2 }); Object.assign(skillModel('ordenen'), { level: 3, mastered: true });
        await finish();
        return [...$('endLevels').children].slice(0, 2).map((pill) => ({
          text: pill.querySelector('[aria-hidden]').textContent, read: pill.querySelector('.sr-only').textContent,
          dots: [...pill.querySelectorAll('.sw-dot')].map((dot) => dot.classList.contains('sw-dot--full')),
          sizes: new Set([...pill.querySelectorAll('.sw-dot')].map((dot) => { const { width, height } = dot.getBoundingClientRect(); return width + 'x' + height; })).size,
        }));`, { ctx: context({ mode: 'standalone', assignment: null }) });
      assert.deepEqual(r, [
        { text: 'Vergelijken', read: 'Vergelijken, niveau 2 van 3', dots: [true, true, false], sizes: 1 },
        { text: 'Ordenen ★', read: 'Ordenen, niveau 3 van 3, beheerst', dots: [true, true, true], sizes: 1 },
      ]);
    });
  });

  describe('the reserved space', () => {
    test('stays the same at the second chance, also when the first mistake takes the message of mastery (beheersing) away', async () => {
      const r = await inEngine(`EXERCISE.afterCorrect = true;
        const item = state.current;
        Object.assign(skillModel(item.skill), { level: 3, streak: 2 }); showQuestion(item);
        const reserve = () => [...$('panel').querySelectorAll('.feedback-slot .feedback-reserve')].map((box) => box.textContent);
        const first = reserve();
        updateModel(item, false, true);
        showQuestion(item, 'Kijk naar de eenheden.');
        return { first, second: reserve() };`);
      assert.ok(r.first.some((text) => text.includes('Je beheerst')), 'the reserve of the question has the message of mastery');
      assert.deepEqual(r.second, r.first);
    });

    /** Shows the question, its second chance (tip) and its feedback, and measures each state. */
    const states = (before = '', atTip = '') => `${before}
        const wait = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        const box = (el) => { const r = el?.getBoundingClientRect(); return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), height: Math.round(r.height) } : null; };
        const display = (el) => (el ? getComputedStyle(el).display : null);
        const item = state.current, wrong = EXERCISE.wrongAnswer(item), assessment = EXERCISE.assess(item, wrong);
        if (${JSON.stringify(before)}) showQuestion(item);
        const measure = () => { const panel = $('panel'); return { stage: box($('stage')), panel: box(panel), font: html.style.fontSize, reserve: $('practice').dataset.reserve ?? 'on', overflow: panel.scrollHeight - panel.clientHeight,
          slot: box(panel.querySelector('.feedback-slot')), slotDisplay: display(panel.querySelector('.feedback-slot')),
          hint: box(panel.querySelector(':scope > .hint-box')), hintVisibility: panel.querySelector(':scope > .hint-box') && getComputedStyle(panel.querySelector(':scope > .hint-box')).visibility, hintDisplay: display(panel.querySelector(':scope > .hint-box')), hintReserve: !!panel.querySelector(':scope > .hint-box.is-reserve'),
          shared: box(panel.querySelector('.feedback-slot > .hint-box.is-reserve')), sharedDisplay: display(panel.querySelector('.feedback-slot > .hint-box.is-reserve')),
          feedbackReserve: box(panel.querySelector('.feedback-slot > .feedback-reserve')), reserves: [...panel.querySelectorAll('.feedback-slot > .feedback-reserve')].map(box), check: box(panel.querySelector('.check-row')), question: box(panel.querySelector('.question')) }; };
        await wait(); const question = measure();
        showQuestion(item, assessment.hint ?? 'Kijk naar de eenheden.', wrong); ${atTip}
        await wait(); const tip = measure();
        showFeedback(assessment, false, [], false); await wait(); const feedback = measure();`;

    test('shares one space for the hint and the feedback from 800 px in podium: the maximum, not the sum', async () => {
      const r = await inEngine(`${states()} return { question, tip, feedback };`);
      const { question, tip, feedback } = r;
      assert.equal(question.hintDisplay, 'none', 'the copy of the hint under the question is not shown');
      assert.equal(question.sharedDisplay, 'block', 'the copy of the hint is in the slot');
      assert.ok(question.shared.height > 0 && question.feedbackReserve.height > question.shared.height, 'the demo feedback is higher than its hint');
      const heaviest = Math.max(...question.reserves.map((b) => b.height));
      assert.ok(Math.abs(question.slot.height - Math.max(heaviest, question.shared.height)) <= 2, 'the slot is as high as the heaviest of them');
      assert.ok(question.slot.height < question.shared.height + heaviest, 'not the sum');
      assert.equal(tip.hintDisplay, 'block', 'the real hint shows under the question at the second chance');
      assert.ok(tip.hint.top >= tip.question.bottom, 'the hint is under the question');
      assert.equal(tip.slotDisplay, 'none', 'the slot makes room for the hint');
      assert.equal(feedback.hintDisplay, 'none', 'the hint is gone when the feedback shows');
      for (const state of [question, tip, feedback]) assert.ok(state.overflow <= 0, 'the panel holds its content');
    });

    test('keeps the stage and the letters in place when the hint and the feedback show, from 800 px in podium', async () => {
      const r = await inEngine(`${states()} return { question, tip, feedback };`);
      assert.deepEqual(r.tip.stage, r.question.stage);
      assert.deepEqual(r.feedback.stage, r.question.stage);
      assert.equal(r.tip.font, r.question.font);
      assert.equal(r.feedback.font, r.question.font);
      assert.equal(r.question.reserve, 'on');
    });

    test('has room for the hint and Check together at the second chance in podium, also when the hint is higher than the feedback', async () => {
      const longHint = 'Tel de cijfers van elk getal, één voor één, en zet er een streepje onder. '.repeat(5);
      const r = await inEngine(`${states(`const assess = EXERCISE.assess; EXERCISE.assess = function (i, x) { return { ...assess.call(this, i, x), hint: ${JSON.stringify(longHint)} }; };`)} return { question, tip, feedback };`, { query: 'scherm=vraag&vaardigheid=ordenen&indeling=podium' });
      assert.ok(r.question.shared.height > r.question.feedbackReserve.height, 'the hint is higher than the feedback');
      assert.equal(r.question.reserve, 'on');
      assert.equal(r.tip.reserve, 'on');
      assert.ok(r.tip.panel.height <= r.question.panel.height + 1, `the card at the second chance (${r.tip.panel.height}) is not higher than in the question (${r.question.panel.height})`);
      assert.ok(r.feedback.panel.height <= r.question.panel.height + 1);
      for (const state of [r.question, r.tip, r.feedback]) assert.ok(state.overflow <= 0, 'the panel holds its content');
      assert.deepEqual(r.tip.stage, r.question.stage);
    });

    describe('in gestapeld, from 800 px', () => {
      const gestapeld = { query: 'scherm=vraag&vaardigheid=ordenen' };

      test('shows the hint in the explanation column at the bottom, where the feedback comes later', async () => {
        const r = await inEngine(`${states()} return { question, tip, feedback, layout: $('practice').dataset.layout };`, gestapeld);
        assert.equal(r.layout, 'gestapeld');
        const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} is not ${b}`);
        assert.ok(r.question.hint.top >= r.question.stage.bottom, 'the copy of the hint is under the stage, not in a row at the top');
        near(r.question.hint.left, r.question.slot.left, 'the copy of the hint is in the column of the feedback');
        near(r.question.hint.top, r.question.slot.top, 'the copy of the hint is in the row of the feedback');
        assert.ok(r.tip.hint.top >= r.tip.stage.bottom, 'the real hint is under the stage');
        near(r.tip.hint.left, r.question.slot.left, 'the real hint is in the column of the feedback');
        near(r.tip.hint.top, r.question.slot.top, 'the real hint is in the row of the feedback');
        assert.equal(r.feedback.hintVisibility, 'hidden', 'the hint is not visible when the feedback shows');
        for (const state of [r.question, r.tip, r.feedback]) assert.ok(state.overflow <= 0, 'the page holds its content');
      });

      test('keeps the stage and the letters in place when the hint and the feedback show', async () => {
        const r = await inEngine(`${states()} return { question, tip, feedback };`, gestapeld);
        assert.deepEqual(r.tip.stage, r.question.stage);
        assert.deepEqual(r.feedback.stage, r.question.stage);
        assert.equal(r.tip.font, r.question.font);
        assert.equal(r.feedback.font, r.question.font);
        assert.equal(r.question.reserve, 'on');
      });

      // lines: the length of the explanation of each question. Gives the top and the height of the stage per question, first as it is
      // after a fresh start and then in one series.
      const series = (lines, extra = '') => `const make = EXERCISE.assess, item = EXERCISE.itemFromId('o1-3-7'), out = { alone: [], series: [] };
        const show = (n) => { EXERCISE.assess = function (i, x) { return { ...make.call(this, i, x), explanation: '<p>' + 'regel<br>'.repeat(n) + '</p>' }; };
          EXERCISE.hint = () => null; showQuestion(state.current); ${extra} const g = $('stage').getBoundingClientRect(); return [g.top, g.height].map(Math.round); };
        for (const n of ${JSON.stringify(lines)}) { swStageEdges.clear(); out.alone.push(show(n)); }
        swStageEdges.clear(); for (const n of ${JSON.stringify(lines)}) out.series.push(show(n));
        return out;`;

      test('keeps the stage as small as the question with the longest explanation needed it, also for the next questions', async () => {
        const r = await inEngine(series([5, 6, 5, 4]), { ...gestapeld, size: [1366, 800] });
        assert.ok(new Set(r.alone.map(([, height]) => height)).size === 3, 'the test needs explanations of different heights');
        assert.deepEqual(r.series, [r.alone[0], r.alone[1], r.alone[1], r.alone[1]]);
      });

      test('gives the stage its own height again when the difference is large', async () => {
        const r = await inEngine(series([5, 12, 5]), { ...gestapeld, size: [1366, 800] });
        assert.deepEqual(r.series, r.alone);
      });

      test('keeps the height of the question when its stage does not fit in a smaller place', async () => {
        // On the stage of the question with 5 lines: a button that is as high as the stage of that question alone.
        const fill = `if (n === 5) { $('stage').innerHTML = '<button style="flex: none; height: ' + (out.series.length ? out.alone[1][1] : $('stage').offsetHeight) + 'px">'; $('stage').style.padding = '0'; $('stage').style.border = '0'; measureOverflow(); }`;
        const r = await inEngine(series([6, 5], fill).replace('return out;', "return { ...out, reserve: $('practice').dataset.reserve ?? 'on' };"), { ...gestapeld, size: [1366, 800] });
        assert.equal(r.reserve, 'on');
        assert.deepEqual(r.series[1], r.alone[1]);
      });

      test('gives the stage its own place back when the real feedback is longer than expected', async () => {
        // The second question has a stage that is as full as the one of the first question, and then an explanation that is as long.
        const fill = `if (n === 4) { $('stage').innerHTML = '<button style="flex: none; height: ' + out.alone[0][1] + 'px">'; $('stage').style.padding = '0'; $('stage').style.border = '0'; measureOverflow(); }`;
        const r = await inEngine(series([6, 4], fill).replace('return out;', `const kept = $('stage').style.marginBottom;
          showFeedback({ ...make.call(EXERCISE, state.current, EXERCISE.wrongAnswer(state.current)), explanation: '<p>' + 'regel<br>'.repeat(6) + '</p>' }, false, [], false); measureOverflow(false);
          return { kept, reserve: $('practice').dataset.reserve ?? 'on', tooBig: swTooBig(), height: Math.round($('stage').getBoundingClientRect().height), first: out.series[0][1] };`), { ...gestapeld, size: [1366, 800] });
        assert.ok(parseFloat(r.kept) > 0, 'the test needs a stage that kept the place of the first question');
        assert.deepEqual([r.reserve, r.tooBig], ['on', false]);
        assert.ok(r.height >= r.first, `${r.height} < ${r.first}`);
      });

      test('gives the stage the height of the hint row that is gone', async () => {
        const r = await inEngine(`${states()} return { subBottom: (document.querySelector('.question-sub') ?? document.querySelector('.question')).getBoundingClientRect().bottom, stageTop: $('stage').getBoundingClientRect().top };`, gestapeld);
        assert.ok(r.stageTop - r.subBottom < 16, `the stage starts under the question (${r.stageTop - r.subBottom} px), without a row for the hint`);
      });

      test('does not cover Check with the hint when the panel is narrow', async () => {
        const r = await inEngine(`${states('', "$('practice').dataset.panel = 'narrow';")} return { question, tip };`, gestapeld);
        assert.ok(r.tip.check && r.tip.hint, 'Check and the hint are both there');
        const apart = r.tip.hint.left >= r.tip.check.right || r.tip.hint.right <= r.tip.check.left || r.tip.hint.top >= r.tip.check.bottom || r.tip.hint.bottom <= r.tip.check.top;
        assert.ok(apart, `the hint ${JSON.stringify(r.tip.hint)} is next to Check ${JSON.stringify(r.tip.check)}`);
      });

      test('chooses larger letters only if the bottom row stays under half of the area, so there is no big empty wall', async () => {
        const preferences = { sound: false, reducedMotion: true, reading: 'large', readAloud: false };
        const r = await inEngine(`await new Promise((ok) => setTimeout(ok, 500)); const area = $('practice').getBoundingClientRect();
          return { share: (area.bottom - $('stage').getBoundingClientRect().bottom) / area.height, font: html.style.fontSize };`,
        { ctx: context({ preferences }), query: 'scherm=vraag&vaardigheid=ordenen&niveau=3&lees=large', size: [1024, 610] });
        assert.ok(r.share < 0.5, `the bottom row is ${Math.round(100 * r.share)} % of the area at letter size ${r.font}`);
      });

      test('keeps the hint row under 800 px', async () => {
        const r = await inEngine(`${states()} return { question, tip };`, { ...gestapeld, size: [768, 870] });
        assert.ok(r.question.hint.top < r.question.stage.top, 'the copy of the hint is in the row at the top');
        assert.ok(r.tip.hint.top < r.tip.stage.top, 'the real hint is in the row at the top');
      });
    });

    test('does not change the space below 800 px: the hint copy stays under the question', async () => {
      const r = await inEngine(`${states()} return { question, tip };`, { size: [768, 870] });
      assert.equal(r.question.hintDisplay, 'block');
      assert.equal(r.question.sharedDisplay, 'none');
      assert.equal(r.tip.slotDisplay, 'grid');
    });
  });

  describe('the fit of the letters', () => {
    test('counts the row of the check button, also while the button is hidden', async () => {
      // An own box on the stage that clips, with a check row that sticks out at the bottom. The status text itself is inside the
      // box, the row (which keeps the height of the button) is not. So the button would stick out as soon as the learner can check.
      const r = await inEngine(`
        const stage = $('stage'); stage.replaceChildren();
        const box = document.createElement('div'); stage.append(box);
        const { button, status } = ui.checkButton(box);
        status('Nog 2 te verbinden');
        const row = box.querySelector('.check-row'), text = row.querySelector('.status');
        const fits = (height) => { box.style.cssText = 'height:' + height + 'px;overflow:hidden;flex:none'; return !swTooBig(); };
        button.disabled = false;
        const open = fits(row.offsetHeight + 4);
        button.disabled = true;
        const clipped = row.offsetHeight - 6;
        return { open, closed: fits(row.offsetHeight + 4), hidden: getComputedStyle(button).display, textInside: text.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + clipped, rowClipped: fits(clipped) };`);
      assert.equal(r.open, true, 'a box with room for the row fits');
      assert.equal(r.closed, true, 'a box with room for the row fits, also with the button hidden');
      assert.equal(r.hidden, 'none', 'the engine hides a disabled check button');
      assert.ok(r.textInside, 'the status text is inside the clipped box');
      assert.equal(r.rowClipped, false, 'a box that clips the row of the check button does not fit, also while the button is hidden');
    });

    test('sees a card over the row of the check button, also while the button is hidden', async () => {
      // A card that lies over the check row: as soon as the learner can check, the button is under the card.
      const r = await inEngine(`
        const stage = $('stage'); stage.replaceChildren();
        const box = document.createElement('div'); box.style.cssText = 'display:flex;flex-direction:column;flex:none'; stage.append(box);
        const card = document.createElement('div'); card.className = 'card'; card.textContent = 'Kaart'; card.style.cssText = 'height:3rem;flex:none'; box.append(card);
        const { button, status } = ui.checkButton(box);
        status('Nog 1 te sorteren');
        const fits = (over) => { card.style.marginBottom = over ? '-2rem' : '0'; return !swTooBig(); };
        button.disabled = false;
        const open = [fits(false), fits(true)];
        button.disabled = true;
        return { open, closed: [fits(false), fits(true)] };`);
      assert.deepEqual(r.open, [true, false], 'with the button shown, a card over it does not fit');
      assert.deepEqual(r.closed, [true, false], 'a card over the row of the check button does not fit, also while the button is hidden');
    });
  });

  describe('stream and finality from the class', () => {
    // An app with the settings stroom and finaliteit, as the manifest has them: the default of the manifest is 'klas', and EXERCISE.defaults
    // holds the real fallback.
    const withDefaults = (text) => text.replace('defaults: { skills, aantal: 10 },', "defaults: { skills, aantal: 10, stroom: 'a', finaliteit: 'doorstroom' },");
    /** The settings that the app sees, for this class and these settings of the assignment (the manifest defaults are in them). */
    const seen = (klass, given = {}, { mode = 'learner', query } = {}) => {
      const ctx = context({ mode, class: klass, settings: { skills: ['vergelijken'], aantal: 10, stroom: 'klas', finaliteit: 'klas', ...given } });
      return inEngine('const s = settings(); return { stroom: s.stroom, finaliteit: s.finaliteit };', { ctx, edit: withDefaults, ...(query ? { query } : {}) });
    };

    test('turns klas into the stream of the class', async () => {
      assert.equal((await seen({ grade: 's1', stream: 'B', finality: null })).stroom, 'b');
      assert.equal((await seen({ grade: 's2', stream: 'A', finality: null })).stroom, 'a');
    });

    test('turns klas into the finality of the class', async () => {
      assert.equal((await seen({ grade: 's4', stream: null, finality: 'arbeidsmarkt' })).finaliteit, 'arbeidsmarkt');
      assert.equal((await seen({ grade: 's5', stream: null, finality: 'dubbel' })).finaliteit, 'dubbel');
    });

    test('uses EXERCISE.defaults for klas when the class has no value, and never gives klas to the app', async () => {
      for (const [klass, mode] of [[null, 'guest'], [null, 'learner'], [{ grade: 's3', stream: null, finality: null }, 'learner'], [{ grade: '4', stream: null, finality: null }, 'learner']]) {
        assert.deepEqual(await seen(klass, {}, { mode }), { stroom: 'a', finaliteit: 'doorstroom' });
      }
    });

    test('keeps a value that the teacher chose, also when it is the default or the class says something else', async () => {
      const dubbel = { grade: 's4', stream: null, finality: 'dubbel' };
      assert.equal((await seen(dubbel, { finaliteit: 'doorstroom' })).finaliteit, 'doorstroom');
      assert.equal((await seen({ grade: 's1', stream: 'B', finality: null }, { stroom: 'a' })).stroom, 'a');
      assert.deepEqual(await seen({ grade: 's1', stream: 'A', finality: 'dubbel' }, { stroom: 'b', finaliteit: 'arbeidsmarkt' }), { stroom: 'b', finaliteit: 'arbeidsmarkt' });
    });

    test('keeps the overrides of the test modes working', async () => {
      const klass = { grade: 's1', stream: 'B', finality: null };
      assert.equal((await seen(klass, {}, { query: 'scherm=vraag&vaardigheid=vergelijken&instelling.stroom=a' })).stroom, 'a');
      assert.equal((await seen(klass, { stroom: 'a' }, { query: 'scherm=vraag&vaardigheid=vergelijken&instelling.stroom=klas' })).stroom, 'b');
    });

    test('reports an EXERCISE.defaults without a real value', async () => {
      const r = await inEngine("const s = settings(); return { stroom: s.stroom ?? null, errors: html.dataset.swErrorList };", {
        ctx: context({ settings: { stroom: 'klas' } }), edit: (text) => text.replace('defaults: { skills, aantal: 10 },', "defaults: { skills, aantal: 10, stroom: 'klas' },"),
      });
      assert.equal(r.stroom, null);
      assert.match(r.errors, /EXERCISE\.defaults\.stroom moet een echte waarde zijn/);
    });
  });
  describe('the choices for the grade (leerjaar) of the class (klas)', () => {
    const forGrade2 = (text) => text.replace('defaults: { skills, aantal: 10 },', "defaults: { skills, aantal: 10 }, gradeDefaults: { 2: { skills: ['vergelijken'] } },");
    const skillsFor = (ctx) => inEngine('return settings().skills;', { ctx: context({ assignment: null, class: { grade: '2', stream: null, finality: null }, settings: { skills: ALL, aantal: 10 }, ...ctx }), edit: forGrade2 });
    const ALL = ['vergelijken', 'ordenen', 'sorteren', 'aantikken']; // the default of the variant

    test('a class of that grade starts with the skills (onderdelen) of that grade', async () => {
      assert.deepEqual(await skillsFor({}), ['vergelijken']);
    });

    test('another grade and a guest keep all skills', async () => {
      assert.deepEqual(await skillsFor({ class: { grade: '3', stream: null, finality: null } }), ALL);
      assert.deepEqual(await skillsFor({ mode: 'guest', class: null }), ALL);
    });

    test('an assignment (taak) keeps what the teacher (leerkracht) chose', async () => {
      assert.deepEqual(await skillsFor({ assignment: { id: 'a1', goals: [], dueAt: null } }), ALL);
    });

    test('a live session (live sessie) and a request keep what the teacher chose', async () => {
      const skills = await inEngine('sw.live = {}; return settings().skills;', { ctx: context({ assignment: null, class: { grade: '2', stream: null, finality: null }, settings: { skills: ALL, aantal: 10 } }), edit: forGrade2 });
      assert.deepEqual(skills, ALL);
      assert.deepEqual(await skillsFor({ request: { kind: 'print' } }), ALL);
    });

    test('other settings than the default stay, for example when a teacher tries the app', async () => {
      assert.deepEqual(await skillsFor({ mode: 'preview', settings: { skills: ['ordenen'], aantal: 10 } }), ['ordenen']);
    });

    test('the learner (leerling) can still turn on another skill', async () => {
      const ctx = context({ assignment: null, class: { grade: '2', stream: null, finality: null }, settings: { skills: ALL, aantal: 10 } });
      assert.deepEqual(await inEngine("state.choice = { skills: ['vergelijken', 'ordenen'] }; return settings().skills;", { ctx, edit: forGrade2 }), ['vergelijken', 'ordenen']);
    });
  });
  describe('the start of the app', () => {
    test('gives no error when a font or the size of the window changes before Schoolwijs answers', async () => {
      const errors = await inEngine("return html.dataset.swErrorList ?? '';", { edit: (t) => t.replace('const sw = await connectToSchoolwijs();', `$('start').hidden = false; dispatchEvent(new Event('resize'));
        document.fonts.dispatchEvent(new Event('loadingdone')); await new Promise((ok) => setTimeout(ok, 50)); $('start').hidden = true; const sw = await connectToSchoolwijs();`) });
      assert.equal(errors, '');
    });
  });
  describe('the focus ring', () => {
    /** Does the page count as used with the keyboard after these keys? */
    const after = (...keys) => inEngine(`for (const key of ${JSON.stringify(keys)}) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); return 'swKeyboard' in html.dataset;`);

    test('comes after Tab or an arrow key, because the learner (leerling) then walks through the page', async () => {
      assert.equal(await after('Tab'), true);
      assert.equal(await after('ArrowDown'), true);
    });

    test('does not come after a key that gives an answer or goes on, because the learner uses the mouse too', async () => {
      assert.equal(await after('Enter', ' ', '2', 'a', 'Shift'), false);
    });
  });
  describe('the task on the stage', () => {
    test('stretches only the element right after the task, not one deeper in the stage', async () => {
      const r = await inEngine(`
        $('stage').innerHTML = '<p class="task">Taak</p><div id="direct">a</div><section><p class="task">Diep</p><div id="deep">b</div></section>';
        const grow = (id) => getComputedStyle(document.getElementById(id)).flexGrow;
        return { direct: grow('direct'), deep: grow('deep') };`);
      assert.deepEqual(r, { direct: '1', deep: '0' });
    });

    test('does not show in a worked example (voorbeeld), because the learner (leerling) does nothing there', async () => {
      const r = await inEngine(`ui.task($('stage'), 'Sleep de kaart'); const height = () => $('stage').querySelector('.task').getBoundingClientRect().height;
        const question = height(); swPhase('voorbeeld'); return { question, example: height() };`);
      assert.ok(r.question > 0);
      assert.equal(r.example, 0);
    });
  });
  describe('the color of what is chosen', () => {
    // A tapped piece, a chosen card and a chosen item of ui.connect.
    const colors = `
      const stage = $('stage');
      ui.tap(stage, { pieces: [{ id: '1', html: '1' }], start: ['1'], done() {} });
      stage.insertAdjacentHTML('beforeend', '<div class="card draggable is-chosen" id="card">2</div><div class="connect"><div class="column left"><button class="node is-chosen" id="item">3</button></div></div>');
      const css = (el, p) => getComputedStyle(el)[p];
      return { piece: css(stage.querySelector('.piece'), 'borderTopColor'), pieceBackground: css(stage.querySelector('.piece'), 'backgroundColor'), card: css($('card'), 'outlineColor'), item: css($('item'), 'outlineColor') };`;

    test('is the gold of Schoolwijs by default', async () => {
      const r = await inEngine(colors);
      assert.deepEqual(r, { piece: 'rgb(223, 158, 49)', pieceBackground: 'rgb(255, 241, 203)', card: 'rgb(223, 158, 49)', item: 'rgb(223, 158, 49)' });
    });

    test('follows --app-chosen and --app-chosen-soft', async () => {
      const r = await inEngine(`document.documentElement.style.setProperty('--app-chosen', 'rgb(1, 2, 3)'); document.documentElement.style.setProperty('--app-chosen-soft', 'rgb(4, 5, 6)');${colors}`);
      assert.deepEqual(r, { piece: 'rgb(1, 2, 3)', pieceBackground: 'rgb(4, 5, 6)', card: 'rgb(1, 2, 3)', item: 'rgb(1, 2, 3)' });
    });
  });
  describe('ui.fitIn', () => {
    const frames = 'const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((ok) => requestAnimationFrame(ok)); };';
    /** Lines of text in an element that is as high as its content, in the stage. */
    const lines = (n, size = '1.2rem') => `Array.from({ length: ${n} }, (_, i) => '<p style="margin:0;font-size:${size}">Regel ' + i + '</p>').join('')`;

    test('does not give a ResizeObserver error when the fit changes the size of its container', async () => {
      // The container is a flex column that centers its content and is as high as the content, up to the stage.
      const r = await inEngine(`${frames}
        const stage = $('stage'); stage.replaceChildren(); stage.style.flexDirection = 'column'; stage.style.justifyContent = 'center';
        const wrap = document.createElement('div'); wrap.style.cssText = 'display:flex;flex-direction:column;justify-content:center;max-height:100%;min-height:0;'; stage.append(wrap);
        const el = document.createElement('div'); el.innerHTML = ${lines(19)}; wrap.append(el);
        ui.fitIn(el);
        await frames(10);
        for (const h of [400, 350, 300, 250, 330]) { stage.style.height = h + 'px'; stage.style.maxHeight = h + 'px'; await frames(6); }
        await frames(10);
        return { errors: html.dataset.swErrors, list: html.dataset.swErrorList ?? null, zoom: Number(el.style.zoom) };`);
      assert.equal(r.errors, '0', r.list);
      assert.ok(r.zoom > 0 && r.zoom < 1, `the content is not fitted (zoom ${r.zoom})`);
    });

    test('fits again after the letter size changes', async () => {
      const r = await inEngine(`
        const stage = $('stage'); stage.replaceChildren();
        const el = document.createElement('div'); el.innerHTML = ${lines(17)}; stage.append(el);
        ui.fitIn(el);
        const out = [];
        for (const reading of ['large', 'default', 'large', 'dyslexia']) {
          html.dataset.swReading = reading; swFitLetters(true);
          const before = el.style.zoom;
          for (const fit of swFitters) fit();
          out.push({ reading, before, after: el.style.zoom });
        }
        return out;`);
      for (const { reading, before, after } of r) assert.equal(before, after, `the zoom was stale after the change to ${reading}`);
      assert.ok(Number(r[0].after) < Number(r[1].after), 'large letters need a smaller zoom than the normal size');
    });

    test('does not make text smaller than minLetter, but does with a lower minLetter', async () => {
      // 40 lines of 0.8 rem do not fit. They are already under the default minimum of 0.85 rem.
      const zoom = (options) => inEngine(`
        const stage = $('stage'); stage.replaceChildren();
        const el = document.createElement('div'); el.innerHTML = ${lines(40, '.8rem')}; stage.append(el);
        ui.fitIn(el, ${options});
        return Number(el.style.zoom || 1);`);
      assert.equal(await zoom('{}'), 1);
      assert.ok((await zoom('{ minLetter: 0.3 }')) < 1);
    });

    test('keeps content that is too big at the top of the stage (safe center)', async () => {
      const r = await inEngine(`
        const stage = $('stage'); stage.replaceChildren();
        const el = document.createElement('div'); el.innerHTML = ${lines(60)}; el.style.flex = 'none'; stage.append(el);
        const st = getComputedStyle(stage);
        return { justify: st.justifyContent, align: st.alignItems, top: el.getBoundingClientRect().top - stage.getBoundingClientRect().top };`);
      assert.equal(r.justify, 'safe center');
      assert.equal(r.align, 'safe center');
      assert.ok(r.top >= 0, `the content starts ${r.top} px above the stage`);
    });
  });
  describe('ui.sort', () => {
    test('gives its fit(), so an app that changes the content can fit again', async () => {
      const r = await inEngine(`
        const stage = $('stage'); stage.replaceChildren();
        const cards = Array.from({ length: 3 }, (_, i) => ({ id: 'c' + i, html: 'Kaart ' + i }));
        const sort = ui.sort(stage, { cards, bins: [{ id: 'a', html: 'A' }, { id: 'b', html: 'B' }], done() {} });
        const before = Number(sort.fit && stage.querySelector('.sort').style.zoom || 1);
        // the app adds 40 cards and asks for a new fit
        stage.querySelector('.source-bin').insertAdjacentHTML('beforeend', Array.from({ length: 40 }, (_, i) => '<div class="card draggable" data-id="x' + i + '">Extra kaart ' + i + '</div>').join(''));
        sort.fit();
        await new Promise((ok) => requestAnimationFrame(ok));
        return { type: typeof sort.fit, before, after: Number(stage.querySelector('.sort').style.zoom || 1) };`);
      assert.equal(r.type, 'function');
      assert.equal(r.before, 1);
      assert.ok(r.after < 1, `the sort did not fit again (zoom ${r.after})`);
    });

    test('has a fit() that does nothing with fit: false', async () => {
      const r = await inEngine(`
        const stage = $('stage'); stage.replaceChildren();
        const sort = ui.sort(stage, { cards: [{ id: 'c', html: 'K' }], bins: [{ id: 'a', html: 'A' }], done() {}, fit: false });
        sort.fit(); return typeof sort.fit;`);
      assert.equal(r, 'function');
    });
  });
  // Under 800 px, the stage is above the panel. The space that the engine keeps for a long explanation then takes the height of the drawing.
  describe('a drawing on a narrow screen', () => {
    const SMALL = [390, 670];
    /** The question with a drawing and a feedback of this height. */
    const draw = (feedback, { drawing = '<svg viewBox="0 0 300 200"><rect width="300" height="200"/></svg>', size = SMALL, layout = 'naast' } = {}) => inEngine(`
      const look = () => ({ reserve: $('practice').dataset.reserve ?? 'on', height: Math.round($('stage').getBoundingClientRect().height), fits: !swSettledTooBig() });
      const question = look(), item = state.current; await swAnswer(item, EXERCISE.wrongAnswer(item)); await swAnswer(item, EXERCISE.wrongAnswer(item));
      return { question, feedback: { ...look(), shown: $('panel').querySelector('.feedback .next').getBoundingClientRect().bottom <= innerHeight } };`, {
      size, query: `scherm=vraag&vaardigheid=vergelijken&indeling=${layout}`,
      edit: (t) => t.replace('</style>\n</head>', `.feedback.is-final, .feedback-reserve { min-height: ${feedback}px; }\n</style>\n</head>`)
        .replace('stage.innerHTML = cardSvg(item.a, item.b);', () => `stage.innerHTML = ${JSON.stringify(drawing)};`),
    });

    for (const [layout, feedback] of [['naast', 200], ['gestapeld', 240], ['podium', 160]]) {
      test(`gets the space of the explanation until the answer, when it is small without that space (${layout})`, async () => {
        const r = await draw(feedback, { layout, drawing: '<svg viewBox="0 0 200 200"><rect width="200" height="200"/></svg>' });
        assert.equal(r.question.reserve, 'off');
        assert.ok(r.question.height > 250, `the stage is ${r.question.height} px high`);
        assert.deepEqual([r.question.fits, r.feedback.fits, r.feedback.shown], [true, true, true]);
      });
    }

    test('keeps its place and size when it is large enough', async () => {
      const r = await draw(110);
      assert.equal(r.question.reserve, 'on');
      assert.equal(r.question.height, r.feedback.height);
    });

    test('keeps its place and size when more space makes it no larger', async () => {
      const r = await draw(200, { drawing: '<svg viewBox="0 0 300 20"><rect width="300" height="20"/></svg>' });
      assert.equal(r.question.reserve, 'on');
    });

    test('keeps its place and size from 800 px', async () => {
      const r = await draw(200, { size: [1024, 610] });
      assert.equal(r.question.reserve, 'on');
      assert.equal(r.question.height, r.feedback.height);
    });
  });
  // A question with a note that disappears after the answer. With the note, the space for the feedback does not fit: the engine gives it up.
  describe('the letters of a question without the space for the feedback', () => {
    const LOOK = `
      const look = () => { const r = $('stage').getBoundingClientRect(); return { font: parseFloat(getComputedStyle(html).fontSize), stage: [r.x, r.y, r.width, r.height].map(Math.round).join(',') }; };
      const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const item = state.current, reserve = $('practice').dataset.reserve ?? 'on', phase = $('practice').dataset.phase, left = 'try' in $('practice').dataset;
      await frame(); const question = look();
      await swAnswer(item, EXERCISE.wrongAnswer(item)); await frame(); const tip = look();
      await swAnswer(item, EXERCISE.wrongAnswer(item)); await frame(); const feedback = look();
      const step = Math.round(feedback.font / 0.16) + 5; html.style.fontSize = step + '%';
      return { reserve, phase, left, question, tip, feedback, largerFits: step <= 150 && !swSettledTooBig() };`;
    /** The question with a feedback and a hint (tip) of at least this height, in rem. */
    const ask = (feedback, { hint = 0, size = [1920, 870], reading = 'default', code = LOOK } = {}) => inEngine(code, {
      size, query: `scherm=vraag&vaardigheid=sorteren&niveau=3&lees=${reading}`,
      edit: (t) => t.replace('</style>\n</head>', `.feedback.is-final, .feedback-reserve { min-height: var(--test-feedback, ${feedback}rem); } .hint-box { min-height: ${hint}rem; }
        .note { flex: none; height: 9rem; margin: 0; } #practice:not([data-phase='vraag']) .note { display: none; }\n</style>\n</head>`)
        .replace("ui.question(panel, 'Is het getal even of oneven?');", "ui.question(panel, 'Is het getal even of oneven?'); panel.insertAdjacentHTML('beforeend', '<p class=\"note\">Let op</p>');"),
    });

    /** The first height of the feedback, in rem, that gives the question letters as the test needs them. It depends on the fonts of the computer. */
    const heightFor = async (isRight) => {
      const found = await ask(0, { code: `const out = [];
        for (let h = 12; h <= 44; h += 0.5) { html.style.setProperty('--test-feedback', h + 'rem'); measureOverflow(); if ($('practice').dataset.reserve === 'off') out.push([h, parseFloat(getComputedStyle(html).fontSize)]); }
        return out;` });
      const hit = found.find(([, font]) => isRight(font));
      assert.ok(hit, `no height gives these letters: ${JSON.stringify(found)}`);
      return hit[0];
    };

    test('fit the feedback that comes later, so that nothing jumps', async () => {
      const r = await ask(await heightFor((font) => font > 21.6 && font < 24));
      assert.equal(r.reserve, 'off', 'the test needs a question that gives the space up');
      assert.ok(r.question.font > 21.6 && r.question.font < 24, `the letters of the question are ${r.question.font} px`);
      assert.equal(r.largerFits, false, 'larger letters also fit');
      assert.deepEqual(r.tip, r.question);
      assert.deepEqual(r.feedback, r.question);
      assert.equal(r.phase, 'vraag');
      assert.equal(r.left, false, 'the engine left the attribute of its try');
    });

    test('stay at the largest size when the feedback fits with it', async () => {
      const r = await ask(await heightFor((font) => font === 24));
      assert.equal(r.reserve, 'off');
      assert.equal(r.question.font, 24);
      assert.deepEqual(r.feedback, r.question);
    });

    test('fit the hint of the second chance (tweede kans) too', async () => {
      const r = await ask(20, { hint: 26 });
      assert.equal(r.reserve, 'off');
      assert.ok(r.question.font < 24, `the letters of the question are ${r.question.font} px`);
      assert.deepEqual(r.tip, r.question);
      assert.deepEqual(r.feedback, r.question);
    });

    test('get the smallest size when the feedback does not fit at any size', async () => {
      const r = await ask(60);
      assert.equal(r.question.font, 21.6);
      assert.equal(r.feedback.font, 21.6);
    });

    test('stay large on a narrow screen, also when the feedback needs smaller ones', async () => {
      const r = await ask(26, { size: [768, 870], reading: 'large' });
      assert.equal(r.reserve, 'off');
      assert.equal(r.question.font, 20);
      assert.ok(r.feedback.font < 20, 'the test needs feedback that does not fit with the letters of the question');
    });
  });

  // answers: the correct answer and a typical wrong one. The component keeps the room that their cards need.
  describe('the room for the cards of the answers', () => {
    const SETUP = `
      const stage = $('stage'); stage.replaceChildren();
      const host = document.createElement('div'); host.style.width = '34rem'; stage.append(host);
      const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const sizes = (sel) => [...stage.querySelectorAll(sel)].map((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height].map((x) => Math.round(x)).join('x'); }).join(' ');
      const move = async (card, target) => { stage.querySelector(card).click(); await frame(); stage.querySelector(target).click(); await frame(); };
      const cards = ['kort', 'een kaart met een heel lange tekst die zeker over twee regels gaat in een bak', 'nog een kaart', 'en nog een kaart met wat meer tekst', 'vijf'].map((html, i) => ({ id: 'k' + i, html }));
      const right = { k0: 'a', k1: 'a', k2: 'a', k3: 'b', k4: 'b' }, wrong = { k0: 'b', k1: 'b', k2: 'b', k3: 'b', k4: 'a' };
      const sort = (options) => { host.replaceChildren(); return ui.sort(host, { cards, bins: [{ id: 'a', html: 'A' }, { id: 'b', html: 'B' }], done() {}, fit: false, ...options }); };
      const PARTS = '.bin, .source-bin';
      const place = async (answer) => { for (const [k, b] of Object.entries(answer)) await move('.card[data-id="' + k + '"]', '.bin[data-id="' + b + '"]'); return sizes(PARTS); };`;

    test('ui.sort keeps the size of its bins and its tray', async () => {
      const r = await inEngine(`${SETUP}
        const all = async (options) => { const out = []; for (const answer of [right, wrong]) { sort(options); out.push([sizes(PARTS), await place(answer)]); } return out; };
        return { without: await all({}), with: await all({ answers: [right, wrong] }) };`, { size: [1366, 900] });
      for (const [before, after] of r.without) assert.notEqual(before, after, 'the test needs bins that grow without answers');
      for (const [before, after] of r.with) assert.equal(before, after);
      assert.equal(r.with[0][0], r.with[1][0]);
    });

    test('ui.sort keeps it at each letter size', async () => {
      const r = await inEngine(`${SETUP}
        const out = [], letters = document.head.appendChild(document.createElement('style'));
        for (const size of ['90%', '125%']) {
          sort({ answers: [right, wrong] });
          letters.textContent = 'html { font-size: ' + size + ' !important; }'; swFitAgain();
          out.push([sizes(PARTS), await place(wrong)]);
        }
        return out;`, { size: [1366, 900] });
      for (const [before, after] of r) assert.equal(before, after);
      assert.notEqual(r[0][0], r[1][0]);
    });

    test('ui.sort with fit keeps it too, with the same zoom', async () => {
      const r = await inEngine(`${SETUP}
        const zoom = () => Number(stage.querySelector('.sort').style.zoom || 1);
        host.style.height = '15rem'; host.style.display = 'flex'; host.style.flexDirection = 'column';
        const s = sort({ answers: [right, wrong], fit: true, buttonIn: $('panel') }); await frame();
        const before = [zoom(), sizes(PARTS)], after = [await place(right)]; after.unshift(zoom());
        return { before, after };`, { size: [1366, 900] });
      assert.ok(r.before[0] < 1, `the test needs a sort that does not fit (zoom ${r.before[0]})`);
      assert.deepEqual(r.after, r.before);
    });

    test('gives the same room when the app builds the question again with the cards in place', async () => {
      const r = await inEngine(`${SETUP}
        const out = [], answers = [{ k0: 'b', k1: 'a', k2: 'b', k3: 'a', k4: 'b' }, { k0: 'b', k1: 'b', k2: 'a', k3: 'a', k4: 'a' }];
        const heights = () => [...stage.querySelectorAll('.bin-content, .source-bin')].map((el) => el.style.minHeight).join(' ');
        for (let width = 16; width <= 40; width += 2) {
          host.style.width = width + 'rem';
          sort({ answers }); const empty = heights();
          for (const start of answers) { sort({ answers, start }); if (heights() !== empty) out.push(width + ': ' + empty + ' → ' + heights()); }
        }
        return out;`, { size: [1366, 900] });
      assert.deepEqual(r, []);
    });

    test('ui.sort with fit keeps its zoom after the answer, at any height', async () => {
      const r = await inEngine(`${SETUP}
        const zoom = () => Number(stage.querySelector('.sort').style.zoom || 1), practice = $('practice'), out = [];
        host.style.display = 'flex'; host.style.flexDirection = 'column'; host.style.flex = 'none';
        for (let height = 11; height <= 22; height += 0.5) {
          host.style.height = height + 'rem'; practice.dataset.phase = 'vraag';
          sort({ answers: [right, wrong], fit: true, buttonIn: $('panel') }); swFitAgain();
          const before = [zoom(), sizes(PARTS)].join(' ');
          for (const [k, b] of Object.entries(right)) stage.querySelector('.bin[data-id="' + b + '"] .bin-content').append(stage.querySelector('.card[data-id="' + k + '"]'));
          practice.dataset.phase = 'juist'; swFitAgain();
          const after = [zoom(), sizes(PARTS)].join(' ');
          if (before !== after) out.push(height + ': ' + before + ' → ' + after);
        }
        return out;`, { size: [1366, 900] });
      assert.deepEqual(r, []);
    });

    test('ui.fillIn keeps the size of its slots and its tray', async () => {
      const r = await inEngine(`${SETUP}
        const PIECES = '.fill-slot, .fill-tray';
        const words = [{ id: 'x', html: 'ja' }, { id: 'y', html: 'onafhankelijkheid' }, { id: 'z', html: 'een<br>twee<br>drie' }];
        const fill = (options) => { host.replaceChildren(); ui.fillIn(host, { template: 'Eerst {a} en dan {b}.', cards: words, done() {}, ...options }); };
        const put = async (answer) => { for (const [slot, k] of Object.entries(answer)) await move('.fill-card[data-id="' + k + '"]', '.fill-slot[data-slot="' + slot + '"]'); return sizes(PIECES); };
        const all = async (options) => { const out = []; for (const answer of [{ a: 'y', b: 'x' }, { a: 'z', b: 'y' }]) { fill(options); out.push([sizes(PIECES), await put(answer)]); } return out; };
        return { without: await all({}), with: await all({ answers: [{ a: 'y', b: 'x' }, { a: 'z', b: 'y' }] }) };`, { size: [1366, 900] });
      for (const [before, after] of r.without) assert.notEqual(before, after, 'the test needs slots that grow without answers');
      for (const [before, after] of r.with) assert.equal(before, after);
    });

    // The app calls ui.fitIn itself, on an element around the component.
    for (const [name, fit] of [['ui.fillIn'], ['ui.sort', true], ['ui.sort', false]]) {
      const kind = fit === undefined ? name : `${name} with fit: ${fit}`;
      test(`${kind} in a ui.fitIn of the app keeps its room, its zoom and the letters, also with the cards in place`, async () => {
        const r = await inEngine(`${SETUP}
          const words = ['ja', 'onafhankelijkheid', 'een heel lang antwoord', 'nee', 'misschien', 'nog een kaart'].map((html, i) => ({ id: 'w' + i, html }));
          const slots = { a: 'w1', b: 'w2', c: 'w4' }, other = { a: 'w2', b: 'w0', c: 'w5' };
          const build = (start) => {
            host.replaceChildren(); const sheet = document.createElement('div'); sheet.style.padding = '1rem'; host.append(sheet);
            if (${name === 'ui.fillIn'}) ui.fillIn(sheet, { template: '<p>Eerst {a} en dan {b}.</p><p>Op het einde komt {c} in deze zin.</p>', cards: words, start, answers: [slots, other], done() {} });
            else ui.sort(sheet, { cards, bins: [{ id: 'a', html: 'A' }, { id: 'b', html: 'B' }], start, answers: [right, wrong], fit: ${fit}, done() {} });
            ui.fitIn(sheet);
          };
          const filled = ${name === 'ui.fillIn'} ? slots : right, out = [], zooms = new Set(), letters = document.head.appendChild(document.createElement('style'));
          const state = () => { const z = [host.firstChild, host.querySelector('.fill-in, .sort')].map((el) => el.style.zoom || '1').join('·'); zooms.add(z); return [z, sizes('.fill-slot, .fill-tray, .bin-content, .source-bin')].join(' '); };
          host.style.display = 'flex'; host.style.flexDirection = 'column'; host.style.flex = 'none';
          for (let height = 16; height <= 56; height += 4) {
            host.style.height = height + 'rem';
            const seen = [{}, filled].map((start) => { letters.textContent = ''; build(start); for (const size of ['125%', '115%']) { letters.textContent = 'html { font-size: ' + size + ' !important; }'; swFitAgain(); } return state(); });
            for (const again of [1, 2]) { swFitAgain(); seen.push(state()); }
            if (new Set(seen).size > 1) out.push(height + ': ' + seen.join(' → '));
          }
          return { out, zooms: zooms.size };`, { size: [1366, 900] });
        assert.ok(r.zooms > 2, 'the test needs different zooms');
        assert.deepEqual(r.out, []);
      });

      test(`${kind} in a ui.fitIn of the app does not measure again when nothing changes`, async () => {
        const r = await inEngine(`${SETUP}
          let copies = 0; const cloneNode = Node.prototype.cloneNode;
          Node.prototype.cloneNode = function (deep) { if (this.matches?.('.fill-in, .sort')) copies++; return cloneNode.call(this, deep); };
          const sheet = document.createElement('div'); host.append(sheet); host.style.height = '16rem';
          if (${name === 'ui.fillIn'}) ui.fillIn(sheet, { template: 'Eerst {a} en dan {b}.', cards, answers: [{ a: 'k1', b: 'k2' }], done() {} });
          else ui.sort(sheet, { cards, bins: [{ id: 'a', html: 'A' }, { id: 'b', html: 'B' }], answers: [right, wrong], fit: ${fit}, done() {} });
          ui.fitIn(sheet);
          const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
          await wait(500); const start = copies; await wait(500); return { start, atRest: copies - start };`, { size: [1366, 900] });
        assert.ok(r.start > 0, 'the test needs a component that measures its answers');
        assert.equal(r.atRest, 0);
      });
    }

    test('a card that stays in the tray keeps its size when the tray gets emptier', async () => {
      const r = await inEngine(`${SETUP}
        const tray = () => Object.fromEntries([...stage.querySelectorAll('.source-bin .card, .fill-tray .fill-card')].map((k) => [k.dataset.id, k.offsetHeight]));
        const words = Array.from({ length: 8 }, (_, i) => ({ id: 'w' + i, html: 'een lang antwoord ' + i })), out = [];
        sort({ answers: [right, wrong] }); let before = tray();
        for (const k of ['k1', 'k2', 'k3']) await move('.card[data-id="' + k + '"]', '.bin[data-id="a"]');
        out.push([before, tray()]);
        host.replaceChildren(); ui.fillIn(host, { template: '{a} {b} {c} {d} {e} {f}', cards: words, answers: [{ a: 'w0', b: 'w1' }], done() {} }); before = tray();
        for (const [i, slot] of [...'abcdef'].entries()) await move('.fill-card[data-id="w' + i + '"]', '.fill-slot[data-slot="' + slot + '"]');
        out.push([before, tray()]);
        return out;`, { size: [1366, 900] });
      for (const [before, after] of r) {
        assert.ok(Object.keys(after).length > 0 && Object.keys(after).length < Object.keys(before).length, 'the test needs cards that stay');
        for (const [id, height] of Object.entries(after)) assert.ok(height <= before[id], `${id}: ${before[id]} → ${height}`);
      }
    });

    test('leaves no copies, and keeps the focus on a card', async () => {
      const r = await inEngine(`${SETUP}
        sort({ answers: [right, wrong] });
        const card = stage.querySelector('.card'); card.focus(); swFitAgain();
        return { cards: stage.querySelectorAll('.card').length, parts: host.children.length, focus: document.activeElement === card };`);
      assert.deepEqual(r, { cards: 5, parts: 2, focus: true }); // the sort and the row of Check
    });

    // Feedback that does not fit: the engine gives its space up (data-reserve="off").
    const tooTall = (t) => t.replace('</style>\n</head>', '.feedback-reserve { min-height: 200vh; }\n</style>\n</head>');
    const ROOM = "return { reserve: $('practice').dataset.reserve ?? 'on', room: [...document.querySelectorAll('.bin-content')].some((b) => b.style.minHeight !== '') };";

    test('gives the room up together with the space of the feedback on a narrow screen', async () => {
      const options = { query: 'scherm=vraag&vaardigheid=sorteren&niveau=3', size: [390, 670] };
      assert.deepEqual(await inEngine(ROOM, { ...options, edit: tooTall }), { reserve: 'off', room: false });
    });

    // A note that disappears after the answer: the question has no space left for the feedback, but the feedback itself fits.
    const withNote = (feedback) => (t) => t.replace('</style>\n</head>', `.feedback.is-final, .feedback-reserve { min-height: ${feedback}rem; } .note { flex: none; height: 9rem; margin: 0; }
      #practice:not([data-phase='vraag']) .note { display: none; }\n</style>\n</head>`)
      .replace("ui.question(panel, 'Is het getal even of oneven?');", "ui.question(panel, 'Is het getal even of oneven?'); panel.insertAdjacentHTML('beforeend', '<p class=\"note\">Let op</p>');");
    const PLAY = `const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const parts = () => [...document.querySelectorAll('.bin, .source-bin')].map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); }).join(' ');
      const item = state.current, reserve = $('practice').dataset.reserve ?? 'on'; await frame(); const question = parts();
      await swAnswer(item, EXERCISE.wrongAnswer(item)); await frame(); const tip = parts();
      await swAnswer(item, EXERCISE.correctAnswer(item)); await frame();
      return { reserve, question, tip, feedback: parts(), room: $('practice').dataset.room ?? 'on' };`;

    test('keeps the bins and the tray in place up to the feedback, also without the space for the feedback', async () => {
      const r = await inEngine(PLAY, { query: 'scherm=vraag&vaardigheid=sorteren&niveau=3', size: [1920, 870], edit: withNote(24) });
      assert.equal(r.reserve, 'off', 'the test needs a question that gives the space up');
      assert.equal(r.tip, r.question);
      assert.equal(r.feedback, r.question);
    });

    test('gives the room up after the answer when the feedback does not fit with it', async () => {
      const r = await inEngine(PLAY, { query: 'scherm=vraag&vaardigheid=sorteren&niveau=3', size: [1920, 870], edit: withNote(60) });
      assert.equal(r.room, 'off');
    });

    test('keeps the room on a wide screen when only the question has no space for the feedback', async () => {
      const options = { query: 'scherm=vraag&vaardigheid=sorteren&niveau=3', size: [1920, 870] };
      assert.deepEqual(await inEngine(ROOM, { ...options, edit: withNote(24) }), { reserve: 'off', room: true });
    });
  });
  describe('marks', () => {
    // For each element: its marks, its name for a screen reader, its border and its badge, and whether its size stayed the same.
    const SNAPSHOT = `
      const box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width * 10), Math.round(r.height * 10)].join('x'); };
      const sizes = new Map();
      const watch = (els) => els.forEach((el) => sizes.set(el, box(el)));
      const look = (el, pseudo = '::after') => {
        const st = getComputedStyle(el), badge = getComputedStyle(el, pseudo);
        return { good: el.classList.contains('mark-good'), wrong: el.classList.contains('mark-wrong'), missed: el.classList.contains('mark-missed'), name: el.getAttribute('aria-label'),
          border: st.borderTopStyle, borderWidth: st.borderTopWidth, badge: badge.content, badgeSize: badge.position === 'absolute' ? badge.width : null, sameSize: sizes.get(el) === box(el) };
      };`;
    const run = (body) => inEngine(`${SNAPSHOT} const stage = $('stage'); stage.replaceChildren(); ${body}`);

    test('ui.sort shows a ✓ or ✗ badge, a dashed border for a wrong card and the result in the name', async () => {
      const r = await run(`
        const sort = ui.sort(stage, { cards: [{ id: '4', html: '4' }, { id: '7', html: '7' }], bins: [{ id: 'even', html: 'even' }, { id: 'oneven', html: 'oneven' }], start: { 4: 'even', 7: 'even' }, done() {}, fit: false });
        const cards = [...stage.querySelectorAll('.bin .card')]; watch(cards);
        sort.mark((card, bin) => (Number(card) % 2 ? 'oneven' : 'even') === bin);
        return cards.map((c) => look(c));`);
      assert.deepEqual(r.map((x) => [x.good, x.wrong, x.name, x.border, x.badge, x.sameSize]), [
        [true, false, '4, juist', 'solid', '"✓"', true],
        [false, true, '7, fout', 'dashed', '"✗"', true],
      ]);
      assert.deepEqual(r.map((x) => x.borderWidth), ['2px', '2px']);
      assert.equal(Math.round(parseFloat(r[0].badgeSize)), 21, 'the badge is 1.3 rem');
    });

    test('ui.tap shows ✓ and ✗, and a hollow ✓ with a dashed border for a piece that was missed', async () => {
      const r = await run(`
        const tap = ui.tap(stage, { pieces: [{ id: '1', html: '1' }, { id: '2', html: '2' }, { id: '3', html: '3' }], start: ['1', '2'], done() {} });
        const pieces = [...stage.querySelectorAll('.piece')]; watch(pieces);
        tap.mark((id) => id !== '2');
        return pieces.map((p) => look(p));`);
      assert.deepEqual(r.map((x) => [x.good, x.wrong, x.missed, x.name, x.border, x.badge, x.sameSize]), [
        [true, false, false, '1, juist', 'solid', '"✓"', true],
        [false, true, false, '2, fout', 'dashed', '"✗"', true],
        [false, false, true, '3, gemist', 'dashed', '"✓"', true],
      ]);
    });

    test('ui.connect shows the badge on both items of a line, in ::before', async () => {
      const r = await run(`
        const items = (side) => ['a', 'b'].map((id) => ({ id: side + id, html: side + id }));
        const connect = ui.connect(stage, { left: items('l'), right: items('r'), start: { la: 'ra', lb: 'rb' }, done() {} });
        const nodes = [...stage.querySelectorAll('.node')]; watch(nodes);
        connect.mark((l) => l === 'la');
        return nodes.map((n) => ({ id: n.dataset.id, ...look(n, '::before'), dot: getComputedStyle(n, '::after').width }));`);
      assert.deepEqual(r.map((x) => [x.id, x.good, x.wrong, x.name, x.border, x.badge, x.sameSize]), [
        ['la', true, false, 'la, juist', 'solid', '"✓"', true],
        ['lb', false, true, 'lb, fout', 'dashed', '"✗"', true],
        ['ra', true, false, 'ra, juist', 'solid', '"✓"', true],
        ['rb', false, true, 'rb, fout', 'dashed', '"✗"', true],
      ]);
      assert.ok(r.every((x) => Math.round(parseFloat(x.dot)) === 14), 'the dot of the item is not the badge');
    });

    test('ui.order has a mark(isCorrect(slotIndex, cardText)) with the badge on the slots, and is still the element', async () => {
      const r = await run(`
        const order = ui.order(stage, ['5', '12', '9'], () => {}, { start: ['5', '9', '12'] });
        const slots = [...stage.querySelectorAll('.slot')]; watch(slots);
        const asked = [];
        order.mark((i, text) => { asked.push([i, text]); return text === ['5', '9', '12'][i] && i !== 2; });
        return { isElement: order instanceof HTMLElement, asked, slots: slots.map((v) => look(v)) };`);
      assert.equal(r.isElement, true);
      assert.deepEqual(r.asked, [[0, '5'], [1, '9'], [2, '12']]);
      assert.deepEqual(r.slots.map((x) => [x.good, x.wrong, x.name, x.border, x.badge, x.sameSize]), [
        [true, false, 'Plaats 1: 5, juist', 'solid', '"✓"', true],
        [true, false, 'Plaats 2: 9, juist', 'solid', '"✓"', true],
        [false, true, 'Plaats 3: 12, fout', 'dashed', '"✗"', true],
      ]);
    });

    test('ui.fillIn shows the badge on the slots', async () => {
      const r = await run(`
        const fill = ui.fillIn(stage, { template: '{a} + {b}', cards: [{ id: '1', html: '1' }, { id: '2', html: '2' }], slotLabels: { a: 'eerste', b: 'tweede' }, start: { a: '1', b: '2' }, done() {} });
        const slots = [...stage.querySelectorAll('.fill-slot')]; watch(slots);
        fill.mark((slot, id) => slot === 'a');
        return slots.map((v) => look(v));`);
      assert.deepEqual(r.map((x) => [x.good, x.wrong, x.name, x.border, x.badge, x.sameSize]), [
        [true, false, 'eerste: 1, juist', 'solid', '"✓"', true],
        [false, true, 'tweede: 2, fout', 'dashed', '"✗"', true],
      ]);
    });
  });
  describe('ui.connect', () => {
    const SETUP = `
      const stage = $('stage'); stage.replaceChildren();
      const items = (side, n) => Array.from({ length: n }, (_, i) => ({ id: side + i, html: side + i }));
      const connect = (left, right, options = {}) => ui.connect(stage, { left: items('l', left), right: items('r', right), done() {}, ...options });
      const node = (id) => stage.querySelector('.node[data-id="' + id + '"]');
      const lit = () => [...stage.querySelectorAll('.node.is-target')].map((n) => n.dataset.id);
      const chosen = () => [...stage.querySelectorAll('.node.is-chosen')].map((n) => n.dataset.id);
      const status = () => stage.querySelector('.status').textContent;
      const tap = async (id) => { node(id).click(); await new Promise((ok) => requestAnimationFrame(ok)); };`;

    test('lights up the other column after a first tap, and the status says what to do next', async () => {
      const r = await inEngine(`${SETUP}
        connect(3, 3);
        const steps = [{ step: 'start', lit: lit(), status: status() }];
        await tap('l1'); steps.push({ step: 'after l1', lit: lit(), chosen: chosen(), status: status() });
        await tap('r2'); steps.push({ step: 'after r2', lit: lit(), chosen: chosen(), status: status() });
        await tap('r0'); steps.push({ step: 'after r0', lit: lit(), chosen: chosen(), status: status() });
        await tap('r0'); steps.push({ step: 'r0 again', lit: lit(), chosen: chosen(), status: status() });
        return steps;`);
      assert.deepEqual(r, [
        { step: 'start', lit: [], status: 'Nog 3 te verbinden' },
        { step: 'after l1', lit: ['r0', 'r1', 'r2'], chosen: ['l1'], status: 'Tik nu rechts iets aan.' },
        { step: 'after r2', lit: [], chosen: [], status: 'Nog 2 te verbinden' },
        { step: 'after r0', lit: ['l0', 'l1', 'l2'], chosen: ['r0'], status: 'Tik nu links iets aan.' },
        { step: 'r0 again', lit: [], chosen: [], status: 'Nog 2 te verbinden' },
      ]);
    });

    test('does not keep an item chosen after its line is removed', async () => {
      const r = await inEngine(`${SETUP}
        const c = connect(2, 2);
        await tap('l0'); await tap('r1');
        const linked = [...c.pairs];
        await tap('r1'); // an item with a line: the tap removes the line
        return { linked, after: [...c.pairs], chosen: chosen(), lit: lit(), status: status(), connected: stage.querySelectorAll('.node.is-connected').length };`);
      assert.deepEqual(r, { linked: [['l0', 'r1']], after: [], chosen: [], lit: [], status: 'Nog 2 te verbinden', connected: 0 });
    });

    test('lights up nothing after the answer', async () => {
      const r = await inEngine(`${SETUP}
        const c = connect(1, 1, { start: { l0: 'r0' } });
        stage.querySelector('.check-row button').click();
        await tap('l0');
        return { lit: lit(), chosen: chosen(), pairs: [...c.pairs] };`);
      assert.deepEqual(r, { lit: [], chosen: [], pairs: [['l0', 'r0']] });
    });

    test('gives both columns rows of the same height when they have the same number of items', async () => {
      const r = await inEngine(`${SETUP}
        ui.connect(stage, { left: [{ id: 'a', html: '1' }, { id: 'b', html: '12<br>twee regels' }, { id: 'c', html: '3' }], right: [{ id: 'x', html: 'een' }, { id: 'y', html: 'twaalf' }, { id: 'z', html: 'drie<br>drie<br>drie' }], done() {} });
        const heights = (side) => [...stage.querySelectorAll('.node[data-side=' + side + ']')].map((n) => Math.round(n.getBoundingClientRect().height));
        const aligned = stage.querySelector('.connect').classList.contains('is-aligned'), left = heights('left'), right = heights('right');
        stage.replaceChildren();
        ui.connect(stage, { left: [{ id: 'a', html: '1' }], right: [{ id: 'x', html: 'een' }, { id: 'y', html: 'twee' }], done() {} });
        return { aligned, left, right, other: stage.querySelector('.connect').classList.contains('is-aligned') };`);
      assert.deepEqual(r.left, r.right);
      assert.ok(r.left[1] > r.left[0] && r.left[2] > r.left[1], `the rows have different heights: ${r.left}`);
      assert.equal(r.aligned, true);
      assert.equal(r.other, false);
    });
  });
  describe('lighting up the targets after a tap', () => {
    const SETUP = `
      const stage = $('stage'); stage.replaceChildren(); ui.task(stage, 'Taak'); // a task makes the stage a column, as in an app
      const frame = () => new Promise((ok) => requestAnimationFrame(ok));
      const box = (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); };
      const lit = (sel) => [...stage.querySelectorAll(sel)].filter((n) => n.classList.contains('is-target')).length;
      const status = () => stage.querySelector('.status').textContent;`;

    test('after a tap, a place lights up in the gold of a chosen card, not in green, and keeps its background', async () => {
      // Green is the color of a correct answer: a lit place must not look like one.
      const r = await inEngine(`${SETUP}
        const probe = document.createElement('i'); probe.style.color = 'var(--app-chosen)'; stage.append(probe);
        const gold = getComputedStyle(probe).color;
        const look = (el, cls) => { const before = getComputedStyle(el).backgroundColor; el.classList.add(cls); const s = getComputedStyle(el); const out = { border: s.borderTopColor === gold, background: s.backgroundColor === before }; el.classList.remove(cls); return out; };
        ui.sort(stage, { cards: [{ id: '1', html: '1' }], bins: [{ id: 'a', html: 'A' }], done() {}, fit: false });
        const bin = stage.querySelector('.bin'), tray = stage.querySelector('.source-bin');
        const out = { bin: look(bin, 'is-target'), tray: look(tray, 'is-target') };
        stage.replaceChildren(); ui.task(stage, 'Taak');
        ui.fillIn(stage, { template: '{a} + 1', cards: [{ id: '1', html: '1' }], done() {} });
        out.slot = look(stage.querySelector('.fill-slot'), 'is-target'); out.tray2 = look(stage.querySelector('.fill-tray'), 'is-target');
        stage.replaceChildren(); ui.task(stage, 'Taak');
        ui.connect(stage, { left: [{ id: 'a', html: '1' }], right: [{ id: 'x', html: 'een' }], done() {} });
        out.node = look(stage.querySelector('.node'), 'is-target');
        return out;`);
      const right = { border: true, background: true };
      assert.deepEqual(r, { bin: right, tray: right, slot: right, tray2: right, node: right });
    });

    test('ui.sort lights up the bins after a tap on a card, and the status says it', async () => {
      const r = await inEngine(`${SETUP}
        ui.sort(stage, { cards: [{ id: '1', html: '1' }, { id: '2', html: '2' }], bins: [{ id: 'a', html: 'A' }, { id: 'b', html: 'B' }], done() {}, fit: false });
        const targets = [...stage.querySelectorAll('.bin, .source-bin, .card')], before = targets.map(box);
        const steps = { start: { bins: lit('.bin'), tray: lit('.source-bin'), status: status() } };
        stage.querySelector('.card').click(); await frame();
        steps.tapped = { bins: lit('.bin'), tray: lit('.source-bin'), status: status(), same: targets.map(box).join('|') === before.join('|') };
        stage.querySelector('.bin').click(); await frame();
        steps.placed = { bins: lit('.bin'), tray: lit('.source-bin'), status: status() };
        stage.querySelector('.bin .card').click(); await frame();
        steps.again = { bins: lit('.bin'), tray: lit('.source-bin'), status: status() };
        return steps;`);
      assert.deepEqual(r, {
        start: { bins: 0, tray: 0, status: 'Nog 2 te sorteren' },
        tapped: { bins: 2, tray: 0, status: 'Tik nu een bak aan.', same: true },
        placed: { bins: 0, tray: 0, status: 'Nog 1 te sorteren' },
        again: { bins: 1, tray: 1, status: 'Tik nu een bak aan.' }, // the bin that holds the card does not light up
      });
    });

    test('ui.fillIn lights up the slots after a tap on a card, and the status says it', async () => {
      const r = await inEngine(`${SETUP}
        ui.fillIn(stage, { template: '{a} + {b}', cards: [{ id: '1', html: '1' }, { id: '2', html: '2' }], done() {} });
        const targets = [...stage.querySelectorAll('.fill-slot, .fill-tray, .fill-card')], before = targets.map(box);
        const steps = { start: { slots: lit('.fill-slot'), status: status() } };
        stage.querySelector('.fill-card').click(); await frame();
        steps.tapped = { slots: lit('.fill-slot'), tray: lit('.fill-tray'), status: status(), same: targets.map(box).join('|') === before.join('|') };
        stage.querySelector('.fill-slot').click(); await frame();
        steps.placed = { slots: lit('.fill-slot'), status: status() };
        return steps;`);
      assert.deepEqual(r, {
        start: { slots: 0, status: 'Nog 2 vakken leeg' },
        tapped: { slots: 2, tray: 0, status: 'Tik nu een vak aan.', same: true },
        placed: { slots: 0, status: 'Nog 1 vak leeg' },
      });
    });

    test('ui.order lights up the slots after a tap on a card', async () => {
      const r = await inEngine(`${SETUP}
        ui.order(stage, ['5', '12'], () => {});
        stage.querySelector('.source-bin .card').click(); await frame();
        return { slots: lit('.slot'), tray: lit('.source-bin'), status: status() };`);
      assert.deepEqual(r, { slots: 2, tray: 0, status: 'Tik nu een vak aan.' });
    });

    test('lights up nothing and keeps nothing chosen after the answer', async () => {
      const r = await inEngine(`${SETUP}
        ui.sort(stage, { cards: [{ id: '1', html: '1' }], bins: [{ id: 'a', html: 'A' }], start: { 1: 'a' }, done() {}, fit: false });
        stage.querySelector('.bin .card').click(); await frame();
        const lightBefore = lit('.source-bin');
        stage.querySelector('.check-row button').click(); await frame();
        return { lightBefore, after: lit('.bin') + lit('.source-bin'), chosen: stage.querySelectorAll('.is-chosen').length, status: status() };`);
      assert.deepEqual(r, { lightBefore: 1, after: 0, chosen: 0, status: '' });
    });
  });

  describe('ui.fillIn', () => {
    const SETUP = `const stage = $('stage'); stage.replaceChildren();
      const fill = (options) => ui.fillIn(stage, { template: '{a} + {b}', cards: [{ id: '1', html: '1' }], done() {}, ...options });
      const status = () => stage.querySelector('.status').textContent;`;

    test('shows the slotLabels in an empty slot, without a change of size', async () => {
      const r = await inEngine(`${SETUP}
        fill({ slotLabels: { a: 'eerste', b: 'tweede getal van de som' } });
        const slots = [...stage.querySelectorAll('.fill-slot')];
        const label = (v) => getComputedStyle(v, '::before').content;
        const empty = { labels: slots.map(label), widths: slots.map((v) => Math.round(v.getBoundingClientRect().width)) };
        stage.replaceChildren();
        fill({});
        const without = [...stage.querySelectorAll('.fill-slot')].map((v) => Math.round(v.getBoundingClientRect().width));
        stage.replaceChildren();
        fill({ slotLabels: { a: 'eerste' }, start: { a: '1' } });
        const filled = getComputedStyle(stage.querySelector('.fill-slot'), '::before').content;
        return { empty, without, filled };`);
      assert.deepEqual(r.empty.labels, ['"eerste"', '"tweede getal van de som"']);
      assert.deepEqual(r.empty.widths, r.without, 'a label changes the size of a slot');
      assert.equal(r.filled, 'none');
    });

    test('lets the app choose the word of the status', async () => {
      const r = await inEngine(`${SETUP}
        const words = {};
        for (const [name, slotWord] of [['default', undefined], ['pair', ['gat', 'gaten']], ['one', 'plek']]) { stage.replaceChildren(); fill({ slotWord }); words[name] = status(); }
        stage.replaceChildren(); fill({ slotWord: ['gat', 'gaten'], start: { a: '1' } }); words.one_left = status();
        return words;`);
      assert.deepEqual(r, { default: 'Nog 2 vakken leeg', pair: 'Nog 2 gaten leeg', one: 'Nog 2 plek leeg', one_left: 'Nog 1 gat leeg' });
    });
  });
  describe('ui.tap', () => {
    /** The status and the state of the button after 0, 1, 2 ... taps. */
    const steps = (options, taps = 3) => inEngine(`
      const stage = $('stage'); stage.replaceChildren();
      ui.tap(stage, { pieces: ['a', 'b', 'c'].map((x) => ({ id: x, html: x })), done() {}, ...${JSON.stringify(options)} });
      const out = [];
      const read = () => out.push([stage.querySelector('.status').textContent, stage.querySelector('.check-row button').disabled]);
      read();
      for (let i = 0; i < ${taps}; i++) { stage.querySelectorAll('.piece')[i].click(); read(); }
      return out;`);

    test('counts neutrally, without count or unit', async () => {
      assert.deepEqual(await steps({}), [['Tik er minstens één aan', true], ['1 aangetikt', false], ['2 aangetikt', false], ['3 aangetikt', false]]);
    });

    test('counts "1 van 2" with count, and uses the unit of the app', async () => {
      assert.deepEqual(await steps({ count: 2, min: 1, unit: 'woorden' }, 3), [
        ['0 van 2 woorden aangetikt', true], ['1 van 2 woorden aangetikt', false], ['2 van 2 woorden aangetikt', false], ['3 van 2 woorden aangetikt', false],
      ]);
      assert.deepEqual((await steps({ unit: 'woorden' }, 2)).map((x) => x[0]), ['Tik er minstens één aan', '1 woorden aangetikt', '2 woorden aangetikt']);
    });

    test('takes count as the minimum if the app gives no min', async () => {
      assert.deepEqual(await steps({ count: 2 }, 2), [['Nog 2 aan te tikken', true], ['Nog 1 aan te tikken', true], ['2 van 2 aangetikt', false]]);
    });

    test('keeps the status next to the Check button, in one row, also when the status is long', async () => {
      const r = await inEngine(`
        const stage = $('stage'); stage.replaceChildren(); ui.task(stage, 'Taak');
        ui.tap(stage, { pieces: ['a', 'b', 'c'].map((x) => ({ id: x, html: x })), unit: 'getallen in de lijst', buttonIn: $('panel'), done() {} });
        const row = $('panel').querySelector('.check-row'), before = row.getBoundingClientRect().height;
        stage.querySelectorAll('.piece').forEach((p) => p.click());
        const button = row.querySelector('button').getBoundingClientRect(), status = row.querySelector('.status').getBoundingClientRect();
        return { before, after: row.getBoundingClientRect().height, sameRow: status.top < button.bottom, text: row.querySelector('.status').textContent };`, { size: [390, 670] });
      assert.equal(r.text, '3 getallen in de lijst aangetikt');
      assert.equal(r.sameRow, true, 'the status wraps under the button');
      assert.equal(r.after, r.before, 'the row changes height when the button comes');
    });

    test('gives the minimum when it is not one, and asks for one when only one can be chosen', async () => {
      assert.deepEqual((await steps({ min: 2 }, 2)).map((x) => x[0]), ['Tik er minstens 2 aan', 'Tik er minstens 2 aan', '2 aangetikt']);
      assert.deepEqual((await steps({ multiple: false }, 1)).map((x) => x[0]), ['Tik er één aan', '1 aangetikt']);
    });

    test('keeps the min of the app, also with count', async () => {
      assert.deepEqual(await steps({ count: 3, min: 2 }, 3), [['0 van 3 aangetikt', true], ['1 van 3 aangetikt', true], ['2 van 3 aangetikt', false], ['3 van 3 aangetikt', false]]);
    });
  });
});
