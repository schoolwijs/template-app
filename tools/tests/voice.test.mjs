// Tests of tools/voice/voice.mjs: everything around the model. They need no npm packages, no model and no network.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cutOut, finish, kokoroLetters, phonemes, RATE, wordIn } from '../voice/voice.mjs';

const tone = (seconds, level) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => level * Math.sin(i / 10));
const silence = (seconds) => new Float32Array(Math.round(seconds * RATE));
const join = (...parts) => Float32Array.from(parts.flatMap((part) => [...part]));
const peak = (sound) => sound.reduce((top, x) => Math.max(top, Math.abs(x)), 0);

describe('kokoroLetters: the sounds of espeak in the letters of Kokoro', () => {
  test('writes a sound of two signs as one letter', () => {
    assert.equal(kokoroLetters('dʒ_ˈɔ_b', 'fr-fr'), 'ʤˈɔb');
    assert.equal(kokoroLetters('w_ˈɒ_tʃ d_ˈeɪ', 'en-gb-x-rp'), 'wˈɒʧ dˈA');
  });

  test('keeps two sounds that stand next to each other apart', () => {
    assert.equal(kokoroLetters('a_d_ʒ_ɛ', 'fr-fr'), 'adʒɛ');
  });

  test('removes the signs that Kokoro does not know', () => {
    assert.equal(kokoroLetters('l_ə- ʃ_ˈa', 'fr-fr'), 'lə ʃˈa');
    assert.equal(kokoroLetters('(en)dʒ_ˈɒ_b(fr)', 'fr-fr'), 'ʤˈɒb');
  });

  test('keeps I am as two words, so it does not sound as I\'m', () => {
    assert.equal(kokoroLetters('aɪ_ɐ_m ɡ_ˌəʊ_ɪ_ŋ', 'en-gb-x-rp'), 'I əm ɡˌQɪŋ');
    assert.equal(kokoroLetters('aɪ__ˈæ_m', 'en-gb-x-rp'), 'I ˈam');
  });

  test('says an English word that ends in -y as the British voice does', () => {
    assert.equal(kokoroLetters('h_ˈæ_p_ɪ', 'en-gb-x-rp'), 'hˈapi');
    assert.equal(kokoroLetters('b_ˈɔɪ', 'en-gb-x-rp'), 'bˈY');
    assert.equal(kokoroLetters('s_ˈɪ_t', 'en-gb-x-rp'), 'sˈɪt');
  });
});

test('phonemes: keeps the punctuation, because the voice uses it for the melody', () => {
  const parts = [];
  const speak = (part) => { parts.push(part); return part.toUpperCase(); };
  assert.equal(phonemes('Bonjour, «ça va» ?', speak), 'BONJOUR, “ÇA VA” ?');
  assert.deepEqual(parts, ['Bonjour', 'ça va']);
});

test('wordIn: finds the word nearest to its place in the sentence', () => {
  assert.equal(wordIn('œ̃ ʃa e œ̃ ʃa', 'ʃa', 0), 3);
  assert.equal(wordIn('œ̃ ʃa e œ̃ ʃa', 'ʃa', 9), 11);
  assert.equal(wordIn('œ̃ ʃa', 'ʃjɛ̃', 0), -1);
});

test('cutOut: keeps the word, with a soft start and end', () => {
  // The start sign, two sounds before, the word of two sounds, one sound after, and the end sign. A step is 600 samples.
  const steps = [10, 20, 20, 20, 20, 20, 10];
  const before = new Float32Array(50 * 600).fill(0.1), word = new Float32Array(40 * 600).fill(0.5), after = new Float32Array(30 * 600).fill(0.1);
  const sound = cutOut(join(before, word, after), steps, 2, 2);
  assert.equal(sound.length, Math.round((0.03 + 0.06) * RATE) + 40 * 600);
  assert.equal(sound[0], 0);
  assert.equal(sound.at(-1), 0);
  assert.equal(sound.filter((x) => x === 0.5).length, word.length);
});

describe('finish', () => {
  test('cuts the silence at both ends, and leaves a short rest', () => {
    const sound = finish(join(silence(1), tone(0.5, 0.3), silence(2)));
    assert.ok(Math.abs(sound.length / RATE - (0.05 + 0.02 + 0.5 + 0.05 + 0.125)) < 0.01, `${sound.length / RATE} s`);
    assert.equal(peak(sound.subarray(0, RATE / 20)), 0);
    assert.equal(peak(sound.subarray(-RATE / 8)), 0);
  });

  test('makes a soft and a loud sound equally loud, and never too loud', () => {
    assert.ok(Math.abs(peak(finish(tone(1, 0.02))) - peak(finish(tone(1, 0.9)))) < 0.001);
    const click = tone(1, 0.01);
    click[RATE / 2] = 1;
    assert.ok(peak(finish(click)) <= 0.951);
  });
});
