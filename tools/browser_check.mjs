// Browser test for one hero app through the Chrome DevTools protocol (no dependencies, Node ≥ 22).
// Usage:
//   node browser_check.mjs <path/to/index.html> <output folder> [--items <file>]
//     the full test (check_app.mjs calls it like this); --items: one item id per line
//   node browser_check.mjs --foto <path/to/index.html> "<query>" <device|BxH> <out.png>
//     for example --foto app/index.html "scherm=vraag&vaardigheid=getallenas&niveau=3" gsm /tmp/x.png
//     klik=<css-selector> in the query (repeatable) then clicks those elements, in order,
//     with real mouse events, and waits briefly each time: for example "scherm=vraag&vaardigheid=x&klik=.card&klik=.bin"
//   node browser_check.mjs --fotos <path/to/index.html> <list>
//     one line per screenshot: query<TAB>device<TAB>out.png (empty lines and lines with # are skipped), in one Chrome
//   node browser_check.mjs --teksten <path/to/index.html> "<query>"
//     the texts of EXERCISE.spokenTexts(), with their mp3 file
// Devices: digibord, chromebook, ipad-liggend, ipad-staand, gsm (exact viewport through Emulation, also 390 px).
// Writes JSON to stdout.
//
// One Chrome per call, with SW_PARALLEL workers at the same time (default 4). More workers, or one Chrome for more calls, is not
// faster: the workers then wait for the main process of Chrome. Each worker has its own
// browser context; before each measurement it loads the page again, after about:blank and with empty storage.
// SW_QUERY goes with every page, for example 'lees=large&instelling.stroom=b'.
// The app gets theme.css of Schoolwijs with its fonts, as in the player (theme.mjs). SW_THEME=<folder> gives another one.
// SW_MODE=classroom (digibord) opens the app as Schoolwijs does on the classroom screen, and tests on that screen only.
//
// Per device and per ?scherm=start|voorbeeld|vraag|juist|feedback|uitleg (juist: after a correct answer, the short confirmation
// or, with read, the feedback; feedback: after a first mistake; with a hint, this is the
// second chance, the question again with the hint and the previous answer, and the messages call it "tweede kans"):
//   - ready (data-sw-shot-ready), JS errors (exceptions + console.error), overflow of the page
//   - clipped: visible text, buttons, cards and bins that fall outside the screen or outside a
//     parent with overflow:hidden (that gives no scroll bar, but you cannot see it)
//   - covered: a tappable element (button, card, bin …) that falls outside its container or covers another tappable element
//   - clipped also has the text of a drawing (svg) that falls outside it, and smallText the letters under 8 px in a drawing
//   - hiddenIds: an id that is twice in the page, with the first one hidden: a color or pattern that uses it (url(#id)) then disappears
//   - layoutErrors: rules of the layout (data-layout): gestapeld = stage ≥ 28 % of the height, podium = stage and panel
//     do not overlap; naast and other layouts: no extra rules
// Then a tap on Start, because the other screens open without the start screen, ?scherm=automatisch (the whole series) and screenshots.
// Matrix: every skill (vaardigheid) × level × voorbeeld|vraag|juist|feedback (second chance)|uitleg (from data-sw-matrix of the engine),
// each screen loaded on each of the 5 devices (the engine fits the letters when the question shows, as a learner sees it).
// Items (--items): each item as vraag, juist, feedback and uitleg, in the same way.
// In the matrix, the stage (#stage: x, y, width, height) and the root font size must stay the same between vraag, juist, feedback
// (the second chance) and uitleg of one question: more than 2 px or any other root font size is a problem. voorbeeld is not compared.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { themeCss } from './theme.mjs';

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// Extra parameters for every page, for example SW_QUERY='lees=large' (reading preference large) or 'geluid=uit'
const EXTRA = (process.env.SW_QUERY || '').replace(/^[?&]/, '');
const PARALLEL = Math.max(1, Math.min(16, Number(process.env.SW_PARALLEL) || 4));
// On a Mac, the graphics card draws: a 3D app is then 2.5 times faster. Elsewhere, such as in CI, Chrome draws without a GPU process:
// 5 to 8 times less CPU than SwiftShader for everything. WebGL (three.js) keeps working there, through SwiftShader.
const GPU = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--disable-gpu'];
const ALL_DEVICES = [
  [1920, 870, 'digibord'], [1366, 550, 'chromebook'], [1024, 610, 'ipad-liggend'], [768, 870, 'ipad-staand'], [390, 670, 'gsm'],
];
const MODE = process.env.SW_MODE || null;
const DEVICES = MODE === 'classroom' ? ALL_DEVICES.filter(([, , name]) => name === 'digibord') : ALL_DEVICES;
const BASE_DEVICE = DEVICES.find(([, , name]) => name === 'chromebook') ?? DEVICES[0]; // the first measurement of each screen
const SHOTS = ['start', 'voorbeeld', 'vraag', 'juist', 'feedback', 'uitleg'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const START = Date.now();
let BUDGET = 520000; // the matrix stops after 520 s (+ 20 s per item)

// Runs before the app: window.Schoolwijs with a context in MODE. The answers go to window.__swLog, as with the stub of the app.
const FAKE_SDK = `(() => {
  const memory = new Map(), empty = { xp: 0, total: 0, capped: false };
  const report = (m, p) => { (window.__swLog ??= []).push({ m, p }); };
  let n = 0, correct = 0;
  const sw = {
    context: {
      protocol: 1, app: { id: 'check', version: '0', title: document.title }, mode: ${JSON.stringify(MODE)},
      variant: new URLSearchParams(location.search).get('variant'), locale: 'nl-BE', learner: null, assignment: null, request: null, class: null, subject: null,
      settings: {}, preferences: { sound: true, reducedMotion: false, reading: 'default', readAloud: false },
    },
    ready: () => report('ready'), progress: (d, t) => report('progress', { d, t }), exit: () => report('exit'),
    on: () => () => {},
    complete: async (c) => { report('complete', c); return { reward: empty, summary: { answered: n, correct, score: c?.score ?? null, max: c?.max ?? null, xp: 0 } }; },
    evidence: {
      answer: async (a) => { n++; if (a.correct || a.score === 1) correct++; report('answer', a); return { reward: empty }; },
      milestone: async (id) => { report('milestone', id); return { reward: empty, first: true }; },
    },
    storage: { get: async (k) => memory.get(k) ?? null, set: async (k, v) => void memory.set(k, v), remove: async (k) => void memory.delete(k), keys: async () => [...memory.keys()] },
    print: { pdf: async () => report('print.pdf') },
  };
  window.Schoolwijs = { connect: async () => sw };
})()`;

// Runs in the page: measures overflow, clipped and covered elements.
const MEASURE = `(() => {
  const d = document.documentElement;
  const W = innerWidth, H = innerHeight, T = 2;
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // text without .sr-only (a pill has the text twice: visible and for screen readers)
  const text = (el) => {
    if (el.closest('.sr-only')) return el.textContent;
    let t = '';
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement.closest('.sr-only')) t += n.data;
    return t;
  };
  const name = (el) => {
    const t = (text(el) || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '') + (t ? ' "' + t + '"' : '');
  };
  const clips = (s) => /(hidden|clip|auto|scroll)/.test(s.overflow + s.overflowX + s.overflowY);
  const outside = (r, q) => r.bottom > q.bottom + T || r.right > q.right + T || r.top < q.top - T || r.left < q.left - T;
  const sel = 'main button, main input, main select, main textarea, main h1, main h2, main h3, main p, main li, main label, main .feedback, main [role=button], main td, main th, main :is(.card, .bin, .slot, .fill-slot, .fill-card, .step-number, .step-button, .slider input)';
  const clipped = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!visible(el) || el.closest('.sr-only')) continue;
    const r = el.getBoundingClientRect();
    let problem = null;
    if (r.bottom > H + T || r.right > W + T || r.top < -T || r.left < -T) problem = 'buiten het scherm';
    else {
      for (let a = el.parentElement; a && a !== d; a = a.parentElement) {
        const st = getComputedStyle(a);
        if (st.display !== 'contents' && clips(st) && outside(r, a.getBoundingClientRect())) {
          problem = 'afgeknipt door ' + name(a).split(' ')[0];
          break;
        }
      }
    }
    if (problem) clipped.push(name(el) + ': ' + problem);
    if (clipped.length >= 6) break;
  }
  // The text of a drawing. The box of a text is higher than its letters, so a quarter above and below does not count.
  const LEGIBLE = 8;
  let smallText = null;
  for (const el of document.querySelectorAll('#practice svg text')) {
    if (!el.textContent.trim() || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !visible(el)) continue;
    const r = el.getBoundingClientRect(), box = { left: r.left, right: r.right, top: r.top + r.height / 4, bottom: r.bottom - r.height / 4 };
    let a = el.parentElement;
    while (a && a !== d && (a.ownerSVGElement || !clips(getComputedStyle(a)) || !outside(box, a.getBoundingClientRect()))) a = a.parentElement;
    if (a && a !== d && clipped.length < 6) clipped.push(name(el) + ': valt buiten ' + (a.tagName === 'svg' ? 'de tekening' : name(a).split(' ')[0]));
    const m = el.getScreenCTM(), size = m ? parseFloat(getComputedStyle(el).fontSize) * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : LEGIBLE;
    if (size < LEGIBLE - 0.05 && !(smallText?.size <= size)) smallText = { size: Math.round(size * 10) / 10, text: el.textContent.trim().slice(0, 40) };
  }
  // An id that is twice in the page: a reference takes the first one. If that one is not shown, the color or pattern is not there.
  const hiddenIds = [];
  const twice = new Map();
  for (const el of document.querySelectorAll('svg [id]')) twice.set(el.id, [...(twice.get(el.id) ?? []), el]);
  for (const [id, [first, ...others]] of twice) {
    if (others.length && !first.ownerSVGElement.checkVisibility() && others.some((el) => el.ownerSVGElement.checkVisibility())) hiddenIds.push(id);
  }
  // Tappable elements: a card that slides out of its bin, or a button over another button.
  // (a locked stage, after the answer, sets pointer-events: none: those cards still count)
  const tappable = [...document.querySelectorAll('main :is(button, [role=button], a[href], input:not([type=hidden]), select, textarea, .card, .bin, .slot, .fill-slot, .fill-card, .step-button, .draggable, .target)')]
    .filter((el) => visible(el) && !el.closest('.sr-only') && (getComputedStyle(el).pointerEvents !== 'none' || el.closest('.is-locked')));
  const rects = tappable.map((el) => el.getBoundingClientRect());
  const reports = new Map();
  const add = (i, text, severe) => { const m = reports.get(i) || { parts: [], severe: false, more: 0 }; m.parts.push(text); m.severe ||= severe; reports.set(i, m); return m; };
  // outside the container: the nearest parent that is a block (clipping is already measured by the loop above); one report per container
  // A part of an <svg> (a town on a card, a clamp, a fraction part …) follows the viewBox: no container rule, and
  // two svg parts may touch or overlap (their rectangles overlap by themselves).
  const inSvg = (el) => Boolean(el.ownerSVGElement);
  const perContainer = new Map();
  for (let i = 0; i < tappable.length; i++) {
    if (inSvg(tappable[i])) continue;
    const s = getComputedStyle(tappable[i]);
    if (s.position === 'absolute' || s.position === 'fixed' || s.transform !== 'none') continue;
    let c = tappable[i].parentElement;
    while (c && c !== d && /^(inline|contents)$/.test(getComputedStyle(c).display)) c = c.parentElement;
    if (!c || c === d || c === document.body || clips(getComputedStyle(c))) continue;
    if (outside(rects[i], c.getBoundingClientRect())) perContainer.set(c, [...(perContainer.get(c) || []), i]);
  }
  for (const [c, list] of perContainer) add(list[0], (list.length > 1 ? 'vallen' : 'valt') + ' buiten ' + name(c).split(' ')[0], false).more = list.length - 1;
  // Overlap: the rectangles intersect. A hit test on 5×5 points of the intersection (the real shape,
  // also of svg parts) says which one is on top. If one of the two is an svg part, it counts only if both are hit at one point.
  const GRID = [0.1, 0.3, 0.5, 0.7, 0.9];
  let pairs = 0;
  for (let i = 0; i < tappable.length && pairs < 60; i++) {
    for (let j = i + 1; j < tappable.length && pairs < 60; j++) {
      const a = tappable[i], b = tappable[j], svg = inSvg(a) || inSvg(b);
      if ((inSvg(a) && inSvg(b)) || a.contains(b) || b.contains(a)) continue;
      const x1 = Math.max(rects[i].left, rects[j].left), x2 = Math.min(rects[i].right, rects[j].right);
      const y1 = Math.max(rects[i].top, rects[j].top), y2 = Math.min(rects[i].bottom, rects[j].bottom);
      if (x2 - x1 <= T || y2 - y1 <= T) continue;
      pairs++;
      let aOnTop = 0, bOnTop = 0;
      for (const fx of GRID) for (const fy of GRID) {
        const stack = document.elementsFromPoint(x1 + fx * (x2 - x1), y1 + fy * (y2 - y1));
        const ia = stack.findIndex((e) => a.contains(e)), ib = stack.findIndex((e) => b.contains(e));
        if (ia < 0 || ib < 0) continue;
        if (ia < ib) aOnTop++; else bOnTop++;
      }
      if (bOnTop > aOnTop) add(j, 'bedekt ' + name(a), true);
      else if (aOnTop) add(i, 'bedekt ' + name(b), true);
      else if (!svg) add(i, 'overlapt ' + name(b), true); // for example a locked stage (pointer-events: none)
    }
  }
  // first what covers something, then what only sticks out of its container; one line per element
  const covered = [...reports].sort((a, b) => b[1].severe - a[1].severe || a[0] - b[0]).slice(0, 6)
    .map(([i, m]) => name(tappable[i]) + (m.more ? ' en ' + m.more + ' andere' : '') + ': ' + m.parts.slice(0, 2).join(', ') + (m.parts.length > 2 ? ' (en nog ' + (m.parts.length - 2) + ')' : ''));
  // Rules that depend on the layout (data-layout on #practice or main.app; without: naast).
  // naast: no extra rules. gestapeld: the stage is at least 28 % of the height (as the engine does with large letters).
  // podium: stage and panel do not overlap. Another layout: only the general rules.
  const practice = document.getElementById('practice');
  const layout = practice?.dataset.layout || document.querySelector('main.app')?.dataset.layout || 'naast';
  const layoutErrors = [];
  const stage = practice && !practice.hidden ? practice.querySelector('.stage') : null;
  if (stage && visible(stage)) {
    const sr = stage.getBoundingClientRect();
    if (layout === 'gestapeld' && sr.height < 0.28 * H) layoutErrors.push('het beeld (' + name(stage).split(' ')[0] + ') is maar ' + Math.round(100 * sr.height / H) + ' % van de hoogte: minstens 28 % bij gestapeld');
    const panel = practice.querySelector('.panel');
    if (layout === 'podium' && panel && visible(panel)) {
      const pr = panel.getBoundingClientRect();
      const x = Math.min(sr.right, pr.right) - Math.max(sr.left, pr.left), y = Math.min(sr.bottom, pr.bottom) - Math.max(sr.top, pr.top);
      if (x > T && y > T) layoutErrors.push('het paneel overlapt het beeld (' + Math.round(x) + '×' + Math.round(y) + ' px): bij podium mag dat niet');
    }
  }
  // A big empty area in #practice: the biggest rectangle where nothing is visible, such as an empty wall above the floating card
  // in podium. Visible is: text, a control, an image or canvas, the parts of an svg drawing, and every area with
  // a background, border or shadow (a card, a bin). So an empty white card does not count as empty. The space that the engine
  // keeps for the hint and the feedback (.feedback-slot) also does not count as empty: it fills after the answer. The background of
  // #practice itself is the scene in podium, and does not count; in another layout it is a window (--app-window, or an own
  // card around #practice), and then everything in it is covered. Measured on a grid of about 90 cells on the short side.
  const emptyArea = (() => {
    const o = document.getElementById('practice');
    if (!o || o.hidden || !visible(o)) return null;
    const R = o.getBoundingClientRect();
    const c = Math.max(4, Math.min(R.width, R.height) / 90), nx = Math.ceil(R.width / c), ny = Math.ceil(R.height / c);
    if (nx < 4 || ny < 4) return null;
    const filled = new Uint8Array(nx * ny);
    const markCovered = (r) => {
      if (r.width < 1 || r.height < 1) return;
      const x0 = Math.max(0, Math.floor((r.left - R.left) / c)), x1 = Math.min(nx, Math.ceil((r.right - R.left) / c));
      const y0 = Math.max(0, Math.floor((r.top - R.top) / c)), y1 = Math.min(ny, Math.ceil((r.bottom - R.top) / c));
      for (let y = y0; y < y1; y++) filled.fill(1, y * nx + x0, y * nx + Math.max(x0, x1));
    };
    const color = (v) => Boolean(v) && v !== 'transparent' && !v.split(' ').join('').endsWith(',0)');
    const hasBorder = (s) => ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s['border' + k + 'Width']) > 0 && color(s['border' + k + 'Color']) && s['border' + k + 'Style'] !== 'none');
    const MEDIA = new Set(['IMG', 'CANVAS', 'VIDEO', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'PICTURE', 'OBJECT', 'EMBED']);
    const so = getComputedStyle(o);
    if (o.dataset.layout !== 'podium' && (color(so.backgroundColor) || so.backgroundImage !== 'none')) return null;
    let n = 0;
    for (const el of o.querySelectorAll('*')) {
      if (++n > 5000) break;
      if (el.ownerSVGElement) { if (el.parentElement === el.ownerSVGElement && !el.ownerSVGElement.ownerSVGElement && !['defs', 'style', 'title', 'desc', 'metadata', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'pattern', 'filter', 'marker', 'symbol'].includes(el.tagName)) markCovered(el.getBoundingClientRect()); continue; }
      if (el.closest('.sr-only')) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue;
      if (el.tagName === 'svg') continue; // the svg itself is a canvas: only what is drawn on it counts
      if (el.classList.contains('feedback-slot') || MEDIA.has(el.tagName) || color(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none' || hasBorder(s)) markCovered(el.getBoundingClientRect());
    }
    const tw = document.createTreeWalker(o, NodeFilter.SHOW_TEXT);
    const rg = document.createRange();
    for (let x = tw.nextNode(), i = 0; x && i < 3000; x = tw.nextNode(), i++) {
      const p = x.parentElement;
      if (!x.data.trim() || !p || p.ownerSVGElement || p.tagName === 'svg' || p.closest('.sr-only')) continue;
      const s = getComputedStyle(p);
      if (s.visibility === 'hidden' || !p.getClientRects().length) continue;
      rg.selectNodeContents(x);
      for (const r of rg.getClientRects()) markCovered(r);
    }
    // the biggest empty rectangle, and the biggest empty wall: at least a quarter of the width and half of the height
    // (histogram per row: so each maximal empty rectangle passes once)
    const h = new Int32Array(nx), WB = 0.25 * nx, WH = 0.5 * ny;
    let best = { a: 0 }, wall = { a: 0 };
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) h[x] = filled[y * nx + x] ? 0 : h[x] + 1;
      const st = [];
      for (let x = 0; x <= nx; x++) {
        const hx = x < nx ? h[x] : 0;
        let begin = x;
        while (st.length && st[st.length - 1][1] >= hx) {
          const [sx, sh] = st.pop();
          const r = { a: sh * (x - sx), x: sx, w: x - sx, y: y - sh + 1, h: sh };
          if (r.a > best.a) best = r;
          if (r.w >= WB && r.h >= WH && r.a > wall.a) wall = r;
          begin = sx;
        }
        st.push([begin, hx]);
      }
    }
    if (!best.a) return null;
    const describe = (b) => ({ areaShare: b.a / (nx * ny), widthShare: b.w / nx, heightShare: b.h / ny, px: [Math.round(b.w * c), Math.round(b.h * c)], center: [(b.x + b.w / 2) / nx, (b.y + b.h / 2) / ny] });
    return { ...describe(best), wall: wall.a ? describe(wall) : null };
  })();
  // the second chance (data-phase tip; an older engine first showed .feedback.is-tip)
  function practicePhase() { const o = document.getElementById('practice'); return o && !o.hidden ? o.dataset.phase || null : null; }
  // A big empty area: an empty wall of at least a quarter of the width and half of the height, such as the empty wall
  // above the card in podium, or an empty area of at least 40 % of #practice (and a quarter wide and high), such as small
  // content in the middle of a big scene. The space above and below a card in the middle, or a low band above and below
  // content in the middle, does not count. The short confirmation after a correct answer (data-phase juist) lasts only a moment: that does not count either.
  const big = emptyArea && emptyArea.areaShare >= 0.4 && emptyArea.widthShare >= 0.25 && emptyArea.heightShare >= 0.25 ? emptyArea : null;
  const w = emptyArea?.wall ?? big;
  if (w && practicePhase() !== 'juist') {
    const [mx, my] = w.center;
    const where = (my < 0.34 ? 'boven' : my > 0.66 ? 'onder' : 'midden') + (mx < 0.34 ? ' links' : mx > 0.66 ? ' rechts' : '');
    layoutErrors.push('groot leeg vlak in #practice, ' + where + ': ' + w.px[0] + '×' + w.px[1] + ' px (' + Math.round(100 * w.widthShare) + ' % van de breedte, ' + Math.round(100 * w.heightShare) + ' % van de hoogte). Zet de vraag dichter bij het werk, of laat het beeld die plaats gebruiken');
  }
  // The box of the stage and the root font size: the matrix compares them between the screens of one question.
  const stageEl = document.getElementById('stage');
  const stageBox = practice && !practice.hidden && stageEl && visible(stageEl)
    ? (() => { const r = stageEl.getBoundingClientRect(); const n = (v) => Math.round(v * 10) / 10; return { x: n(r.left), y: n(r.top), w: n(r.width), h: n(r.height) }; })()
    : null;
  const answer = (window.__swLog || []).find((x) => x.m === 'answer');
  return {
    stageBox, rootFont: parseFloat(getComputedStyle(d).fontSize), reserve: practice && !practice.hidden ? practice.dataset.reserve || null : null,
    ready: d.dataset.swShotReady === '1',
    errors: Number(d.dataset.swErrors || 0),
    errorList: d.dataset.swErrorList || '',
    overflowY: d.scrollHeight - H, overflowX: d.scrollWidth - W,
    clipped, covered, smallText, hiddenIds, autoplay: d.dataset.swAutoplay || null, width: W, height: H, hint: practicePhase() === 'tip' || Boolean(document.querySelector('.feedback.is-tip')),
    item: answer && answer.p && answer.p.item ? String(answer.p.item) : null,
    layout, layoutErrors, emptyArea,
  };
})()`;

// ------------------------------------------------------------------ Chrome

class Chrome {
  constructor() { this.id = 0; this.pending = new Map(); this.sessions = new Map(); }

  async start() {
    this.theme = Buffer.from(await themeCss()).toString('base64');
    this.profile = mkdtempSync(join(tmpdir(), 'swcdp-'));
    this.proc = spawn(CHROME, [
      '--headless=new', ...GPU, '--enable-unsafe-swiftshader', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update',
      '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--disable-features=BackForwardCache,SpareRendererForSitePerProcess', '--mute-audio', `--user-data-dir=${this.profile}`, '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore'] });
    // A first start on a new runner sometimes takes more than 10 s. If Chrome stops, this does not wait any longer.
    let stopped = '';
    this.proc.once('exit', (code, signal) => { stopped = signal || `code ${code}`; });
    const f = join(this.profile, 'DevToolsActivePort');
    let port = '', path = '';
    for (let t0 = Date.now(); !path && !stopped && Date.now() - t0 < 30000;) {
      if (existsSync(f)) [port, path = ''] = readFileSync(f, 'utf8').split('\n');
      if (!path) await sleep(25);
    }
    if (stopped) throw new Error(`Chrome stopte bij de start (${stopped})`);
    if (!path) throw new Error('Chrome startte niet binnen 30 s (geen DevToolsActivePort)');
    this.ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) {
        const { ok, nok } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) nok(new Error(m.error.message)); else ok(m.result);
      } else if (m.sessionId) this.sessions.get(m.sessionId)?.(m);
    };
    await new Promise((ok, nok) => { this.ws.onopen = ok; this.ws.onerror = () => nok(new Error('geen verbinding met Chrome')); });
  }

  send(method, params = {}, sessionId = undefined, ms = 6000) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((ok, nok) => {
      const t = setTimeout(() => { this.pending.delete(id); nok(new Error(`time-out op ${method}`)); }, ms);
      this.pending.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, nok: (e) => { clearTimeout(t); nok(e); } });
    });
  }

  // A worker: its own browser context (storage separate from the other workers) with one page.
  async worker() {
    const ctx = (await this.send('Target.createBrowserContext', { disposeOnDetach: true })).browserContextId;
    const p = new Page(this);
    await p.open(ctx);
    return p;
  }

  stop() {
    try { this.proc?.kill('SIGKILL'); } catch {}
    try { if (this.profile) rmSync(this.profile, { recursive: true, force: true }); } catch {}
  }
}

class Page {
  constructor(chrome) { this.c = chrome; this.consoleErrors = []; }

  async open(ctx) {
    const c = this.c;
    this.ctx = ctx;
    const { targetId } = await c.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx });
    this.session = (await c.send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    c.sessions.set(this.session, (m) => this.onEvent(m));
    await Promise.all(['Runtime.enable', 'Log.enable', 'Page.enable', 'DOMStorage.enable'].map((m) => this.send(m)));
    await this.send('Fetch.enable', { patterns: [{ urlPattern: '*/_sdk/v1/theme.css' }] });
    if (MODE) await this.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_SDK });
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  }

  // Before each measurement: the previous page gone (about:blank, also window.name empty), the storage empty (localStorage,
  // sessionStorage, IndexedDB, caches) and no old errors. So each measurement starts with a new page without
  // traces of the previous one. (A new target per measurement does not isolate better, but makes the whole test 1.7 times slower.)
  async reset() {
    await this.send('Page.navigate', { url: 'about:blank' });
    for (let t0 = Date.now(); Date.now() - t0 < 3000; await sleep(10)) {
      try { if (await this.evaluate("location.href === 'about:blank' && document.readyState === 'complete' && !(window.name = '')", 1000)) break; } catch {}
    }
    await this.send('Storage.clearDataForOrigin', { origin: 'file://', storageTypes: 'all' }).catch(() => {});
    await this.send('DOMStorage.clear', { storageId: { securityOrigin: 'file://', isLocalStorage: false } }).catch(() => {});
    this.consoleErrors = [];
    return this;
  }

  send(method, params = {}, ms = 6000) { return this.c.send(method, params, this.session, ms); }

  onEvent(m) {
    if (m.method === 'Fetch.requestPaused') {
      this.send('Fetch.fulfillRequest', {
        requestId: m.params.requestId, responseCode: 200, body: this.c.theme, responseHeaders: [{ name: 'Content-Type', value: 'text/css; charset=utf-8' }],
      }).catch(() => {}); // the page is gone already
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      this.consoleErrors.push((d.exception?.description || d.text || 'exception').split('\n')[0].slice(0, 200));
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      const e = m.params.entry;
      if (!(e.url || '').includes('/_sdk/') && !/_sdk/.test(e.text)) this.consoleErrors.push(e.text.slice(0, 200));
    }
    if (m.method === 'Page.javascriptDialogOpening') {
      this.consoleErrors.push(`${m.params.type}()-dialoog geopend: "${m.params.message.slice(0, 60)}" (geblokkeerd in Schoolwijs)`);
      this.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      this.consoleErrors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    }
  }

  viewport(w, h) { return this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); }

  async evaluate(expression, ms = 6000) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms);
    return r.result?.value;
  }

  // Load the page and wait until the engine is ready (data-sw-shot-ready, with autoplay also data-sw-autoplay).
  async load(url, { limit = 8000, autoplay = false } = {}) {
    await this.send('Page.navigate', { url });
    const ready = `(() => { const d = document.documentElement.dataset; return location.href !== 'about:blank' && d.swShotReady === '1' && ${autoplay ? 'Boolean(d.swAutoplay)' : 'true'}; })()`;
    for (let t0 = Date.now(); Date.now() - t0 < limit;) {
      await sleep(25);
      try { if (await this.evaluate(ready, 2000)) return true; } catch { /* the page is still loading */ }
    }
    return false;
  }

  async measure() {
    try { return await this.evaluate(MEASURE); } catch { return null; }
  }

  // Measure the loaded page again on another device (without reloading).
  async remeasure(w, h) {
    await this.viewport(w, h);
    await sleep(60);
    return this.evaluate(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(${MEASURE}))))`);
  }

  async screenshot(path) {
    // Under load (many Chromes at the same time, software rendering), a frame sometimes takes seconds: a long time-out + 1 retry.
    let r;
    try { r = await this.send('Page.captureScreenshot', { format: 'png' }, 30000); }
    catch { r = await this.send('Page.captureScreenshot', { format: 'png' }, 30000); }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
  }

  // Click in the middle of the first element that matches the selector (waits up to 2 s for it), with real mouse events.
  async click(selector) {
    const search = `(() => {
      let el;
      try { el = document.querySelector(${JSON.stringify(selector)}); } catch { return { error: 'ongeldige selector' }; }
      if (!el) return null;
      let r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) { el.scrollIntoView({ block: 'center', inline: 'center' }); r = el.getBoundingClientRect(); }
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const onTop = document.elementFromPoint(x, y);
      const t = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + [...e.classList].join('.') : '');
      return { x, y, hit: Boolean(onTop) && (onTop === el || el.contains(onTop)), onTop: onTop ? t(onTop) : null };
    })()`;
    let p = null;
    for (let t0 = Date.now(); Date.now() - t0 < 2000; await sleep(100)) {
      p = await this.evaluate(search).catch(() => null);
      if (p) break;
    }
    if (!p) return { click: selector, error: 'niet gevonden' };
    if (p.error) return { click: selector, error: p.error };
    const mouse = { x: p.x, y: p.y, button: 'left', clickCount: 1, pointerType: 'mouse' };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', buttons: 1, ...mouse });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', buttons: 0, ...mouse });
    await sleep(300); // animations after the click
    await this.evaluate('new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))').catch(() => {});
    return { click: selector, x: Math.round(p.x), y: Math.round(p.y), ...(p.hit ? {} : { coveredBy: p.onTop }) };
  }

  close() {
    this.c.sessions.delete(this.session);
    return this.c.send('Target.disposeBrowserContext', { browserContextId: this.ctx }).catch(() => {});
  }
}

// Run jobs with PARALLEL workers; the results stay in the order of the jobs.
// A job gets fresh(): the page of its worker, reset for a new measurement.
async function pool(chrome, jobs, fn) {
  const res = new Array(jobs.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, async () => {
    const p = await chrome.worker();
    try {
      while (i < jobs.length) { const k = i++; res[k] = await fn(jobs[k], () => p.reset()); }
    } finally { p.close(); }
  }));
  return res;
}

const withExtra = (q) => [q.replace(/^[?&]/, ''), EXTRA].filter(Boolean).join('&');

function deviceSize(device) {
  const f = ALL_DEVICES.find((x) => x[2] === device);
  const [w, h] = f ?? String(device).split('x').map(Number);
  if (!(w > 0 && h > 0)) throw new Error(`onbekend formaat '${device}' (${ALL_DEVICES.map((x) => x[2]).join(', ')} of BxH)`);
  return [w, h];
}

// Take klik=<selector> out of the query (raw, so + and # stay in a selector; write & as %26).
function splitClicks(query) {
  const click = [], rest = [];
  for (const areaShare of query.replace(/^\?/, '').split('&')) {
    if (areaShare.startsWith('klik=')) { const s = areaShare.slice(5); try { click.push(decodeURIComponent(s)); } catch { click.push(s); } }
    else if (areaShare) rest.push(areaShare);
  }
  return { query: rest.join('&'), click };
}

// ------------------------------------------------------------------ screenshots

async function takeScreenshot(fresh, basis, query, device, out) {
  const [w, h] = deviceSize(device);
  const { query: q, click } = splitClicks(query);
  const p = await fresh();
  await p.viewport(w, h);
  const isLong = /(^|&)scherm=(automatisch|einde)(&|$)/.test(q);
  await p.load(`${basis}?${withExtra(q)}`, { limit: isLong ? 15000 : 5000 });
  await sleep(250);
  const clicks = [];
  for (const s of click) clicks.push(await p.click(s));
  const measurement = await p.measure();
  await p.screenshot(out);
  return { screenshot: out, measurement, consoleErrors: [...p.consoleErrors], ...(click.length ? { clicks } : {}) };
}

// ------------------------------------------------------------------ full test

async function visit(p, basis, query, w, h, { settle = 150, autoplay = false } = {}) {
  await p.viewport(w, h);
  await p.load(`${basis}?${query}`, { limit: autoplay ? 15000 : 8000, autoplay });
  await sleep(settle); // animations and fonts
  const measurement = await p.measure();
  return { ...(measurement || { ready: false }), consoleErrors: [...new Set(p.consoleErrors)] };
}

async function remeasure(p, w, h) {
  try { return await p.remeasure(w, h); } catch { return null; }
}

// The stage must keep its place, its size and the root font size during one question: vraag, juist, feedback (the second
// chance, with a hint) and uitleg. The reference is vraag. A difference of more than 2 px, or any change of the root font size, is
// a problem. If the engine gave up the reserved space for the question (data-reserve="off": with it, the feedback does not fit),
// the stage changes on a narrow screen (< 800 px) are a warning: keeping the stage would make the feedback not fit.
const STAGE_TOLERANCE = 2;
function compareStage(reference, m, width) {
  const problems = [], warnings = [];
  if (!reference?.stageBox || !m?.stageBox) return { problems, warnings };
  const a = reference.stageBox, b = m.stageBox;
  const differences = [['x', 'x'], ['y', 'y'], ['w', 'breedte'], ['h', 'hoogte']].filter(([k]) => Math.abs(a[k] - b[k]) > STAGE_TOLERANCE);
  const gaveUp = width < 800 && (reference.reserve === 'off' || m.reserve === 'off');
  const result = gaveUp ? warnings : problems;
  if (differences.length) result.push({ stage: differences.map(([k, name]) => `${name} ${Math.round(a[k])} → ${Math.round(b[k])}`).join(', ') });
  if (Math.abs((reference.rootFont || 0) - (m.rootFont || 0)) > 0.01) result.push({ font: `${Math.round(reference.rootFont * 100) / 100} px → ${Math.round(m.rootFont * 100) / 100} px` });
  return { problems, warnings };
}

const smallLetters = (m) => `letters van ${m.smallText.size} px in de tekening ("${m.smallText.text}"): minstens 8 px`;
const hiddenId = (id) => `de id "${id}" staat twee keer in de pagina, en de eerste is verborgen. Een kleur of patroon met url(#${id}) valt dan weg`;

// One skill × level (or one item): the screens one after the other, each freshly loaded, measured on the 5 devices.
async function measureGroup(fresh, basis, { label, params, shots }) {
  const out = { combinations: 0, measurements: 0, problems: [], warnings: [], aborted: false };
  const [w0, h0] = BASE_DEVICE;
  let hint = false;
  const questions = new Map(); // per device: the measurement of vraag
  for (const shot of shots) {
    if (Date.now() - START > BUDGET) { out.aborted = true; break; }
    if (shot === 'uitleg' && !hint) continue; // only if there was a hint: then the uitleg is a separate screen
    const q = withExtra(`scherm=${shot}&${params}`);
    let where = `${shot} ${label}`;
    const problems = [], warnings = [];
    let item = null;
    try {
      const p = await fresh();
      const first = await visit(p, basis, q, w0, h0, { settle: 60 });
      if (shot === 'feedback') { hint = first.hint; if (hint) where = `tweede kans ${label}`; } // after a mistake with a hint: the question again, with the hint
      item = first.item;
      out.combinations++;
      if (!first.ready) { problems.push(`${where}: niet klaar`); continue; }
      if (first.errors || first.consoleErrors.length) problems.push(`${where}: JS-fouten ${[first.errorList, ...first.consoleErrors].filter(Boolean).join(' | ')}`);
      for (const [w, h, name] of DEVICES) {
        // Each device gets its own page load: the engine fits the letters when the question shows, and keeps that size for the
        // answer. A page that turned from another size fits them again on each screen, which a learner never sees.
        const m = w === w0 && h === h0 ? first : await visit(await fresh(), basis, q, w, h, { settle: 60 });
        if (!m.ready) { problems.push(`${where} @ ${name}: niet klaar`); continue; }
        out.measurements++;
        if (m.overflowY > 2 || m.overflowX > 2) problems.push(`${where} @ ${name}: overloop ${m.overflowX}×${m.overflowY} px`);
        if (m.width > w + 1) problems.push(`${where} @ ${name}: inhoud te breed, de pagina wordt ${m.width} px i.p.v. ${w} px (gsm zoomt uit)`);
        for (const g of m.clipped) problems.push(`${where} @ ${name}: ${g}`);
        for (const g of [...(m.covered || []), ...(m.layoutErrors || [])]) problems.push(`${where} @ ${name}: ${g}`);
        if (m.smallText) warnings.push(`${where} @ ${name}: ${smallLetters(m)}`);
        for (const id of m.hiddenIds || []) problems.push(`${where} @ ${name}: ${hiddenId(id)}`);
        if (shot === 'vraag') questions.set(name, m);
        else if (shot !== 'voorbeeld') {
          const c = compareStage(questions.get(name), m, w);
          const from = `vraag en ${shot === 'feedback' && hint ? 'tweede kans' : shot}`;
          for (const x of c.problems) problems.push(`${where} @ ${name}: ${x.stage ? `Het beeld verspringt tussen ${from} (${x.stage} px)` : `De letters worden groter of kleiner tussen ${from} (${x.font})`}`);
          for (const x of c.warnings) warnings.push(`${where} @ ${name}: ${x.stage ? `Het beeld verspringt tussen ${from} (${x.stage} px)` : `De letters worden groter of kleiner tussen ${from} (${x.font})`}. Met het gereserveerde vlak past de feedback niet: de motor houdt het beeld niet vast`);
        }
      }
    } catch (e) {
      problems.push(`${where}: meting mislukt (${String(e?.message || e)})`);
    } finally {
      // The query to replay it (with --foto), with the item as the engine reported it.
      const replay = item && !/(^|&)opgave=/.test(q) ? `${q}&opgave=${encodeURIComponent(item)}` : q;
      for (const pr of problems) out.problems.push(`${pr} [${replay}]`);
      for (const w of warnings) out.warnings.push(`${w} [${replay}]`);
    }
  }
  return out;
}

// The same messages for a screen outside the matrix.
const addMessages = (r) => ({ ...r, layoutErrors: [...(r.layoutErrors ?? []), ...(r.hiddenIds ?? []).map(hiddenId)], warnings: r.smallText ? [smallLetters(r)] : [] });

async function fullTest(chrome, basis, outDir, itemIds) {
  mkdirSync(outDir, { recursive: true });
  // 1. Every screen on every device, and the whole series (automatisch takes the longest: first).
  const [w0, h0, name0] = BASE_DEVICE;
  const jobs = [{ shot: 'automatisch', w: w0, h: h0, name: name0 }];
  for (const [w, h, name] of DEVICES) for (const shot of SHOTS) jobs.push({ shot, w, h, name });
  let info = null, spoken = null, sameQuestions = null;
  const done = await pool(chrome, jobs, async ({ shot, w, h, name }, fresh) => {
    const query = withExtra(`scherm=${shot}`);
    try {
      const p = await fresh();
      const r = { shot, w, h, ...(await visit(p, basis, query, w, h, { autoplay: shot === 'automatisch' })), device: name, query };
      let path = null;
      if (shot === 'automatisch') path = join(outDir, `einde-${name}-${w}x${h}.png`);
      else if (shot === 'feedback' || shot === 'uitleg' || name === name0) path = join(outDir, `${shot}-${name}-${w}x${h}.png`);
      if (path) await p.screenshot(path);
      if (!info) { try { info = JSON.parse((await p.evaluate('document.documentElement.dataset.swMatrix || null')) || 'null'); } catch {} }
      if (shot === 'automatisch') sameQuestions = JSON.parse((await p.evaluate('document.documentElement.dataset.swSameQuestions || null')) || 'null');
      spoken ??= await p.evaluate('window.__swSpoken ?? null');
      return { r, path };
    } catch (e) {
      return { r: { shot, w, h, ready: false, device: name, query, consoleErrors: [`meting mislukt: ${String(e?.message || e)}`] }, path: null };
    }
  });
  const starts = await pool(chrome, DEVICES, async ([w, h, name], fresh) => {
    const query = withExtra('scherm=start');
    const r = { shot: 'na Start', w, h, device: name, query: `${query}&klik=%23startButton` };
    try {
      const p = await fresh();
      await visit(p, basis, query, w, h);
      if (await p.evaluate("document.getElementById('start')?.hidden !== false")) return null; // the series starts by itself
      const { error } = await p.click('#startButton');
      const measurement = await p.measure();
      return { ...r, ...measurement, ready: Boolean(measurement) && !error, consoleErrors: [...new Set(p.consoleErrors)] };
    } catch (e) { return { ...r, ready: false, consoleErrors: [`meting mislukt: ${String(e?.message || e)}`] }; }
  });
  const auto = done[0].r;
  const results = [...done.slice(1).map((x) => x.r), ...starts.filter(Boolean)];
  const screenshots = [...done.slice(1), done[0]].map((x) => x.path).filter(Boolean); // per device the screens, then the end

  if (info?.print) {
    const printJobs = DEVICES.map(([w, h, name]) => ({ shot: 'print', w, h, name }));
    const printDone = await pool(chrome, printJobs, async ({ shot, w, h, name }, fresh) => {
      const query = withExtra(`scherm=${shot}`);
      try {
        const p = await fresh();
        const r = { shot, w, h, ...(await visit(p, basis, query, w, h)), device: name, query };
        let path = null;
        if (name === name0) { path = join(outDir, `print-${name}-${w}x${h}.png`); await p.screenshot(path); }
        return { r, path };
      } catch (e) {
        return { r: { shot, w, h, ready: false, device: name, query, consoleErrors: [`meting mislukt: ${String(e?.message || e)}`] }, path: null };
      }
    });
    results.push(...printDone.map((x) => x.r));
    screenshots.push(...printDone.map((x) => x.path).filter(Boolean));
  }

  // 2. Matrix over all skills × levels, and the items.
  const matrix = { combinations: 0, measurements: 0, problems: [], warnings: [] };
  const items = itemIds ? { ids: itemIds.length, combinations: 0, measurements: 0, problems: [], warnings: [] } : null;
  const groups = [];
  if (!info) matrix.skipped = 'geen data-sw-matrix (motor ouder dan het sjabloon)';
  else {
    const shots = info.example ? ['voorbeeld', 'vraag', 'juist', 'feedback', 'uitleg'] : ['vraag', 'juist', 'feedback', 'uitleg'];
    for (const skill of info.skills) for (let n = 1; n <= info.levels; n++) {
      groups.push({ target: matrix, label: `${skill} niveau ${n}`, params: `vaardigheid=${encodeURIComponent(skill)}&niveau=${n}`, shots });
    }
  }
  for (const id of itemIds || []) groups.push({ target: items, label: `item ${id}`, params: `opgave=${encodeURIComponent(id)}`, shots: ['vraag', 'juist', 'feedback', 'uitleg'] });
  const res = await pool(chrome, groups, (g, fresh) => measureGroup(fresh, basis, g));
  res.forEach((r, k) => {
    const target = groups[k].target;
    target.combinations += r.combinations;
    target.measurements += r.measurements;
    target.problems.push(...r.problems);
    target.warnings.push(...r.warnings);
    if (r.aborted) target.aborted = true;
  });
  const layout = results.find((r) => r.shot === 'vraag' && r.device === name0)?.layout || null;
  return { results: results.map(addMessages), devices: DEVICES.length, autoplay: auto, screenshots, matrix, ...(items ? { items } : {}), layout, layouts: info?.layouts || null, spoken, sameQuestions, skills: info?.skills || null, parallel: PARALLEL, duration: Math.round((Date.now() - START) / 1000) };
}

// ------------------------------------------------------------------ main

function readItems(path) {
  return readFileSync(path, 'utf8').split('\n').map((x) => x.replace(/#.*/, '').trim()).filter(Boolean);
}

async function main(chrome, args) {
  if (args[0] === '--teksten') {
    const [, entry, query = 'scherm=start'] = args;
    await chrome.start();
    const p = await chrome.worker();
    if (!(await p.load(`${pathToFileURL(entry).href}?${query}`))) throw new Error(`de app start niet: ${p.consoleErrors.join(' | ') || 'geen data-sw-shot-ready'}`);
    const spoken = await p.evaluate('window.__swSpoken ?? null');
    if (!spoken) throw new Error('de app heeft een motor van voor versie 7. Draai eerst tools/upgrade_motor.mjs');
    return { spoken };
  }
  if (args[0] === '--foto') {
    const [, entry, query, device, out] = args;
    if (!out) throw new Error('gebruik: --foto <index.html> "<query>" <formaat> <uit.png>');
    await chrome.start();
    return (await pool(chrome, [0], (_, fresh) => takeScreenshot(fresh, pathToFileURL(entry).href, query, device, out)))[0];
  }
  if (args[0] === '--fotos') {
    const [, entry, list] = args;
    if (!list) throw new Error('gebruik: --fotos <index.html> <lijst met per regel query<TAB>formaat<TAB>uit.png>');
    const lines = readFileSync(list, 'utf8').split('\n').map((x) => x.replace(/\r$/, '')).filter((x) => x.trim() && !x.trim().startsWith('#'));
    await chrome.start();
    const basis = pathToFileURL(entry).href;
    const screenshots = await pool(chrome, lines, async (line, fresh) => {
      const [query = '', device = '', out = ''] = line.split('\t').map((x) => x.trim());
      try {
        if (!out) throw new Error('verwacht query<TAB>formaat<TAB>uit.png');
        return { query, device, ...(await takeScreenshot(fresh, basis, query, device, out)) };
      } catch (e) { return { query, device, screenshot: out || null, error: String(e?.message || e) }; }
    });
    return { screenshots, failed: screenshots.filter((f) => f.error).length };
  }
  const pos = [], options = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--items') options.items = args[++i];
    else pos.push(args[i]);
  }
  const [entry, outDir] = pos;
  if (!outDir) throw new Error('gebruik: <index.html> <uitvoermap> [--items <bestand>]');
  const itemIds = options.items ? readItems(options.items) : null;
  await chrome.start();
  return fullTest(chrome, pathToFileURL(entry).href, outDir, itemIds);
}

const args = process.argv.slice(2);
// Without an answer from Chrome, the script stops after the time-out (20 s extra per item and per screenshot).
let extraTime = 0;
try {
  const i = args.indexOf('--items');
  if (i >= 0) extraTime = 20000 * readItems(args[i + 1]).length;
  if (args[0] === '--fotos') extraTime = 20000 * readFileSync(args[2], 'utf8').split('\n').filter((x) => x.trim()).length;
} catch {}
BUDGET += extraTime;
const chrome = new Chrome();
// Write the result completely before the script stops: on macOS, Node writes to a pipe asynchronously, and a
// process.exit() right after cuts the JSON off after 64 kB.
const stop = (out, code) => { chrome.stop(); process.stdout.write(JSON.stringify(out), () => process.exit(code)); };
const watchdog = setTimeout(() => stop({ error: `time-out (${Math.round((580000 + extraTime) / 1000)} s)` }, 2), 580000 + extraTime);
main(chrome, args)
  .then((out) => { clearTimeout(watchdog); stop(out, out?.failed ? 2 : 0); })
  .catch((e) => { clearTimeout(watchdog); stop({ error: String(e?.message || e) }, 2); });
