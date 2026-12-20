// The voices of Kokoro: says texts and writes an mp3 file for each. make_speech.mjs starts this script.
//
// Reads a JSON list of {voice, speed, before, say, after, out} from stdin. The voice says before + say + after, and only
// the sound of say comes in the file: the voice is weak in a text of one short word.
//
// The packages of package.json are loaded in speaker(), so the tests of the functions above it run without them.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

export const RATE = 24000;
const STEP = 600; // the model gives the duration of each letter in steps of 600 samples
const LOUDNESS = 0.1; // RMS of the voice: short words and long sentences sound equally loud
const PEAK = 0.95;

/** The export of Kokoro-82M v1.0 that also gives the durations. cutOut() needs them. */
const SOURCE = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/dd4401a9add81ac692d20e240d22ec9dda82cc29/';
const FILES = {
  'onnx/model.onnx': '651ea8291843a92276a4a003581a215cb07d15e47dde6fcfb1b768f9a1682054',
  'tokenizer.json': '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34',
  'voices/ff_siwis.bin': 'a35f5675ad08948e326ae75fd0ea16ba5d0042e4f76b5f3d1df77d0a48c54861',
  'voices/bf_emma.bin': '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73',
};
const CACHE = join(homedir(), '.cache', 'schoolwijs', 'kokoro-82m-v1.0');

/** The language for espeak. The first letter of a voice is its language in Kokoro. */
const LANGUAGES = { f: 'fr-fr', b: 'en-gb-x-rp' };

const LETTERS = [[/\([a-z-]+\)/g, ''], [/dʒ/g, 'ʤ'], [/tʃ/g, 'ʧ'], [/dz/g, 'ʣ'], [/ts/g, 'ʦ']];
/**
 * Kokoro learned English with one letter for each diphthong, and with the modern British sound at the end of happy. espeak
 * joins I am in one word, and then the voice says I'm.
 */
const ENGLISH_LETTERS = [[/(?<=^|\s)aɪ_+(?=ˈ?[ɐæ]_m(\s|$))/g, 'aɪ '], [/(?<=_)ɪ(?=\s|$)/g, 'i'], [/aɪ/g, 'I'], [/aʊ/g, 'W'], [/eɪ/g, 'A'], [/ɔɪ/g, 'Y'], [/əʊ/g, 'Q'], [/eə/g, 'ɛː'], [/iə/g, 'ɪə'], [/æ/g, 'a'], [/ɐ/g, 'ə'], [/r/g, 'ɹ']];

/** The output of espeak in the letters that Kokoro knows. espeak puts _ between two sounds: t_ʃ is two sounds, tʃ is one. */
export function kokoroLetters(ipa, language) {
  const letters = language.startsWith('en') ? [...LETTERS, ...ENGLISH_LETTERS] : LETTERS;
  return letters.reduce((text, [from, to]) => text.replace(from, to), ipa).replace(/[_-]/g, '').replace(/\s+/g, ' ').trim();
}

/** The letters of a text, with its punctuation. `speak` gives the letters of a part without punctuation. */
export function phonemes(text, speak) {
  return text.replace(/«/g, '“').replace(/»/g, '”').split(/(\s*[;:,.!?¡¿—…"“”()]+\s*)/)
    .map((part, i) => (i % 2 ? part.replace(/\s+/g, ' ') : part.trim() && speak(part))).join('').trim();
}

/** The place of a word in the letters of its sentence, the nearest to `near`, or -1. */
export function wordIn(sentence, word, near) {
  let best = -1;
  for (let i = sentence.indexOf(word); i >= 0; i = sentence.indexOf(word, i + 1)) if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i;
  return best;
}

/** The sound of `length` letters from `start`. The first of `steps` is the start of the sentence, before its first letter. */
export function cutOut(sound, steps, start, length) {
  const until = (n) => steps.slice(0, n + 1).reduce((sum, step) => sum + step * STEP, 0);
  const word = sound.slice(Math.max(0, until(start) - 0.03 * RATE), until(start + length) + 0.06 * RATE);
  const fade = RATE / 100;
  for (let i = 0; i < fade; i++) {
    word[i] *= i / (fade - 1);
    word[word.length - 1 - i] *= i / (fade - 1);
  }
  return word;
}

const peak = (sound) => sound.reduce((top, x) => Math.max(top, Math.abs(x)), 0);

/** Cuts the silence at both ends, gives each sound the same loudness, and adds a short rest, so no player cuts off the first sound. */
export function finish(sound) {
  const top = peak(sound), above = (level) => (x) => Math.abs(x) > level * top;
  const part = sound.slice(Math.max(0, sound.findIndex(above(0.01)) - RATE / 50), sound.findLastIndex(above(0.01)) + RATE / 20);
  const voice = part.filter(above(0.05));
  const gain = Math.min(LOUDNESS / Math.sqrt(voice.reduce((sum, x) => sum + x * x, 0) / voice.length), PEAK / top);
  const out = new Float32Array(RATE / 20 + part.length + RATE / 8);
  out.set(part.map((x) => x * gain), RATE / 20);
  return out;
}

const hashOf = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** The files of the model. Downloads them the first time. */
async function modelFiles() {
  for (const [name, hash] of Object.entries(FILES)) {
    const path = join(CACHE, name);
    if (existsSync(path)) continue;
    console.error(`  ${name} ophalen…`);
    mkdirSync(dirname(path), { recursive: true });
    const res = await fetch(SOURCE + name);
    if (!res.ok) throw new Error(`${name} is niet op te halen: ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${path}.part`));
    if (hashOf(`${path}.part`) !== hash) throw new Error(`${name} is niet het bestand dat we verwachten`);
    renameSync(`${path}.part`, path);
  }
  return (name) => readFileSync(join(CACHE, name));
}

/** The letters of a text in a language, from espeak. */
async function espeak() {
  const { default: load } = await import('@echogarden/espeak-ng-emscripten');
  const wasm = await load(), worker = new wasm.eSpeakNGWorker();
  return (text, language) => {
    worker.set_voice(language, language);
    const memory = wasm.HEAPU8, start = worker.convert_to_phonemes(text, true).ptr;
    return kokoroLetters(Buffer.from(memory.subarray(start, memory.indexOf(0, start))).toString(), language);
  };
}

async function speaker() {
  const { InferenceSession, Tensor } = await import('onnxruntime-node');
  const file = await modelFiles(), speak = await espeak();
  const { vocab } = JSON.parse(file('tokenizer.json')).model;
  const model = await InferenceSession.create(join(CACHE, 'onnx/model.onnx'));
  const styles = {};

  async function run(letters, { voice, speed }) {
    const style = styles[voice] ??= new Float32Array(new Uint8Array(file(`voices/${voice}.bin`)).buffer);
    const ids = [0, ...[...letters].map((letter) => vocab[letter]), 0];
    const { waveform, durations } = await model.run({
      input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      style: new Tensor('float32', style.slice(256 * (letters.length - 1), 256 * letters.length), [1, 256]), // a voice has a style per length
      speed: new Tensor('float32', Float32Array.of(speed), [1]),
    });
    return { sound: waveform.data, steps: Array.from(durations.data, (x) => Math.max(1, Math.round(x))) };
  }

  return async function say(job) {
    const lettersOf = (text) => [...phonemes(text, (part) => speak(part, LANGUAGES[job.voice[0]]))].filter((letter) => letter in vocab).join('');
    const word = lettersOf(job.say), sentence = lettersOf(job.before + job.say + job.after);
    if (sentence.length > 510) throw new Error(`"${job.say}" is te lang voor de stem`);
    const { sound, steps } = await run(sentence, job);
    if (sentence === word) return finish(sound);
    const start = wordIn(sentence, word, lettersOf(job.before).length);
    if (start < 0) throw new Error(`"${job.say}" klinkt anders in "${job.before}[…]${job.after}". Kies een andere zin.`);
    return finish(cutOut(sound, steps, start, word.length));
  };
}

async function main() {
  const jobs = JSON.parse(readFileSync(0, 'utf8'));
  const { createMp3Encoder } = await import('wasm-media-encoders');
  const say = await speaker(), mp3 = await createMp3Encoder();
  for (const [i, job] of jobs.entries()) {
    mp3.configure({ sampleRate: RATE, channels: 1, vbrQuality: 4 });
    const sound = await say(job);
    writeFileSync(job.out, Buffer.concat([Buffer.from(mp3.encode([sound])), Buffer.from(mp3.finalize())]));
    console.error(`  ${i + 1}/${jobs.length} ${job.say}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (e) {
    console.error(`  ${e.message}`);
    process.exitCode = 1;
  }
}
