// Tests of the sounds in the engine: an mp3 file of the app first, then a voice of the browser, otherwise the text.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHROME, HAS_CHROME, context, inEngine } from './engine-helper.mjs';

const SPEECH = { 'fr-FR': { "l'oiseau": 'aaa', 'le chat': 'bbb' } };
const VOICES = [{ lang: 'fr-FR', name: 'Robot' }];

/** The engine with these files and voices. `played` has the mp3 files and the texts that the browser speaks, in order. */
function withSpeech(code, { speech = SPEECH, voices = [], playError = null, sound = true, texts = null, query } = {}) {
  const fake = `<script>
    window.SW_SPEECH = ${JSON.stringify(speech)};
    window.played = [];
    ${sound ? '' : "document.documentElement.dataset.swSound = 'false';"}
    speechSynthesis.getVoices = () => ${JSON.stringify(voices)};
    speechSynthesis.speak = (u) => played.push('voice: ' + u.text);
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    HTMLMediaElement.prototype.play = function () { played.push(this.getAttribute('src')); return ${playError ? `Promise.reject(new DOMException('no', '${playError}'))` : 'Promise.resolve()'}; };
    HTMLMediaElement.prototype.pause = function () { played.push('pause'); };
  </script>`;
  return inEngine(code, {
    ctx: context({ preferences: { sound, reducedMotion: true, reading: 'default', readAloud: false } }),
    edit: (html) => html
      .replace(/<script src="\.\/speech\/speech\.js"><\/script>\n?/, '')
      .replace('<script type="module">', () => `${fake}<script type="module">`)
      .replace(/\n {2}spokenTexts: .*\n/, '\n')
      .replace('\nconst EXERCISE = {', () => `\nconst EXERCISE = {${texts ? `\n  spokenTexts: () => (${JSON.stringify(texts)}),` : ''}`),
    ...(query ? { query } : {}),
  });
}

const LISTEN = `const el = document.createElement('div'); document.body.append(el);`;

describe('the sounds of the engine', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  test('come from an mp3 file of the app, also when the browser has a voice', async () => {
    const r = await withSpeech(`return [ui.speak('le chat', 'fr-FR'), played];`, { voices: VOICES });
    assert.deepEqual(r, [true, ['./speech/bbb.mp3']]);
  });

  test('find the file for a curly apostrophe, a no-break space and another region of the language', async () => {
    const r = await withSpeech(`ui.speak('l’oiseau', 'fr-FR'); ui.speak('le\\u00a0chat ', 'fr-BE'); return played.filter((x) => x !== 'pause');`);
    assert.deepEqual(r, ['./speech/aaa.mp3', './speech/bbb.mp3']);
  });

  test('come from the voice of the browser for a text without a file', async () => {
    const r = await withSpeech(`return [ui.speak('le chien', 'fr-FR'), played];`, { voices: VOICES });
    assert.deepEqual(r, [true, ['voice: le chien']]);
  });

  test('come from the voice when the browser cannot play the file', async () => {
    const r = await withSpeech(`ui.speak('le chat', 'fr-FR'); await new Promise((ok) => setTimeout(ok)); return played;`, { voices: VOICES, playError: 'NotSupportedError' });
    assert.deepEqual(r, ['./speech/bbb.mp3', 'voice: le chat']);
  });

  test('wait for a tap when the browser does not allow a sound yet', async () => {
    const r = await withSpeech(`ui.speak('le chat', 'fr-FR'); await new Promise((ok) => setTimeout(ok)); return played;`, { voices: VOICES, playError: 'NotAllowedError' });
    assert.deepEqual(r, ['./speech/bbb.mp3']);
  });

  test('are allowed from the first tap on, also a sound that starts by itself', async () => {
    const r = await withSpeech(`document.body.click(); document.body.click(); ui.speak('le chat', 'fr-FR'); return played.filter((x) => x !== 'pause');`);
    assert.equal(r.length, 2);
    assert.match(r[0], /^data:audio\/wav/);
    assert.equal(r[1], './speech/bbb.mp3');
  });

  test('are also allowed from the first tap on when the browser refused a sound before it', async () => {
    const r = await withSpeech(`ui.speak('le chat', 'fr-FR'); document.body.click(); return played;`, { playError: 'NotAllowedError' });
    assert.equal(r.length, 2);
    assert.match(r[1], /^data:audio\/wav/);
  });

  test('stop when the next screen comes', async () => {
    const r = await withSpeech(`ui.speak('le chat', 'fr-FR'); cleanUp(); return played;`);
    assert.deepEqual(r, ['./speech/bbb.mp3', 'pause']);
  });

  test('do not start by themselves after the learner went on', async () => {
    const r = await withSpeech(`${LISTEN} ui.listen(el, 'le chat', { language: 'fr-FR' }); cleanUp(); await new Promise((ok) => setTimeout(ok, 400)); return played;`);
    assert.deepEqual(r, []);
  });

  test('can be asked for a language and for a text', async () => {
    const code = `return [ui.canSpeak('fr-FR'), ui.canSpeak('fr-FR', 'le chat'), ui.canSpeak('fr-FR', 'le chien'), ui.canSpeak('en-GB')];`;
    assert.deepEqual(await withSpeech(code), [true, true, false, false]);
    assert.deepEqual(await withSpeech(code, { voices: VOICES }), [true, true, true, false]);
    assert.deepEqual(await withSpeech(code, { voices: VOICES, sound: false }), [false, false, false, false]);
  });

  test('give a listening exercise a speaker button, or the text without a file and a voice', async () => {
    const code = `${LISTEN} return ['le chat', 'le chien'].map((t) => { const w = ui.listen(el, t, { language: 'fr-FR' }); return [Boolean(w.querySelector('button')), w.textContent.includes(t)]; });`;
    assert.deepEqual(await withSpeech(code), [[true, false], [false, true]]);
  });

  describe('for the checker', () => {
    const texts = { 'fr-FR': ['le chat', { text: 'le t-shirt', say: 'le tee-shirt' }] };

    test('are listed with their text, their spelling for the voice and their file', async () => {
      const r = await withSpeech(`return swSpokenList();`, { texts });
      assert.deepEqual(r, [
        { language: 'fr-FR', text: 'le chat', say: 'le chat', file: 'bbb' },
        { language: 'fr-FR', text: 'le t-shirt', say: 'le tee-shirt', file: null },
      ]);
    });

    test('give an error in a test mode for a text that is not in spokenTexts', async () => {
      const code = `${LISTEN} ui.listen(el, 'le chat', { language: 'fr-FR' }); ui.listen(el, 'le loup', { language: 'fr-FR' }); ui.listen(el, 'de wolf'); return errors;`;
      assert.deepEqual(await withSpeech(code, { texts }), ['Niet in spokenTexts(): "le loup" (fr-FR)']);
      assert.deepEqual(await withSpeech(code), []);
    });
  });
});
