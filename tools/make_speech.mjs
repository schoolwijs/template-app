#!/usr/bin/env node
// Make the mp3 files for the fixed texts of an app, with the voices of Kokoro (Node ≥ 22 and Chrome).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HELP = `Maak de mp3-bestanden voor de vaste teksten van een app, met de stemmen van Kokoro.

Gebruik:
    node tools/make_speech.mjs <app-map> [meer app-mappen…]

De teksten komen uit EXERCISE.spokenTexts() in index.html. Daar staat per taal een lijst:
    spokenTexts: () => ({ 'fr-FR': ['le chat', { text: 'le t-shirt', say: 'le tee-shirt' }] })
say is wat de stem zegt in plaats van text, voor een woord dat fout klinkt. Op het scherm staat text.
    { text: 'le lit', say: 'le lit.' }                          een punt helpt vaak bij een kort woord
    { text: 'sept', say: 'Voici un mot français. [sept].' }     de stem zegt de zin, en enkel sept komt in de mp3

Wat het doet:
  - in <app-map>/speech/ komt een mp3 voor elke tekst die er nog geen heeft. Een mp3 zonder tekst gaat weg;
  - speech/speech.js koppelt elke tekst aan zijn mp3. Laad het in index.html, voor het script van de app:
    <script src="./speech/speech.js"></script>
  - speech/LICENTIES.txt noemt de bron van de stemmen;
  - luister.html, naast <app-map>, laat je alle teksten beluisteren. Bewaar de pagina mee in de repository.

De eerste keer haalt de tool de stemmen van Kokoro en hun pakketten op. Samen nemen ze ongeveer 650 MB in op je schijf.`;

const MODEL = 'kokoro-82m-v1.0';
const SPEED = 0.9; // as the voice of the browser in the engine
/** The voice per language, the best one of Kokoro. Dutch has none: it keeps the voice of the browser. */
const VOICES = { fr: 'ff_siwis', en: 'bf_emma' };
const MAX_FILES = 500; // BUNDLE_LIMITS of Schoolwijs
const TOOLS = dirname(fileURLToPath(import.meta.url));
const VOICE = join(TOOLS, 'voice');

const LICENSES = `Stemmen in deze map
===================

De mp3-bestanden zijn gemaakt met Kokoro-82M (https://huggingface.co/hexgrad/Kokoro-82M).
Licentie: Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0).

De Franse stem is getraind met The SIWIS French Speech Synthesis Database, van Junichi Yamagishi, Pierre-Edouard Honnet,
Philip Garner en Alexandros Lazaridis (2017), University of Edinburgh, https://doi.org/10.7488/ds/1705.
Licentie: Creative Commons Attribution 4.0, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
`;

/** The name of an mp3 file. Schoolwijs will use the same key for its own sounds, so a change here makes all files new. */
export const speechKey = ({ voice, language, speed, say }) => createHash('sha256').update([MODEL, voice, language, speed, say].join('|')).digest('hex').slice(0, 16);

class Stop extends Error {}

/** The ids of the variants, or [null] for a bundle without variants. */
function variantsOf(app) {
  const { variants = [] } = JSON.parse(readFileSync(join(app, 'schoolwijs.json'), 'utf8'));
  return variants.length ? variants.map((variant) => variant.id) : [null];
}

/** EXERCISE.spokenTexts() of an app, read in Chrome. All variants together, each text once. */
function spokenTexts(app) {
  const texts = new Map();
  for (const variant of variantsOf(app)) {
    const query = ['scherm=start', variant && `variant=${encodeURIComponent(variant)}`].filter(Boolean).join('&');
    const res = spawnSync(process.execPath, [join(TOOLS, 'browser_check.mjs'), '--teksten', join(app, 'index.html'), query], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const data = JSON.parse(res.stdout || '{}');
    if (!data.spoken) throw new Stop(`de teksten zijn niet te lezen: ${data.error ?? res.stderr.slice(-300)}`);
    for (const x of data.spoken) texts.set(`${x.language}|${x.text}`, x);
  }
  return [...texts.values()];
}

/** Each text with its voice and the key of its file. */
function withVoice({ language, text, say }) {
  const voice = VOICES[language.slice(0, 2).toLowerCase()];
  if (!voice) throw new Stop(`er is geen stem voor "${language}", enkel voor ${Object.keys(VOICES).join(' en ')}`);
  return { language, text, say, voice, speed: SPEED, key: speechKey({ voice, language, speed: SPEED, say }) };
}

/** What the voice says: the text, or a sentence around it. Only the part between brackets comes in the mp3. */
function sentence(say) {
  const [, before, text, after] = /^([^[\]]*)\[([^[\]]+)\]([^[\]]*)$/.exec(say) ?? [null, '', say, ''];
  return { before, say: text, after };
}

/** The packages of the voice. npm writes .package-lock.json last, so an install that stopped halfway starts again. */
function installVoice() {
  if (existsSync(join(VOICE, 'node_modules', '.package-lock.json'))) return;
  console.error('  pakketten van de stem ophalen…');
  const res = spawnSync('npm ci --ignore-scripts --no-fund --no-audit --loglevel=error', { cwd: VOICE, shell: true, stdio: ['ignore', 'ignore', 'inherit'] });
  if (res.status !== 0) throw new Stop('npm kon de pakketten van de stem niet installeren');
}

function sayAll(jobs) {
  const own = process.env.SW_SPEECH_VOICE; // another script that makes the files: the fake voice of the tests
  if (!own) installVoice();
  const res = spawnSync(process.execPath, [own ?? join(VOICE, 'voice.mjs')], { input: JSON.stringify(jobs), stdio: ['pipe', 'inherit', 'inherit'] });
  if (res.status !== 0) throw new Stop('de stem maakte niet alle bestanden. Start opnieuw: wat klaar is, blijft staan');
}

const filesIn = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length : 0);

/** window.SW_SPEECH: per language, the text on the screen and the name of its file. */
function links(texts) {
  const out = {};
  for (const { language, text, key } of texts) (out[language] ??= {})[text] = key;
  return out;
}

const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function listenPage(app, texts) {
  const rows = texts.map(({ language, text, say, key }, i) => `<tr><td><button type="button" data-sound="${basename(app)}/speech/${key}.mp3">▶ ${i + 1}</button></td>
<td lang="${language}">${escape(text)}</td><td lang="${language}">${say === text ? '' : escape(say)}</td><td><label><input type="checkbox" data-text="${escape(text)}"> klinkt fout</label></td></tr>`);
  return `<!doctype html>
<html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Luister: ${escape(basename(dirname(app)))}</title>
<style>body { font: 1rem/1.5 system-ui; max-width: 60rem; margin: 1rem auto; padding: 0 1rem 8rem; } table { border-collapse: collapse; width: 100%; } td, th { padding: .3rem .6rem; border-bottom: 1px solid #ddd; text-align: left; }
tr.now { background: #fff3c4; } footer { position: fixed; inset: auto 0 0; background: #fff; border-top: 1px solid #ccc; padding: .6rem 1rem; } textarea { width: 100%; box-sizing: border-box; }</style>
<h1>${escape(basename(dirname(app)))}: ${texts.length} teksten</h1>
<p>Vink aan wat fout klinkt, en geef die teksten in <code>spokenTexts()</code> een <code>say</code>: wat de stem zegt in plaats van de tekst.</p>
<p><button type="button" id="all">▶ Speel alles</button> <button type="button" id="stop">■ Stop</button></p>
<table><thead><tr><th></th><th>Op het scherm</th><th>Voor de stem</th><th></th></tr></thead><tbody>
${rows.join('\n')}
</tbody></table>
<footer><label>Klinkt fout: <textarea id="wrong" rows="2" readonly></textarea></label></footer>
<script>
const buttons = [...document.querySelectorAll('[data-sound]')], audio = new Audio();
let all = false;
function play(i) {
  document.querySelector('.now')?.classList.remove('now');
  if (!buttons[i]) return;
  const row = buttons[i].closest('tr');
  row.classList.add('now'); row.scrollIntoView({ block: 'center' });
  audio.src = buttons[i].dataset.sound; audio.play();
  audio.onended = () => { if (all) setTimeout(() => { if (all) play(i + 1); }, 350); };
}
buttons.forEach((b, i) => b.addEventListener('click', () => { all = false; play(i); }));
document.getElementById('all').addEventListener('click', () => { all = true; play(0); });
document.getElementById('stop').addEventListener('click', () => { all = false; audio.pause(); });
document.addEventListener('change', () => { document.getElementById('wrong').value = [...document.querySelectorAll('[data-text]:checked')].map((x) => x.dataset.text).join('\\n'); });
</script></html>
`;
}

function makeSpeech(app) {
  if (!existsSync(join(app, 'schoolwijs.json'))) throw new Stop('er staat geen schoolwijs.json in die map');
  const texts = spokenTexts(app).map(withVoice);
  if (!texts.length) throw new Stop('de app geeft geen teksten in EXERCISE.spokenTexts()');
  const keys = new Set(texts.map((x) => x.key));
  const dir = join(app, 'speech');
  const files = filesIn(app) - filesIn(dir) + keys.size + 2;
  if (files > MAX_FILES) throw new Stop(`de app zou ${files} bestanden hebben, en Schoolwijs neemt hoogstens ${MAX_FILES} bestanden aan. Geef minder teksten`);

  mkdirSync(dir, { recursive: true });
  const old = readdirSync(dir).filter((f) => f.endsWith('.mp3') && !keys.has(basename(f, '.mp3')));
  const missing = [...new Map(texts.map((x) => [x.key, x])).values()].filter((x) => !existsSync(join(dir, `${x.key}.mp3`)));
  if (missing.length) sayAll(missing.map(({ key, voice, speed, say }) => ({ voice, speed, ...sentence(say), out: join(dir, `${key}.mp3`) })));
  for (const f of old) rmSync(join(dir, f));
  writeFileSync(join(dir, 'speech.js'), `// Made by tools/make_speech.mjs. Do not change it by hand.\nwindow.SW_SPEECH = ${JSON.stringify(links(texts), null, 1)};\n`);
  writeFileSync(join(dir, 'LICENTIES.txt'), LICENSES);
  const page = join(dirname(app), 'luister.html');
  writeFileSync(page, listenPage(app, texts));
  const loaded = readFileSync(join(app, 'index.html'), 'utf8').includes('src="./speech/speech.js"');
  return `✓ ${app}: ${texts.length} teksten, ${missing.length} nieuw, ${old.length} weg. Luister: ${page}`
    + (loaded ? '' : '\n  ! index.html laadt speech.js nog niet. Zet voor het script van de app: <script src="./speech/speech.js"></script>');
}

function main(apps) {
  if (!apps.length || apps.some((x) => x === '-h' || x === '--help')) {
    console.log(HELP);
    return apps.length ? 0 : 2;
  }
  let failed = 0;
  for (const app of apps.map((x) => resolve(x))) {
    try {
      console.log(makeSpeech(app));
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      console.log(`✗ ${app}: ${e.message}`);
      failed++;
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
