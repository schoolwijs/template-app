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
});
