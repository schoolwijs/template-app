// theme.css of Schoolwijs with its fonts inside. The player (speler) gives it to each app, so the checker does that too: with other
// letters, a text has another width, and then each computer finds other problems.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ADDRESS = 'https://www.schoolwijs.be/_sdk/v1/';
const TRIES = 3;

async function download(name) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(ADDRESS + name, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (n === TRIES) throw e;
      await new Promise((ok) => setTimeout(ok, 500 * n));
    }
  }
}

async function read(name) {
  const own = process.env.SW_THEME;
  try {
    return await (own ? readFile(join(own, name)) : download(name));
  } catch (e) {
    throw new Error(`${own ? join(own, name) : ADDRESS + name} niet gevonden (${e.cause?.message ?? e.message}). Zonder internet zet je SW_THEME op een map met theme.css en fonts/`);
  }
}

const fontUrl = (data) => `url('data:font/woff2;base64,${data.toString('base64')}')`;

/**
 * The letters for dyslexia are Verdana, and Linux does not have it. So each computer uses the same free font (tools/fonts), which has
 * the widths of Verdana.
 */
async function wideLetters() {
  const rules = [['wide.woff2', '100 500'], ['wide-bold.woff2', '600 900']].map(async ([file, weights]) =>
    `@font-face { font-family: Verdana; font-weight: ${weights}; src: ${fontUrl(await readFile(join(import.meta.dirname, 'fonts', file)))}; }`);
  return (await Promise.all(rules)).join('\n');
}

/** The fonts are inside the text, because a page from disk cannot load them from an address. */
export async function themeCss() {
  const css = String(await read('theme.css'));
  const names = [...new Set([...css.matchAll(/url\('\.\/(fonts\/[^']+)'\)/g)].map(([, name]) => name))];
  if (names.length === 0) throw new Error('theme.css van Schoolwijs heeft geen lettertypes meer op de verwachte plaats (tools/theme.mjs)');
  const fonts = await Promise.all(names.map(async (name) => [name, fontUrl(await read(name))]));
  return `${fonts.reduce((all, [name, url]) => all.replaceAll(`url('./${name}')`, url), css)}\n${await wideLetters()}`;
}
