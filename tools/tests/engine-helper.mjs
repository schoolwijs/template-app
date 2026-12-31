// Runs code inside the engine of app/index.html in headless Chrome, with a fake Schoolwijs (sw) and no network.
// The code runs at the end of the module script, so it can use everything of the engine (ui, settings(), clip, ...).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const HAS_CHROME = existsSync(CHROME);

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SDK = '<script src="/_sdk/v1.js"></script>';
const END_OF_ENGINE = "html.dataset.swShotReady = '1';";

/** The context that Schoolwijs gives to a learner (leerling) in an assignment, with changes. */
export const context = (changes = {}) => ({
  protocol: 1, app: { id: 'test', version: '1', title: 'Test' }, variant: 'sjabloon-demo-tot-1000', mode: 'learner', locale: 'nl-BE',
  learner: { alias: 'Test', avatar: '', pseudoId: 'x' }, assignment: { id: 'a', goals: [], dueAt: null }, class: null, subject: 'wiskunde',
  settings: {}, preferences: { sound: false, reducedMotion: true, reading: 'default', readAloud: false }, ...changes,
});

const fakeSchoolwijs = (ctx) => `<script>window.Schoolwijs = { connect: async () => ({ context: ${JSON.stringify(ctx)}, ready() {}, progress() {}, exit() {}, on: (event, listener) => { (window.testListeners ??= {})[event] = listener; return () => {}; },
  complete: async () => ({ reward: {}, summary: {} }),
  evidence: { answer: async () => ({ reward: {} }), milestone: async () => ({ reward: {}, first: true }) },
  storage: { get: async () => null, set: async () => {}, remove: async () => {}, keys: async () => [] },
  print: { pdf: async (pdf) => void (window.testPdfs ??= []).push(pdf) } }) };</script>`;

/**
 * Runs `code` (the body of an async function) in the engine and gives what it returns (JSON). Chrome draws real frames, so the
 * code can wait for requestAnimationFrame and ResizeObserver. Options: { ctx: the sw.context, query: the URL parameters,
 * size: [width, height] of the viewport, edit: (text) => text for index.html }.
 */
export async function inEngine(code, { ctx = context(), query = 'scherm=vraag&vaardigheid=vergelijken', size = [1366, 550], edit = (t) => t } = {}) {
  return inChrome({ query, size }, (app) => {
    let text = edit(app);
    assert.ok(text.includes(END_OF_ENGINE), 'the end of the engine was not found');
    text = text.replace(SDK, () => fakeSchoolwijs(ctx));
    return text.replace(END_OF_ENGINE, () => `{ let r; try { r = await (async () => { ${code}\n})(); } catch (e) { r = { testError: String(e?.stack ?? e) }; }
      const out = document.createElement('pre'); out.id = 'test-result'; out.textContent = JSON.stringify(r ?? null); document.body.append(out); }
    ${END_OF_ENGINE}`);
  });
}

/** Opens a copy of the app in headless Chrome, and gives what the page puts in #test-result. `change` gives the new index.html, and can add files to the folder.
 * A frame with a sandbox gets no scripts from file://, so a page with one is `served` over http. */
async function inChrome({ query = '', size = [1366, 550], page = 'app/index.html', served = false }, change) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-engine-'));
  let chrome = null, socket = null, server = null;
  try {
    cpSync(join(ROOT, 'app'), join(dir, 'app'), { recursive: true });
    const file = join(dir, 'app', 'index.html');
    writeFileSync(file, change(readFileSync(file, 'utf8'), dir));

    let base = pathToFileURL(dir).href;
    if (served) {
      server = createServer((req, res) => {
        const path = join(dir, new URL(req.url, 'http://x').pathname);
        if (!existsSync(path)) return res.writeHead(404).end();
        res.writeHead(200, { 'content-type': path.endsWith('.js') ? 'text/javascript' : path.endsWith('.html') ? 'text/html' : 'application/octet-stream' }).end(readFileSync(path));
      });
      await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
      base = `http://127.0.0.1:${server.address().port}`;
    }

    const profile = join(dir, 'profile');
    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--mute-audio',
      `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
    let port = '', path = '';
    for (let t0 = Date.now(); !path && Date.now() - t0 < 30000; await sleep(25)) {
      const f = join(profile, 'DevToolsActivePort');
      if (existsSync(f)) [port, path = ''] = readFileSync(f, 'utf8').split('\n');
    }
    assert.ok(path, 'Chrome did not start');
    socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((ok, nok) => { socket.onopen = ok; socket.onerror = () => nok(new Error('no connection to Chrome')); });
    let id = 0;
    const pending = new Map();
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { const { ok, nok } = pending.get(m.id); pending.delete(m.id); if (m.error) nok(new Error(m.error.message)); else ok(m.result); }
    };
    const send = (method, params = {}, sessionId) => new Promise((ok, nok) => { const n = ++id; pending.set(n, { ok, nok }); socket.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })); });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: size[0] < 600 }, sessionId);
    await send('Page.navigate', { url: `${base}/${page}?${query}` }, sessionId);
    for (let t0 = Date.now(); Date.now() - t0 < 30000; await sleep(50)) {
      const r = await send('Runtime.evaluate', { expression: "document.getElementById('test-result')?.textContent ?? null", returnByValue: true }, sessionId).catch(() => null);
      if (r?.result?.value != null) {
        const result = JSON.parse(r.result.value);
        assert.ok(!result?.testError, result?.testError);
        return result;
      }
    }
    assert.fail('no result from Chrome within 30 s');
  } finally {
    // Let Chrome stop by itself, with its child processes: after a SIGKILL they can still write in the profile folder.
    if (chrome && chrome.exitCode === null) {
      const stopped = new Promise((ok) => chrome.once('exit', () => ok(true)));
      try { socket.send(JSON.stringify({ id: 0, method: 'Browser.close' })); } catch {}
      if (!(await Promise.race([stopped, sleep(5000)]))) { chrome.kill('SIGKILL'); await Promise.race([stopped, sleep(5000)]); }
    }
    try { socket?.close(); } catch {}
    server?.close();
    // A temporary folder that stays behind must not fail a test, or hide why it failed.
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { console.warn(`${dir}: ${e.message}`); }
  }
}

// Runs in the frame of the app: a fake Schoolwijs that tells the page around it what the app does.
const askingSchoolwijs = (ctx, scores, sheets) => `<script>{
  const tell = (call, data) => parent.postMessage({ call, data }, '*');
  addEventListener('error', (e) => tell('error', e.message));
  addEventListener('unhandledrejection', (e) => tell('error', String(e.reason)));
  // The sheets (bladen) to mark: the next one comes after the reply, as Schoolwijs does it.
  const sheets = ${JSON.stringify(sheets)};
  let read = null, now = null;
  const next = () => {
    const sheet = sheets.shift();
    now = sheet?.id;
    if (!sheet) return tell('done');
    const { width, height, pixels } = sheet.image ?? { width: 1, height: 1, pixels: 'AAAAAA==' };
    const image = new ImageData(Uint8ClampedArray.from(atob(pixels), (c) => c.charCodeAt(0)), width, height);
    read({ data: '', map: [1, 0, 0, 0, 1, 0, 0, 0], ...sheet, image });
  };
  window.Schoolwijs = { connect: async () => ({ context: ${JSON.stringify(ctx)}, ready: () => tell('ready'), exit: () => tell('exit'), progress() {},
    on: (event, listener) => { if (event === 'sheet') { read = listener; setTimeout(next); } return () => {}; },
    reply: async (reply) => { // a reply with a fault also ends the sheet
      if (reply.sheet !== now) throw new Error('NOT_ALLOWED');
      now = null;
      setTimeout(next);
      if (reply.answers.some((a) => a.prompt?.length > 40)) { tell('refused'); throw new Error('INVALID'); }
      tell('reply', reply);
    },
    storage: { get: async () => null, set: async () => {}, remove: async () => {}, keys: async () => [] },
    evidence: { ofClass: async () => { const scores = ${JSON.stringify(scores)}; if (!scores) throw new Error('Geen resultaten'); return scores; } },
    print: {
      pdf: async ({ bytes, filename }) => tell('print.pdf', { bytes, filename }),
      code: async (data) => { // the four corners, and a cell for each 1
        if (!/^[01]{0,170}$/.test(data)) throw new Error('INVALID');
        tell('print.code', data);
        return [[14, 14], [196, 14], [196, 283], [14, 283]].map(([x, y]) => ({ x: x - 3.5, y: y - 3.5, w: 7, h: 7 }))
          .concat([...data].flatMap((bit, i) => (bit === '1' ? [{ x: 23.4 + (i % 51) * 3.2, y: 266.7 + Math.floor(i / 51) * 3.2, w: 3.2, h: 3.2 }] : [])));
      },
    } }) };
}</script>`;

// The page around the app hides it, as Schoolwijs does: no size, another origin. A PDF, exit() or the reply to the last sheet is the end, and nothing may come after it.
const HOST = `<!DOCTYPE html><div hidden><iframe sandbox="allow-scripts" src="app/index.html"></iframe></div><script>
  const calls = [], pdfs = [], codes = [], replies = [], start = performance.now();
  const text = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  addEventListener('message', ({ data: { call, data } }) => {
    calls.push(call === 'error' ? 'error: ' + data : call);
    if (call === 'print.pdf') pdfs.push({ filename: data.filename, bytes: text(data.bytes) });
    if (call === 'print.code') codes.push(data);
    if (call === 'reply') replies.push(data);
    if (!['print.pdf', 'exit', 'done'].includes(call)) return;
    const ms = performance.now() - start;
    setTimeout(() => { const out = document.createElement('pre'); out.id = 'test-result'; out.textContent = JSON.stringify({ calls, pdfs, codes, replies, ms }); document.body.append(out); }, 300);
  });
</script>`;

/**
 * Gives the app a request (verzoek) of Schoolwijs in a hidden frame. Returns its calls in order, its PDFs with `bytes`, the data of its codes
 * and its replies. `scores` is what evidence.ofClass gives, or null when that fails. `sheets` is [{ id, data?, map?, image?: { width, height,
 * pixels (base64) } }].
 */
export async function ask(request, { changes = {}, scores = {}, sheets = [], edit = (t) => t } = {}) {
  const ctx = context({ mode: 'teacher', learner: null, assignment: null, classmates: null, ...changes, request });
  const result = await inChrome({ page: 'host.html', served: true }, (app, dir) => {
    writeFileSync(join(dir, 'host.html'), HOST);
    return edit(app).replace(SDK, () => askingSchoolwijs(ctx, scores, sheets));
  });
  return { ...result, pdfs: result.pdfs.map((pdf) => ({ ...pdf, bytes: Buffer.from(pdf.bytes, 'base64') })) };
}
