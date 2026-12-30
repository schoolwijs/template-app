// Runs code inside the engine of app/index.html in headless Chrome, with a fake Schoolwijs (sw) and no network.
// The code runs at the end of the module script, so it can use everything of the engine (ui, settings(), clip, ...).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const HAS_CHROME = existsSync(CHROME);

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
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
  const dir = mkdtempSync(join(tmpdir(), 'sw-engine-'));
  let chrome = null, socket = null;
  try {
    cpSync(join(ROOT, 'app'), join(dir, 'app'), { recursive: true });
    const file = join(dir, 'app', 'index.html');
    let text = edit(readFileSync(file, 'utf8'));
    assert.ok(text.includes(END_OF_ENGINE), 'the end of the engine was not found');
    text = text.replace('<script src="/_sdk/v1.js"></script>', () => fakeSchoolwijs(ctx));
    text = text.replace(END_OF_ENGINE, () => `{ let r; try { r = await (async () => { ${code}\n})(); } catch (e) { r = { testError: String(e?.stack ?? e) }; }
      const out = document.createElement('pre'); out.id = 'test-result'; out.textContent = JSON.stringify(r ?? null); document.body.append(out); }
    ${END_OF_ENGINE}`);
    writeFileSync(file, text);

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
    await send('Page.navigate', { url: `${pathToFileURL(file).href}?${query}` }, sessionId);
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
    // A temporary folder that stays behind must not fail a test, or hide why it failed.
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { console.warn(`${dir}: ${e.message}`); }
  }
}
