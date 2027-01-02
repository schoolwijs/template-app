// The guide (gids) in the hint (tip) after a mistake.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHROME, HAS_CHROME, inEngine } from './engine-helper.mjs';

test('the hint after a mistake is a <sw-guide>, and the copy that keeps its space too', { skip: HAS_CHROME ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, async () => {
  const r = await inEngine(`const copies = [...document.querySelectorAll('.hint-box.is-reserve')].map((el) => el.localName), item = state.current;
    await handleAnswer(item, EXERCISE.wrongAnswer(item)); const hint = $('panel').querySelector(':scope > .hint-box');
    return { copies, hint: hint.localName, text: hint.textContent.startsWith('Nog niet. Tip:') };`);
  assert.deepEqual(r, { copies: ['sw-guide', 'sw-guide'], hint: 'sw-guide', text: true });
});
