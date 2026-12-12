// Tests of swSpoken in app/index.html: how the read aloud says the signs of arithmetic (maal, gedeeld door).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'index.html'), 'utf8');
const start = html.indexOf('function swSpoken(');
const code = html.slice(start, html.indexOf('\nfunction swSpeak(', start));
const swSpoken = new Function(`${code}\nreturn swSpoken;`)();

test('× is said as maal, with or without spaces', () => {
  assert.equal(swSpoken('Hoeveel is 1 × 6?'), 'Hoeveel is 1 maal 6?');
  assert.equal(swSpoken('Hoeveel is 1×6?'), 'Hoeveel is 1 maal 6?');
});

test('x between numbers is said as maal, but not inside a word', () => {
  assert.equal(swSpoken('Hoeveel is 3x7?'), 'Hoeveel is 3 maal 7?');
  assert.equal(swSpoken('Hoeveel is 3 x 7?'), 'Hoeveel is 3 maal 7?');
  assert.equal(swSpoken('Een extra taxi van 5 euro'), 'Een extra taxi van 5 euro');
});

test('a : between numbers with spaces is said as gedeeld door, and ÷ too', () => {
  assert.equal(swSpoken('Hoeveel is 12 : 3?'), 'Hoeveel is 12 gedeeld door 3?');
  assert.equal(swSpoken('Hoeveel is 12 ÷ 3?'), 'Hoeveel is 12 gedeeld door 3?');
});

test('a time and a colon in a sentence stay as they are', () => {
  assert.equal(swSpoken('De les start om 10:30'), 'De les start om 10:30');
  assert.equal(swSpoken('Let op: lees goed'), 'Let op: lees goed');
});

test('the middle dot of the secundair is said as maal, between numbers and letters only', () => {
  assert.equal(swSpoken('Bereken 3 · 4'), 'Bereken 3 maal 4');
  assert.equal(swSpoken('Bereken a · b'), 'Bereken a maal b');
});

test('plus, min and is are said between numbers', () => {
  assert.equal(swSpoken('Hoeveel is 5 + 3?'), 'Hoeveel is 5 plus 3?');
  assert.equal(swSpoken('Hoeveel is 5 − 3?'), 'Hoeveel is 5 min 3?');
  assert.equal(swSpoken('Hoeveel is 5 - 3?'), 'Hoeveel is 5 min 3?');
  assert.equal(swSpoken('7 × 3 = 21'), '7 maal 3 is 21');
  assert.equal(swSpoken('Zoek het getal tussen 5-10'), 'Zoek het getal tussen 5-10');
});

test('another language is not changed', () => {
  assert.equal(swSpoken('Combien font 3 × 4 ?', 'fr-FR'), 'Combien font 3 × 4 ?');
});
