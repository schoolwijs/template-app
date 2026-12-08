// Browsertest voor één hero app via het Chrome DevTools-protocol (geen dependencies, Node ≥ 22).
// Gebruik: node browser_check.mjs <pad/naar/index.html> <uitvoermap>
//          node browser_check.mjs --foto <pad/naar/index.html> "<query>" <formaat|BxH> <uit.png>
//            bv. --foto app/index.html "shot=vraag&skill=getallenas&niveau=3" gsm /tmp/x.png
//            (formaten: digibord, chromebook, ipad-liggend, ipad-staand, gsm; exacte viewport)
// Schrijft JSON naar stdout. Wordt aangeroepen door check_app.py.
//
// Per formaat (exacte viewport via Emulation, ook 390 px breed) en per ?shot=start|voorbeeld|vraag|feedback:
//   - klaar (data-sw-shot-ready), JS-fouten (exceptions + console.error), overloop van de pagina
//   - afgeknipte elementen: zichtbare tekst/knoppen die buiten het scherm of buiten een
//     ouder met overflow:hidden vallen (dat geeft geen scrollbalk, maar je ziet het niet)
// Daarna ?shot=autoplay (hele reeks) en schermafdrukken.
// Matrix: elke vaardigheid × niveau × voorbeeld|vraag|feedback (uit data-sw-matrix van de motor),
// één keer geladen en gemeten op de 5 formaten door de viewport te wijzigen (zoals een iPad draaien).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FOTO = process.argv[2] === '--foto';
const [entry, outDir] = FOTO ? [process.argv[3], null] : process.argv.slice(2, 4);
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// Extra parameters voor elke pagina, bv. SW_QUERY='lees=large' (leesvoorkeur groot) of 'geluid=uit'
const EXTRA = (process.env.SW_QUERY || '').replace(/^[?&]/, '');
const FORMATEN = [
  [1920, 870, 'digibord'], [1366, 550, 'chromebook'], [1024, 610, 'ipad-liggend'], [768, 870, 'ipad-staand'], [390, 670, 'gsm'],
];
const SHOTS = ['start', 'voorbeeld', 'vraag', 'feedback', 'uitleg'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profiel = mkdtempSync(join(tmpdir(), 'swcdp-'));
const proc = spawn(CHROME, [
  '--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', `--user-data-dir=${profiel}`, '--remote-debugging-port=0', 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore'] });

function opruimen() {
  try { proc.kill('SIGKILL'); } catch {}
  try { rmSync(profiel, { recursive: true, force: true }); } catch {}
}

async function devtoolsPoort() {
  const f = join(profiel, 'DevToolsActivePort');
  for (let i = 0; i < 200; i++) {
    if (existsSync(f)) {
      const [poort] = readFileSync(f, 'utf8').split('\n');
      if (poort) return poort;
    }
    await sleep(50);
  }
  throw new Error('Chrome startte niet (geen DevToolsActivePort)');
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.wacht = new Map();
    this.luisteraars = new Set();
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.wacht.has(m.id)) {
        const { ok, nok } = this.wacht.get(m.id);
        this.wacht.delete(m.id);
        if (m.error) nok(new Error(m.error.message)); else ok(m.result);
      } else for (const l of this.luisteraars) l(m);
    };
  }
  open() { return new Promise((ok, nok) => { this.ws.onopen = ok; this.ws.onerror = nok; }); }
  send(method, params = {}, ms = 6000) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((ok, nok) => {
      const t = setTimeout(() => { this.wacht.delete(id); nok(new Error(`time-out op ${method}`)); }, ms);
      this.wacht.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, nok: (e) => { clearTimeout(t); nok(e); } });
    });
  }
}

// Draait in de pagina: meet overloop en afgeknipte elementen.
const METING = `(() => {
  const d = document.documentElement;
  const W = innerWidth, H = innerHeight, T = 2;
  const zichtbaar = (el) => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const naam = (el) => {
    const t = (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '') + (t ? ' "' + t + '"' : '');
  };
  const sel = 'main button, main input, main select, main textarea, main h1, main h2, main h3, main p, main li, main label, main .feedback, main [role=button], main td, main th';
  const geknipt = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!zichtbaar(el) || el.closest('.sr-only')) continue;
    const r = el.getBoundingClientRect();
    let probleem = null;
    if (r.bottom > H + T || r.right > W + T || r.top < -T || r.left < -T) probleem = 'buiten het scherm';
    else {
      for (let a = el.parentElement; a && a !== d; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (/(hidden|clip|auto|scroll)/.test(s.overflow + s.overflowX + s.overflowY)) {
          const ar = a.getBoundingClientRect();
          if (r.bottom > ar.bottom + T || r.right > ar.right + T || r.top < ar.top - T || r.left < ar.left - T) {
            probleem = 'afgeknipt door ' + naam(a).split(' ')[0];
            break;
          }
        }
      }
    }
    if (probleem) geknipt.push(naam(el) + ': ' + probleem);
    if (geknipt.length >= 6) break;
  }
  return {
    klaar: d.dataset.swShotReady === '1',
    fouten: Number(d.dataset.swErrors || 0),
    foutLijst: d.dataset.swErrorList || '',
    overloopY: d.scrollHeight - H, overloopX: d.scrollWidth - W,
    geknipt, autoplay: d.dataset.swAutoplay || null, breedte: W, hoogte: H, tip: Boolean(document.querySelector('.feedback.is-tip')),
  };
})()`;

async function main() {
  const poort = await devtoolsPoort();
  const lijst = await (await fetch(`http://127.0.0.1:${poort}/json/list`)).json();
  const pagina = lijst.find((t) => t.type === 'page');
  const cdp = new CDP(pagina.webSocketDebuggerUrl);
  await cdp.open();
  let consoleFouten = [];
  cdp.luisteraars.add((m) => {
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      consoleFouten.push((d.exception?.description || d.text || 'exception').split('\n')[0].slice(0, 200));
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      const e = m.params.entry;
      if (!(e.url || '').includes('/_sdk/') && !/_sdk/.test(e.text)) consoleFouten.push(e.text.slice(0, 200));
    }
    if (m.method === 'Page.javascriptDialogOpening') {
      consoleFouten.push(`${m.params.type}()-dialoog geopend: "${m.params.message.slice(0, 60)}" (geblokkeerd in Schoolwijs)`);
      cdp.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleFouten.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    }
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Page.enable');

  const basis = pathToFileURL(entry).href;
  async function bezoek(shot, w, h, extra = '', rust = 150) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    consoleFouten = [];
    await cdp.send('Page.navigate', { url: `${basis}?shot=${shot}${extra}${EXTRA ? `&${EXTRA}` : ''}` });
    let meting = null;
    const limiet = shot === 'autoplay' ? 15000 : 8000;
    const t0 = Date.now();
    while (Date.now() - t0 < limiet) {
      await sleep(50);
      try {
        const r = await cdp.send('Runtime.evaluate', { expression: METING, returnByValue: true });
        meting = r.result.value;
        if (meting?.klaar && (shot !== 'autoplay' || meting.autoplay)) break;
      } catch { /* pagina laadt nog */ }
    }
    await sleep(rust); // animaties en fonts
    try {
      const r = await cdp.send('Runtime.evaluate', { expression: METING, returnByValue: true });
      meting = r.result.value;
    } catch {}
    return { shot, w, h, ...(meting || { klaar: false }), consoleFouten: [...new Set(consoleFouten)] };
  }
  async function foto(pad) {
    // Onder load (veel Chromes tegelijk, software-rendering) duurt een frame soms seconden: ruime time-out + 1 herkansing.
    let r;
    try { r = await cdp.send('Page.captureScreenshot', { format: 'png' }, 30000); }
    catch { r = await cdp.send('Page.captureScreenshot', { format: 'png' }, 30000); }
    writeFileSync(pad, Buffer.from(r.data, 'base64'));
  }

  // Meet de geladen pagina opnieuw op een ander formaat (zonder herladen).
  async function herMeet(w, h) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    await sleep(60);
    const r = await cdp.send('Runtime.evaluate', { expression: `new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(${METING}))))`, awaitPromise: true, returnByValue: true });
    return r.result.value;
  }

  if (FOTO) {
    const [, , , , query, formaat, uit] = process.argv;
    const f = FORMATEN.find((x) => x[2] === formaat);
    const [w, h] = f ?? formaat.split('x').map(Number);
    const q = query.replace(/^\?/, '');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    await cdp.send('Page.navigate', { url: `${basis}?${q}${EXTRA ? `&${EXTRA}` : ''}` });
    for (let i = 0; i < 100; i++) {
      await sleep(50);
      try { const r = await cdp.send('Runtime.evaluate', { expression: METING, returnByValue: true }); if (r.result.value?.klaar) break; } catch {}
    }
    await sleep(250);
    const r = await cdp.send('Runtime.evaluate', { expression: METING, returnByValue: true });
    await foto(uit);
    process.stdout.write(JSON.stringify({ foto: uit, meting: r.result.value, consoleFouten }));
    return;
  }

  mkdirSync(outDir, { recursive: true });
  const resultaten = [];
  const fotos = [];
  for (const [w, h, naam] of FORMATEN) {
    for (const shot of SHOTS) {
      const r = await bezoek(shot, w, h);
      r.formaat = naam;
      resultaten.push(r);
      if (shot === 'feedback' || shot === 'uitleg' || naam === 'chromebook') {
        const pad = join(outDir, `${shot}-${naam}-${w}x${h}.png`);
        await foto(pad);
        fotos.push(pad);
      }
    }
  }
  const auto = await bezoek('autoplay', 1366, 550);
  const pad = join(outDir, 'einde-chromebook-1366x550.png');
  await foto(pad);
  fotos.push(pad);

  // Matrix over alle vaardigheden × niveaus
  const matrix = { combinaties: 0, metingen: 0, problemen: [] };
  let info = null;
  try { info = JSON.parse((await cdp.send('Runtime.evaluate', { expression: 'document.documentElement.dataset.swMatrix || null', returnByValue: true })).result.value || 'null'); } catch {}
  if (!info) matrix.overgeslagen = 'geen data-sw-matrix (motor ouder dan het sjabloon)';
  else {
    const shots = info.voorbeeld ? ['voorbeeld', 'vraag', 'feedback'] : ['vraag', 'feedback'];
    const [w0, h0] = FORMATEN[1];
    for (const skill of info.skills) for (let n = 1; n <= info.niveaus; n++) for (const shot of [...shots, 'uitleg']) {
      if (Date.now() - START > 520000) { matrix.afgebroken = true; break; }
      if (shot === 'uitleg' && !matrix.laatsteTip) continue; // enkel als er een tip was: dan is de uitleg een apart scherm
      const eerste = await bezoek(shot, w0, h0, `&skill=${encodeURIComponent(skill)}&niveau=${n}`, 60);
      if (shot === 'feedback') matrix.laatsteTip = eerste.tip;
      matrix.combinaties++;
      const waar = `${shot} ${skill} niveau ${n}`;
      if (!eerste.klaar) { matrix.problemen.push(`${waar}: niet klaar`); continue; }
      if (eerste.fouten || eerste.consoleFouten.length) matrix.problemen.push(`${waar}: JS-fouten ${eerste.foutLijst} ${eerste.consoleFouten.join(' | ')}`);
      for (const [w, h, naam] of FORMATEN) {
        const m = await herMeet(w, h);
        matrix.metingen++;
        if (!m) continue;
        if (m.overloopY > 2 || m.overloopX > 2) matrix.problemen.push(`${waar} @ ${naam}: overloop ${m.overloopX}×${m.overloopY} px`);
        if (m.breedte > w + 1) matrix.problemen.push(`${waar} @ ${naam}: inhoud te breed, de pagina wordt ${m.breedte} px i.p.v. ${w} px (gsm zoomt uit)`);
        for (const g of m.geknipt) matrix.problemen.push(`${waar} @ ${naam}: ${g}`);
      }
    }
  }
  delete matrix.laatsteTip;
  process.stdout.write(JSON.stringify({ resultaten, autoplay: auto, fotos, matrix }));
}

const START = Date.now();
const wachter = setTimeout(() => { process.stdout.write(JSON.stringify({ fout: 'time-out (580 s)' })); opruimen(); process.exit(2); }, 580000);
main().then(() => { clearTimeout(wachter); opruimen(); process.exit(0); })
  .catch((e) => { clearTimeout(wachter); process.stdout.write(JSON.stringify({ fout: String(e?.message || e) })); opruimen(); process.exit(2); });
