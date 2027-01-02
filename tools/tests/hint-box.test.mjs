// The guide (gids) in the hint (tip) after a mistake.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHROME, HAS_CHROME, inEngine } from './engine-helper.mjs';

const skip = HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)`;

test('the hint after a mistake is a <sw-guide>, and the copy that keeps its space too', { skip }, async () => {
  const r = await inEngine(`const copies = [...document.querySelectorAll('.hint-box.is-reserve')].map((el) => el.localName), item = state.current;
    await handleAnswer(item, EXERCISE.wrongAnswer(item)); const hint = $('panel').querySelector(':scope > .hint-box');
    return { copies, hint: hint.localName, text: hint.textContent.startsWith('Nog niet. Tip:') };`);
  assert.deepEqual(r, { copies: ['sw-guide', 'sw-guide'], hint: 'sw-guide', text: true });
});

// Else the space that the question keeps is too small, and the stage (beeld) jumps when the hint comes.
test('the copy of the hint stays as high as its text in a panel that is too low', { skip }, async () => {
  const r = await inEngine(`const copy = $('panel').querySelector(':scope > .hint-box.is-reserve'), height = () => Math.round(copy.getBoundingClientRect().height);
    const before = height(); $('panel').style.height = '3rem'; return { before, after: height() };`, { size: [768, 870] });
  assert.ok(r.before > 20, `${r.before} px`);
  assert.equal(r.after, r.before);
});
