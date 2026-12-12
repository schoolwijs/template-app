// Tests of swEndTitle in app/index.html: the title of the end screen must not praise a low score.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'index.html'), 'utf8');
const start = html.indexOf('function swEndTitle(');
const swEndTitle = new Function(`${html.slice(start, html.indexOf('\nasync function finish()', start))}\nreturn swEndTitle;`)();

test('a perfect score and a high score are praised', () => {
  assert.equal(swEndTitle(10, 10), 'Alles in één keer juist!');
  assert.equal(swEndTitle(8, 10), 'Goed gedaan!');
});

test('a middle score says that the learner is on the way', () => {
  assert.equal(swEndTitle(5, 10), 'Je bent op weg');
});

test('a low score does not praise', () => {
  assert.equal(swEndTitle(3, 10), 'Nog even blijven oefenen');
  assert.equal(swEndTitle(0, 10), 'Dit lukte nog niet');
});

test('no title of a low score has a word of praise', () => {
  for (let score = 0; score < 5; score++) assert.doesNotMatch(swEndTitle(score, 10), /goed|knap|mooi|proficiat|juist!/i);
});
