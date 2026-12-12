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
  describe('the task on the stage', () => {
    test('stretches only the element right after the task, not one deeper in the stage', async () => {
      const r = await inEngine(`
        $('stage').innerHTML = '<p class="task">Taak</p><div id="direct">a</div><section><p class="task">Diep</p><div id="deep">b</div></section>';
        const grow = (id) => getComputedStyle(document.getElementById(id)).flexGrow;
        return { direct: grow('direct'), deep: grow('deep') };`);
      assert.deepEqual(r, { direct: '1', deep: '0' });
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
});
