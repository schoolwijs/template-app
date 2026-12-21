// Tests of tools/make_speech.mjs. A fake voice writes the text in the file, so the tests need no model and no network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { speechKey } from '../make_speech.mjs';
import { CHROME, HAS_CHROME } from './engine-helper.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A copy of the template app that says these texts, without mp3 files. */
function appThatSays(texts) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-make-speech-'));
  dirs.push(dir);
  const app = join(dir, 'app');
  cpSync(join(ROOT, 'app'), app, { recursive: true });
  rmSync(join(app, 'speech'), { recursive: true, force: true });
  say(app, texts);
  writeFileSync(join(dir, 'voice.mjs'), `import { readFileSync, writeFileSync } from 'node:fs';
    for (const job of JSON.parse(readFileSync(0, 'utf8'))) writeFileSync(job.out, [job.voice, job.speed, job.before + job.say + job.after].join(' | ') + (job.before || job.after ? ' | cut: ' + job.say : ''));`);
  return app;
}

function say(app, texts) {
  const path = join(app, 'index.html');
  const html = readFileSync(path, 'utf8').replace(/\n {2}spokenTexts: .*\n/, '\n');
  writeFileSync(path, html.replace('\nconst EXERCISE = {\n', () => `\nconst EXERCISE = {\n  spokenTexts: () => (${JSON.stringify(texts)}),\n`));
}

function makeSpeech(app) {
  const env = { ...process.env, SW_SPEECH_VOICE: join(dirname(app), 'voice.mjs') };
  const res = spawnSync(process.execPath, [join(ROOT, 'tools', 'make_speech.mjs'), app], { encoding: 'utf8', timeout: 60000, env });
  return { code: res.status, out: res.stdout + res.stderr };
}

/** What the fake voice said, per mp3 file. */
const sounds = (app) => readdirSync(join(app, 'speech')).filter((f) => f.endsWith('.mp3')).map((f) => readFileSync(join(app, 'speech', f), 'utf8')).sort();
/** window.SW_SPEECH of the app. */
const speech = (app) => JSON.parse(/window\.SW_SPEECH = ([\s\S]*);\n$/.exec(readFileSync(join(app, 'speech', 'speech.js'), 'utf8'))[1]);

test('the name of a file depends on the voice, the language, the speed and the text', () => {
  const chat = { voice: 'ff_siwis', language: 'fr-FR', speed: 0.9, say: 'le chat' };
  assert.match(speechKey(chat), /^[0-9a-f]{16}$/);
  assert.equal(speechKey(chat), speechKey({ ...chat }));
  const others = [{ voice: 'bf_emma' }, { language: 'fr-BE' }, { speed: 1 }, { say: 'le chien' }].map((change) => speechKey({ ...chat, ...change }));
  assert.equal(new Set([speechKey(chat), ...others]).size, 5);
});

describe('make_speech.mjs', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  test('makes a file for each text, and links the text to it', () => {
    const app = appThatSays({ 'fr-FR': ['le chat', { text: 'le t-shirt', say: 'le tee-shirt' }], 'en-GB': ['the cat'] });
    const { code, out } = makeSpeech(app);
    assert.equal(code, 0, out);
    assert.deepEqual(sounds(app), ['bf_emma | 0.9 | the cat', 'ff_siwis | 0.9 | le chat', 'ff_siwis | 0.9 | le tee-shirt']);
    const links = speech(app);
    assert.deepEqual(Object.keys(links['fr-FR']), ['le chat', 'le t-shirt']);
    assert.equal(readFileSync(join(app, 'speech', `${links['en-GB']['the cat']}.mp3`), 'utf8'), 'bf_emma | 0.9 | the cat');
  });

  test('names the source and the license of the voices', () => {
    const app = appThatSays({ 'fr-FR': ['le chat'] });
    makeSpeech(app);
    const license = readFileSync(join(app, 'speech', 'LICENTIES.txt'), 'utf8');
    assert.match(license, /Kokoro-82M.*Apache/s);
    assert.match(license, /SIWIS.*CC BY/s);
  });

  test('makes only the missing files, and removes the files of old texts', () => {
    const app = appThatSays({ 'fr-FR': ['le chat', 'le chien'] });
    makeSpeech(app);
    const kept = join(app, 'speech', `${speech(app)['fr-FR']['le chat']}.mp3`);
    writeFileSync(kept, 'not made again');
    say(app, { 'fr-FR': ['le chat', 'le loup'] });
    const { code, out } = makeSpeech(app);
    assert.equal(code, 0, out);
    assert.deepEqual(sounds(app), ['ff_siwis | 0.9 | le loup', 'not made again']);
    assert.match(out, /1 nieuw, 1 weg/);
  });

  test('lets the voice say a whole sentence, and keeps only the part between brackets', () => {
    const app = appThatSays({ 'fr-FR': [{ text: 'sept', say: 'Voici un mot français. [sept].' }, { text: '[un]', say: '[un' }] });
    const { code, out } = makeSpeech(app);
    assert.equal(code, 0, out);
    assert.deepEqual(sounds(app), ['ff_siwis | 0.9 | Voici un mot français. sept. | cut: sept', 'ff_siwis | 0.9 | [un']);
  });

  test('makes a page to listen to all texts, next to the app', () => {
    const app = appThatSays({ 'fr-FR': ['le chat', { text: 'le t-shirt', say: 'le tee-shirt' }] });
    makeSpeech(app);
    const page = readFileSync(join(dirname(app), 'luister.html'), 'utf8');
    for (const text of ['le chat', 'le t-shirt', 'le tee-shirt', `app/speech/${speech(app)['fr-FR']['le chat']}.mp3`]) assert.ok(page.includes(text), text);
  });

  test('refuses a language without a voice, and more files than Schoolwijs accepts', () => {
    const latin = appThatSays({ 'la': ['cattus'] });
    const { code, out } = makeSpeech(latin);
    assert.equal(code, 1);
    assert.match(out, /geen stem voor "la"/);
    const many = appThatSays({ 'fr-FR': Array.from({ length: 500 }, (_, i) => `mot ${i}`) });
    const refused = makeSpeech(many);
    assert.equal(refused.code, 1);
    assert.match(refused.out, /hoogstens 500 bestanden/);
    assert.equal(existsSync(join(many, 'speech')), false);
  });

  test('says when an app has no texts', () => {
    const { code, out } = makeSpeech(appThatSays({}));
    assert.equal(code, 1);
    assert.match(out, /spokenTexts\(\)/);
  });
});
