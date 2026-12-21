// The app works in Safari 15.4, as `llms.md` of schoolwijs/platform asks. A SyntaxError stops the whole script there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'index.html'), 'utf8');

test('app/index.html has no lookbehind, which Safari before iOS 16.4 refuses', () => {
  const lines = html.split('\n').flatMap((line, i) => (/\(\?<[=!]/.test(line) ? [`${i + 1}: ${line.trim()}`] : []));
  assert.deepEqual(lines, []);
});
