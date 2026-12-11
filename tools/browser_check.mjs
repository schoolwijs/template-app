// Browsertest voor één hero app via het Chrome DevTools-protocol (geen dependencies, Node ≥ 22).
// Gebruik:
//   node browser_check.mjs <pad/naar/index.html> <uitvoermap> [--items <bestand>]
//     de volledige test (zo roept check_app.mjs het op); --items: per regel een item-id
//   node browser_check.mjs --foto <pad/naar/index.html> "<query>" <formaat|BxH> <uit.png>
//     bv. --foto app/index.html "scherm=vraag&vaardigheid=getallenas&niveau=3" gsm /tmp/x.png
//     klik=<css-selector> in de query (herhaalbaar) klikt daarna, in volgorde, op die elementen,
//     met echte muisgebeurtenissen, en wacht telkens kort: bv. "scherm=vraag&vaardigheid=x&klik=.card&klik=.bin"
//   node browser_check.mjs --fotos <pad/naar/index.html> <lijst>
//     per regel query<TAB>formaat<TAB>uit.png (lege regels en regels met # overgeslagen), in één Chrome
// Formaten: digibord, chromebook, ipad-liggend, ipad-staand, gsm (exacte viewport via Emulation, ook 390 px).
// Schrijft JSON naar stdout.
//
// Eén Chrome per oproep, met SW_PARALLEL werkers tegelijk (standaard 4). Elke werker heeft een eigen
// browsercontext; voor elke meting laadt hij de pagina opnieuw, na about:blank en met lege storage.
// SW_QUERY komt bij elke pagina, bv. 'lees=large&instelling.stroom=b'.
//
// Per formaat en per ?scherm=start|voorbeeld|vraag|juist|feedback|uitleg (juist: na een juist antwoord, de korte bevestiging
// of met lezen de feedback; feedback: na een eerste fout; met een tip is dat de
// tweede kans, de vraag opnieuw met de tip en het vorige antwoord, en dan heet het in de meldingen "tweede kans"):
//   - klaar (data-sw-shot-ready), JS-fouten (exceptions + console.error), overloop van de pagina
//   - geknipt: zichtbare tekst, knoppen, kaarten en bakken die buiten het scherm of buiten een
//     ouder met overflow:hidden vallen (dat geeft geen scrollbalk, maar je ziet het niet)
//   - bedekt: een tikbaar element (knop, kaart, bak …) dat buiten zijn container valt of een ander tikbaar element bedekt
//   - layoutFouten: regels van de lay-out (data-layout): gestapeld = beeld ≥ 28 % van de hoogte, podium = beeld en paneel
//     overlappen niet; naast en andere lay-outs: geen extra regels
// Daarna ?scherm=automatisch (hele reeks) en schermafdrukken.
// Matrix: elke vaardigheid × niveau × voorbeeld|vraag|juist|feedback (tweede kans)|uitleg (uit data-sw-matrix van de motor),
// één keer geladen en gemeten op de 5 formaten door de viewport te wijzigen (zoals een iPad draaien).
// Items (--items): elk item als vraag, juist, feedback en uitleg, op dezelfde manier.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// Extra parameters voor elke pagina, bv. SW_QUERY='lees=large' (leesvoorkeur groot) of 'geluid=uit'
const EXTRA = (process.env.SW_QUERY || '').replace(/^[?&]/, '');
const PARALLEL = Math.max(1, Math.min(16, Number(process.env.SW_PARALLEL) || 4));
const FORMATEN = [
  [1920, 870, 'digibord'], [1366, 550, 'chromebook'], [1024, 610, 'ipad-liggend'], [768, 870, 'ipad-staand'], [390, 670, 'gsm'],
];
const SHOTS = ['start', 'voorbeeld', 'vraag', 'juist', 'feedback', 'uitleg'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const START = Date.now();
let BUDGET = 520000; // de matrix stopt na 520 s (+ 20 s per item)

// Draait in de pagina: meet overloop, afgeknipte en bedekte elementen.
const METING = `(() => {
  const d = document.documentElement;
  const W = innerWidth, H = innerHeight, T = 2;
  const zichtbaar = (el) => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // tekst zonder .sr-only (een pil heeft de tekst twee keer: zichtbaar en voor schermlezers)
  const tekst = (el) => {
    if (el.closest('.sr-only')) return el.textContent;
    let t = '';
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement.closest('.sr-only')) t += n.data;
    return t;
  };
  const naam = (el) => {
    const t = (tekst(el) || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '') + (t ? ' "' + t + '"' : '');
  };
  const knipt = (s) => /(hidden|clip|auto|scroll)/.test(s.overflow + s.overflowX + s.overflowY);
  const buiten = (r, q) => r.bottom > q.bottom + T || r.right > q.right + T || r.top < q.top - T || r.left < q.left - T;
  const sel = 'main button, main input, main select, main textarea, main h1, main h2, main h3, main p, main li, main label, main .feedback, main [role=button], main td, main th, main :is(.card, .bin, .slot, .fill-slot, .fill-card, .step-number, .step-button, .slider input)';
  const geknipt = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!zichtbaar(el) || el.closest('.sr-only')) continue;
    const r = el.getBoundingClientRect();
    let probleem = null;
    if (r.bottom > H + T || r.right > W + T || r.top < -T || r.left < -T) probleem = 'buiten het scherm';
    else {
      for (let a = el.parentElement; a && a !== d; a = a.parentElement) {
        const st = getComputedStyle(a);
        if (st.display !== 'contents' && knipt(st) && buiten(r, a.getBoundingClientRect())) {
          probleem = 'afgeknipt door ' + naam(a).split(' ')[0];
          break;
        }
      }
    }
    if (probleem) geknipt.push(naam(el) + ': ' + probleem);
    if (geknipt.length >= 6) break;
  }
  // Tikbare elementen: een kaart die uit haar bak schuift, of een knop over een andere knop.
  // (een vergrendeld beeld, na het antwoord, zet pointer-events: none: die kaarten tellen nog mee)
  const tik = [...document.querySelectorAll('main :is(button, [role=button], a[href], input:not([type=hidden]), select, textarea, .card, .bin, .slot, .fill-slot, .fill-card, .step-button, .draggable, .target)')]
    .filter((el) => zichtbaar(el) && !el.closest('.sr-only') && (getComputedStyle(el).pointerEvents !== 'none' || el.closest('.is-locked')));
  const vak = tik.map((el) => el.getBoundingClientRect());
  const meld = new Map();
  const voeg = (i, tekst, ernstig) => { const m = meld.get(i) || { delen: [], ernstig: false, ook: 0 }; m.delen.push(tekst); m.ernstig ||= ernstig; meld.set(i, m); return m; };
  // buiten de container: de dichtste ouder die een blok is (afknippen meet de lus hierboven al); per container één melding
  // Een deel van een <svg> (gemeente op een kaart, klem, breukdeel …) volgt de viewBox: geen container-regel, en
  // twee svg-delen mogen tegen of over elkaar liggen (hun rechthoeken overlappen vanzelf).
  const inSvg = (el) => Boolean(el.ownerSVGElement);
  const perContainer = new Map();
  for (let i = 0; i < tik.length; i++) {
    if (inSvg(tik[i])) continue;
    const s = getComputedStyle(tik[i]);
    if (s.position === 'absolute' || s.position === 'fixed' || s.transform !== 'none') continue;
    let c = tik[i].parentElement;
    while (c && c !== d && /^(inline|contents)$/.test(getComputedStyle(c).display)) c = c.parentElement;
    if (!c || c === d || c === document.body || knipt(getComputedStyle(c))) continue;
    if (buiten(vak[i], c.getBoundingClientRect())) perContainer.set(c, [...(perContainer.get(c) || []), i]);
  }
  for (const [c, lijst] of perContainer) voeg(lijst[0], (lijst.length > 1 ? 'vallen' : 'valt') + ' buiten ' + naam(c).split(' ')[0], false).ook = lijst.length - 1;
  // Overlap: de rechthoeken snijden. Wie bovenop ligt, zegt een hit-test op 5×5 punten van de doorsnede (de echte vorm,
  // ook van svg-delen). Is één van beide een svg-deel, dan telt het enkel als ze op een punt allebei geraakt worden.
  const RASTER = [0.1, 0.3, 0.5, 0.7, 0.9];
  let paren = 0;
  for (let i = 0; i < tik.length && paren < 60; i++) {
    for (let j = i + 1; j < tik.length && paren < 60; j++) {
      const a = tik[i], b = tik[j], svg = inSvg(a) || inSvg(b);
      if ((inSvg(a) && inSvg(b)) || a.contains(b) || b.contains(a)) continue;
      const x1 = Math.max(vak[i].left, vak[j].left), x2 = Math.min(vak[i].right, vak[j].right);
      const y1 = Math.max(vak[i].top, vak[j].top), y2 = Math.min(vak[i].bottom, vak[j].bottom);
      if (x2 - x1 <= T || y2 - y1 <= T) continue;
      paren++;
      let aBoven = 0, bBoven = 0;
      for (const fx of RASTER) for (const fy of RASTER) {
        const stapel = document.elementsFromPoint(x1 + fx * (x2 - x1), y1 + fy * (y2 - y1));
        const ia = stapel.findIndex((e) => a.contains(e)), ib = stapel.findIndex((e) => b.contains(e));
        if (ia < 0 || ib < 0) continue;
        if (ia < ib) aBoven++; else bBoven++;
      }
      if (bBoven > aBoven) voeg(j, 'bedekt ' + naam(a), true);
      else if (aBoven) voeg(i, 'bedekt ' + naam(b), true);
      else if (!svg) voeg(i, 'overlapt ' + naam(b), true); // bv. een vergrendeld beeld (pointer-events: none)
    }
  }
  // eerst wat iets bedekt, dan wat enkel uit zijn container steekt; per element één regel
  const bedekt = [...meld].sort((a, b) => b[1].ernstig - a[1].ernstig || a[0] - b[0]).slice(0, 6)
    .map(([i, m]) => naam(tik[i]) + (m.ook ? ' en ' + m.ook + ' andere' : '') + ': ' + m.delen.slice(0, 2).join(', ') + (m.delen.length > 2 ? ' (en nog ' + (m.delen.length - 2) + ')' : ''));
  // Regels die van de lay-out afhangen (data-layout op #practice of main.app; zonder: naast).
  // naast: geen extra regels. gestapeld: het beeld is minstens 28 % van de hoogte (zoals de motor bij grote letters).
  // podium: beeld en paneel overlappen niet. Een andere lay-out: enkel de algemene regels.
  const oefen = document.getElementById('practice');
  const layout = oefen?.dataset.layout || document.querySelector('main.app')?.dataset.layout || 'naast';
  const layoutFouten = [];
  const stage = oefen && !oefen.hidden ? oefen.querySelector('.stage') : null;
  if (stage && zichtbaar(stage)) {
    const sr = stage.getBoundingClientRect();
    if (layout === 'gestapeld' && sr.height < 0.28 * H) layoutFouten.push('het beeld (' + naam(stage).split(' ')[0] + ') is maar ' + Math.round(100 * sr.height / H) + ' % van de hoogte: minstens 28 % bij gestapeld');
    const paneel = oefen.querySelector('.panel');
    if (layout === 'podium' && paneel && zichtbaar(paneel)) {
      const pr = paneel.getBoundingClientRect();
      const x = Math.min(sr.right, pr.right) - Math.max(sr.left, pr.left), y = Math.min(sr.bottom, pr.bottom) - Math.max(sr.top, pr.top);
      if (x > T && y > T) layoutFouten.push('het paneel overlapt het beeld (' + Math.round(x) + '×' + Math.round(y) + ' px): bij podium mag dat niet');
    }
  }
  // Een groot leeg vlak in #practice: de grootste rechthoek waar niets te zien is, zoals een lege wand boven de zwevende kaart
  // in podium. Te zien is: tekst, een bediening, een afbeelding of canvas, de delen van een svg-tekening, en elk vlak met
  // een achtergrond, rand of schaduw (een kaart, een bak). Een lege witte kaart telt dus niet als leeg. De achtergrond van
  // #practice zelf is in podium de scène, en telt niet; in een andere lay-out is het een venster (--app-window, of een eigen
  // kaart rond #practice), en dan is alles erin bedekt. Gemeten op een rooster van ongeveer 90 cellen op de korte zijde.
  const leegVlak = (() => {
    const o = document.getElementById('practice');
    if (!o || o.hidden || !zichtbaar(o)) return null;
    const R = o.getBoundingClientRect();
    const c = Math.max(4, Math.min(R.width, R.height) / 90), nx = Math.ceil(R.width / c), ny = Math.ceil(R.height / c);
    if (nx < 4 || ny < 4) return null;
    const vol = new Uint8Array(nx * ny);
    const dek = (r) => {
      if (r.width < 1 || r.height < 1) return;
      const x0 = Math.max(0, Math.floor((r.left - R.left) / c)), x1 = Math.min(nx, Math.ceil((r.right - R.left) / c));
      const y0 = Math.max(0, Math.floor((r.top - R.top) / c)), y1 = Math.min(ny, Math.ceil((r.bottom - R.top) / c));
      for (let y = y0; y < y1; y++) vol.fill(1, y * nx + x0, y * nx + Math.max(x0, x1));
    };
    const kleur = (v) => Boolean(v) && v !== 'transparent' && !v.split(' ').join('').endsWith(',0)');
    const rand = (s) => ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s['border' + k + 'Width']) > 0 && kleur(s['border' + k + 'Color']) && s['border' + k + 'Style'] !== 'none');
    const MEDIA = new Set(['IMG', 'CANVAS', 'VIDEO', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'PICTURE', 'OBJECT', 'EMBED']);
    const so = getComputedStyle(o);
    if (o.dataset.layout !== 'podium' && (kleur(so.backgroundColor) || so.backgroundImage !== 'none')) return null;
    let n = 0;
    for (const el of o.querySelectorAll('*')) {
      if (++n > 5000) break;
      if (el.ownerSVGElement) { if (el.parentElement === el.ownerSVGElement && !el.ownerSVGElement.ownerSVGElement && !['defs', 'style', 'title', 'desc', 'metadata', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'pattern', 'filter', 'marker', 'symbol'].includes(el.tagName)) dek(el.getBoundingClientRect()); continue; }
      if (el.closest('.sr-only')) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue;
      if (el.tagName === 'svg') continue; // de svg zelf is een doek: enkel wat erop getekend is, telt
      if (MEDIA.has(el.tagName) || kleur(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none' || rand(s)) dek(el.getBoundingClientRect());
    }
    const tw = document.createTreeWalker(o, NodeFilter.SHOW_TEXT);
    const rg = document.createRange();
    for (let x = tw.nextNode(), i = 0; x && i < 3000; x = tw.nextNode(), i++) {
      const p = x.parentElement;
      if (!x.data.trim() || !p || p.ownerSVGElement || p.tagName === 'svg' || p.closest('.sr-only')) continue;
      const s = getComputedStyle(p);
      if (s.visibility === 'hidden' || !p.getClientRects().length) continue;
      rg.selectNodeContents(x);
      for (const r of rg.getClientRects()) dek(r);
    }
    // de grootste lege rechthoek, en de grootste lege wand: minstens een kwart van de breedte en de helft van de hoogte
    // (histogram per rij: zo komt elke maximale lege rechthoek één keer langs)
    const h = new Int32Array(nx), WB = 0.25 * nx, WH = 0.5 * ny;
    let best = { a: 0 }, wand = { a: 0 };
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) h[x] = vol[y * nx + x] ? 0 : h[x] + 1;
      const st = [];
      for (let x = 0; x <= nx; x++) {
        const hx = x < nx ? h[x] : 0;
        let begin = x;
        while (st.length && st[st.length - 1][1] >= hx) {
          const [sx, sh] = st.pop();
          const r = { a: sh * (x - sx), x: sx, w: x - sx, y: y - sh + 1, h: sh };
          if (r.a > best.a) best = r;
          if (r.w >= WB && r.h >= WH && r.a > wand.a) wand = r;
          begin = sx;
        }
        st.push([begin, hx]);
      }
    }
    if (!best.a) return null;
    const maat = (b) => ({ deel: b.a / (nx * ny), breed: b.w / nx, hoog: b.h / ny, px: [Math.round(b.w * c), Math.round(b.h * c)], midden: [(b.x + b.w / 2) / nx, (b.y + b.h / 2) / ny] });
    return { ...maat(best), wand: wand.a ? maat(wand) : null };
  })();
  // de tweede kans (data-phase tip; een oudere motor toonde eerst .feedback.is-tip)
  function oefenFase() { const o = document.getElementById('practice'); return o && !o.hidden ? o.dataset.phase || null : null; }
  // Een groot leeg vlak: een lege wand van minstens een kwart van de breedte en de helft van de hoogte, zoals de lege wand
  // boven de kaart in podium, of een leeg vlak van minstens 40 % van #practice (en een kwart breed en hoog), zoals kleine
  // inhoud midden in een grote scène. De ruimte boven en onder een kaart in het midden, of een lage band boven en onder
  // inhoud in het midden, telt niet. De korte bevestiging na een juist antwoord (data-phase juist) duurt maar even: die ook niet.
  const groot = leegVlak && leegVlak.deel >= 0.4 && leegVlak.breed >= 0.25 && leegVlak.hoog >= 0.25 ? leegVlak : null;
  const w = leegVlak?.wand ?? groot;
  if (w && oefenFase() !== 'juist') {
    const [mx, my] = w.midden;
    const waar = (my < 0.34 ? 'boven' : my > 0.66 ? 'onder' : 'midden') + (mx < 0.34 ? ' links' : mx > 0.66 ? ' rechts' : '');
    layoutFouten.push('groot leeg vlak in #practice, ' + waar + ': ' + w.px[0] + '×' + w.px[1] + ' px (' + Math.round(100 * w.breed) + ' % van de breedte, ' + Math.round(100 * w.hoog) + ' % van de hoogte). Zet de vraag dichter bij het werk, of laat het beeld die plaats gebruiken');
  }
  const antwoord = (window.__swLog || []).find((x) => x.m === 'answer');
  return {
    klaar: d.dataset.swShotReady === '1',
    fouten: Number(d.dataset.swErrors || 0),
    foutLijst: d.dataset.swErrorList || '',
    overloopY: d.scrollHeight - H, overloopX: d.scrollWidth - W,
    geknipt, bedekt, autoplay: d.dataset.swAutoplay || null, breedte: W, hoogte: H, tip: oefenFase() === 'tip' || Boolean(document.querySelector('.feedback.is-tip')),
    item: antwoord && antwoord.p && antwoord.p.item ? String(antwoord.p.item) : null,
    layout, layoutFouten, leegVlak,
  };
})()`;

// ------------------------------------------------------------------ Chrome

class Chrome {
  constructor() { this.id = 0; this.wacht = new Map(); this.sessies = new Map(); }

  async start() {
    this.profiel = mkdtempSync(join(tmpdir(), 'swcdp-'));
    this.proc = spawn(CHROME, [
      // Software-rendering zonder GPU-proces voor het tekenen: 5 à 8 keer minder CPU dan SwiftShader voor alles.
      // WebGL (three.js) blijft werken, via SwiftShader.
      '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update',
      '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--disable-features=BackForwardCache', '--mute-audio', `--user-data-dir=${this.profiel}`, '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore'] });
    // Een eerste start op een nieuwe runner duurt soms meer dan 10 s. Stopt Chrome, dan wacht dit niet langer.
    let gestopt = '';
    this.proc.once('exit', (code, signaal) => { gestopt = signaal || `code ${code}`; });
    const f = join(this.profiel, 'DevToolsActivePort');
    let poort = '', pad = '';
    for (let t0 = Date.now(); !pad && !gestopt && Date.now() - t0 < 30000;) {
      if (existsSync(f)) [poort, pad = ''] = readFileSync(f, 'utf8').split('\n');
      if (!pad) await sleep(25);
    }
    if (gestopt) throw new Error(`Chrome stopte bij de start (${gestopt})`);
    if (!pad) throw new Error('Chrome startte niet binnen 30 s (geen DevToolsActivePort)');
    this.ws = new WebSocket(`ws://127.0.0.1:${poort}${pad}`);
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.wacht.has(m.id)) {
        const { ok, nok } = this.wacht.get(m.id);
        this.wacht.delete(m.id);
        if (m.error) nok(new Error(m.error.message)); else ok(m.result);
      } else if (m.sessionId) this.sessies.get(m.sessionId)?.(m);
    };
    await new Promise((ok, nok) => { this.ws.onopen = ok; this.ws.onerror = () => nok(new Error('geen verbinding met Chrome')); });
  }

  send(method, params = {}, sessionId = undefined, ms = 6000) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((ok, nok) => {
      const t = setTimeout(() => { this.wacht.delete(id); nok(new Error(`time-out op ${method}`)); }, ms);
      this.wacht.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, nok: (e) => { clearTimeout(t); nok(e); } });
    });
  }

  // Een werker: een eigen browsercontext (storage gescheiden van de andere werkers) met één pagina.
  async werker() {
    const ctx = (await this.send('Target.createBrowserContext', { disposeOnDetach: true })).browserContextId;
    const p = new Pagina(this);
    await p.open(ctx);
    return p;
  }

  stop() {
    try { this.proc?.kill('SIGKILL'); } catch {}
    try { if (this.profiel) rmSync(this.profiel, { recursive: true, force: true }); } catch {}
  }
}

class Pagina {
  constructor(chrome) { this.c = chrome; this.consoleFouten = []; }

  async open(ctx) {
    const c = this.c;
    this.ctx = ctx;
    const { targetId } = await c.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx });
    this.sessie = (await c.send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    c.sessies.set(this.sessie, (m) => this.gebeurtenis(m));
    await Promise.all(['Runtime.enable', 'Log.enable', 'Page.enable', 'DOMStorage.enable'].map((m) => this.send(m)));
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  }

  // Voor elke meting: de vorige pagina weg (about:blank, ook window.name leeg), de storage leeg (localStorage,
  // sessionStorage, IndexedDB, caches) en geen oude fouten. Zo begint elke meting met een nieuwe pagina zonder
  // sporen van de vorige. (Een nieuwe target per meting isoleert niet beter, maar maakt de hele test 1,7 keer trager.)
  async schoon() {
    await this.send('Page.navigate', { url: 'about:blank' });
    for (let t0 = Date.now(); Date.now() - t0 < 3000; await sleep(10)) {
      try { if (await this.evalueer("location.href === 'about:blank' && document.readyState === 'complete' && !(window.name = '')", 1000)) break; } catch {}
    }
    await this.send('Storage.clearDataForOrigin', { origin: 'file://', storageTypes: 'all' }).catch(() => {});
    await this.send('DOMStorage.clear', { storageId: { securityOrigin: 'file://', isLocalStorage: false } }).catch(() => {});
    this.consoleFouten = [];
    return this;
  }

  send(method, params = {}, ms = 6000) { return this.c.send(method, params, this.sessie, ms); }

  gebeurtenis(m) {
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      this.consoleFouten.push((d.exception?.description || d.text || 'exception').split('\n')[0].slice(0, 200));
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      const e = m.params.entry;
      if (!(e.url || '').includes('/_sdk/') && !/_sdk/.test(e.text)) this.consoleFouten.push(e.text.slice(0, 200));
    }
    if (m.method === 'Page.javascriptDialogOpening') {
      this.consoleFouten.push(`${m.params.type}()-dialoog geopend: "${m.params.message.slice(0, 60)}" (geblokkeerd in Schoolwijs)`);
      this.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      this.consoleFouten.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    }
  }

  viewport(w, h) { return this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); }

  async evalueer(expression, ms = 6000) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms);
    return r.result?.value;
  }

  // Laad de pagina en wacht tot de motor klaar is (data-sw-shot-ready, bij autoplay ook data-sw-autoplay).
  async laad(url, { limiet = 8000, autoplay = false } = {}) {
    await this.send('Page.navigate', { url });
    const klaar = `(() => { const d = document.documentElement.dataset; return location.href !== 'about:blank' && d.swShotReady === '1' && ${autoplay ? 'Boolean(d.swAutoplay)' : 'true'}; })()`;
    for (let t0 = Date.now(); Date.now() - t0 < limiet;) {
      await sleep(25);
      try { if (await this.evalueer(klaar, 2000)) return true; } catch { /* pagina laadt nog */ }
    }
    return false;
  }

  async meet() {
    try { return await this.evalueer(METING); } catch { return null; }
  }

  // Meet de geladen pagina opnieuw op een ander formaat (zonder herladen).
  async herMeet(w, h) {
    await this.viewport(w, h);
    await sleep(60);
    return this.evalueer(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(${METING}))))`);
  }

  async foto(pad) {
    // Onder load (veel Chromes tegelijk, software-rendering) duurt een frame soms seconden: ruime time-out + 1 herkansing.
    let r;
    try { r = await this.send('Page.captureScreenshot', { format: 'png' }, 30000); }
    catch { r = await this.send('Page.captureScreenshot', { format: 'png' }, 30000); }
    mkdirSync(dirname(pad), { recursive: true });
    writeFileSync(pad, Buffer.from(r.data, 'base64'));
  }

  // Klik in het midden van het eerste element dat bij de selector past (wacht er tot 2 s op), met echte muisgebeurtenissen.
  async klik(selector) {
    const zoek = `(() => {
      let el;
      try { el = document.querySelector(${JSON.stringify(selector)}); } catch { return { fout: 'ongeldige selector' }; }
      if (!el) return null;
      let r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) { el.scrollIntoView({ block: 'center', inline: 'center' }); r = el.getBoundingClientRect(); }
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const boven = document.elementFromPoint(x, y);
      const t = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + [...e.classList].join('.') : '');
      return { x, y, raak: Boolean(boven) && (boven === el || el.contains(boven)), boven: boven ? t(boven) : null };
    })()`;
    let p = null;
    for (let t0 = Date.now(); Date.now() - t0 < 2000; await sleep(100)) {
      p = await this.evalueer(zoek).catch(() => null);
      if (p) break;
    }
    if (!p) return { klik: selector, fout: 'niet gevonden' };
    if (p.fout) return { klik: selector, fout: p.fout };
    const muis = { x: p.x, y: p.y, button: 'left', clickCount: 1, pointerType: 'mouse' };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', buttons: 1, ...muis });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', buttons: 0, ...muis });
    await sleep(300); // animaties na de klik
    await this.evalueer('new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))').catch(() => {});
    return { klik: selector, x: Math.round(p.x), y: Math.round(p.y), ...(p.raak ? {} : { bedektDoor: p.boven }) };
  }

  sluit() {
    this.c.sessies.delete(this.sessie);
    return this.c.send('Target.disposeBrowserContext', { browserContextId: this.ctx }).catch(() => {});
  }
}

// Voer jobs uit met PARALLEL werkers; de resultaten blijven in de volgorde van de jobs.
// Een job krijgt nieuw(): de pagina van zijn werker, schoon voor een nieuwe meting.
async function pool(chrome, jobs, fn) {
  const res = new Array(jobs.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, async () => {
    const p = await chrome.werker();
    try {
      while (i < jobs.length) { const k = i++; res[k] = await fn(jobs[k], () => p.schoon()); }
    } finally { p.sluit(); }
  }));
  return res;
}

const metExtra = (q) => [q.replace(/^[?&]/, ''), EXTRA].filter(Boolean).join('&');

function formaatMaat(formaat) {
  const f = FORMATEN.find((x) => x[2] === formaat);
  const [w, h] = f ?? String(formaat).split('x').map(Number);
  if (!(w > 0 && h > 0)) throw new Error(`onbekend formaat '${formaat}' (${FORMATEN.map((x) => x[2]).join(', ')} of BxH)`);
  return [w, h];
}

// Haal klik=<selector> uit de query (rauw, zodat + en # in een selector blijven staan; & schrijf je als %26).
function splitsKlik(query) {
  const klik = [], rest = [];
  for (const deel of query.replace(/^\?/, '').split('&')) {
    if (deel.startsWith('klik=')) { const s = deel.slice(5); try { klik.push(decodeURIComponent(s)); } catch { klik.push(s); } }
    else if (deel) rest.push(deel);
  }
  return { query: rest.join('&'), klik };
}

// ------------------------------------------------------------------ foto's

async function maakFoto(nieuw, basis, query, formaat, uit) {
  const [w, h] = formaatMaat(formaat);
  const { query: q, klik } = splitsKlik(query);
  const p = await nieuw();
  await p.viewport(w, h);
  const lang = /(^|&)scherm=(automatisch|einde)(&|$)/.test(q);
  await p.laad(`${basis}?${metExtra(q)}`, { limiet: lang ? 15000 : 5000 });
  await sleep(250);
  const kliks = [];
  for (const s of klik) kliks.push(await p.klik(s));
  const meting = await p.meet();
  await p.foto(uit);
  return { foto: uit, meting, consoleFouten: [...p.consoleFouten], ...(klik.length ? { kliks } : {}) };
}

// ------------------------------------------------------------------ volledige test

async function bezoek(p, basis, query, w, h, { rust = 150, autoplay = false } = {}) {
  await p.viewport(w, h);
  await p.laad(`${basis}?${query}`, { limiet: autoplay ? 15000 : 8000, autoplay });
  await sleep(rust); // animaties en fonts
  const meting = await p.meet();
  return { ...(meting || { klaar: false }), consoleFouten: [...new Set(p.consoleFouten)] };
}

async function herMeet(p, w, h) {
  try { return await p.herMeet(w, h); } catch { return null; }
}

// Eén vaardigheid × niveau (of één item): de schermen na elkaar, elk vers geladen, gemeten op de 5 formaten.
async function meetGroep(nieuw, basis, { label, params, shots }) {
  const uit = { combinaties: 0, metingen: 0, problemen: [], afgebroken: false };
  const [w0, h0] = FORMATEN[1];
  let tip = false;
  for (const shot of shots) {
    if (Date.now() - START > BUDGET) { uit.afgebroken = true; break; }
    if (shot === 'uitleg' && !tip) continue; // enkel als er een tip was: dan is de uitleg een apart scherm
    const q = metExtra(`scherm=${shot}&${params}`);
    let waar = `${shot} ${label}`;
    const problemen = [];
    let item = null;
    try {
      const p = await nieuw();
      const eerste = await bezoek(p, basis, q, w0, h0, { rust: 60 });
      if (shot === 'feedback') { tip = eerste.tip; if (tip) waar = `tweede kans ${label}`; } // na een fout met tip: de vraag opnieuw, met de tip
      item = eerste.item;
      uit.combinaties++;
      if (!eerste.klaar) { problemen.push(`${waar}: niet klaar`); continue; }
      if (eerste.fouten || eerste.consoleFouten.length) problemen.push(`${waar}: JS-fouten ${[eerste.foutLijst, ...eerste.consoleFouten].filter(Boolean).join(' | ')}`);
      for (const [w, h, naam] of FORMATEN) {
        const m = await herMeet(p, w, h);
        uit.metingen++;
        if (!m) continue;
        if (m.overloopY > 2 || m.overloopX > 2) problemen.push(`${waar} @ ${naam}: overloop ${m.overloopX}×${m.overloopY} px`);
        if (m.breedte > w + 1) problemen.push(`${waar} @ ${naam}: inhoud te breed, de pagina wordt ${m.breedte} px i.p.v. ${w} px (gsm zoomt uit)`);
        for (const g of m.geknipt) problemen.push(`${waar} @ ${naam}: ${g}`);
        for (const g of [...(m.bedekt || []), ...(m.layoutFouten || [])]) problemen.push(`${waar} @ ${naam}: ${g}`);
      }
    } catch (e) {
      problemen.push(`${waar}: meting mislukt (${String(e?.message || e)})`);
    } finally {
      // De query om het na te spelen (met --foto), met het item als de motor het meldde.
      const naspelen = item && !/(^|&)opgave=/.test(q) ? `${q}&opgave=${encodeURIComponent(item)}` : q;
      for (const pr of problemen) uit.problemen.push(`${pr} [${naspelen}]`);
    }
  }
  return uit;
}

async function volledigeTest(chrome, basis, outDir, itemIds) {
  mkdirSync(outDir, { recursive: true });
  // 1. Elk scherm op elk formaat, en de hele reeks (autoplay duurt het langst: eerst).
  const jobs = [{ shot: 'automatisch', w: 1366, h: 550, naam: 'chromebook' }];
  for (const [w, h, naam] of FORMATEN) for (const shot of SHOTS) jobs.push({ shot, w, h, naam });
  let info = null;
  const gedaan = await pool(chrome, jobs, async ({ shot, w, h, naam }, nieuw) => {
    const query = metExtra(`scherm=${shot}`);
    try {
      const p = await nieuw();
      const r = { shot, w, h, ...(await bezoek(p, basis, query, w, h, { autoplay: shot === 'automatisch' })), formaat: naam, query };
      let pad = null;
      if (shot === 'automatisch') pad = join(outDir, 'einde-chromebook-1366x550.png');
      else if (shot === 'feedback' || shot === 'uitleg' || naam === 'chromebook') pad = join(outDir, `${shot}-${naam}-${w}x${h}.png`);
      if (pad) await p.foto(pad);
      if (!info) { try { info = JSON.parse((await p.evalueer('document.documentElement.dataset.swMatrix || null')) || 'null'); } catch {} }
      return { r, pad };
    } catch (e) {
      return { r: { shot, w, h, klaar: false, formaat: naam, query, consoleFouten: [`meting mislukt: ${String(e?.message || e)}`] }, pad: null };
    }
  });
  const auto = gedaan[0].r;
  const resultaten = gedaan.slice(1).map((x) => x.r);
  const fotos = [...gedaan.slice(1), gedaan[0]].map((x) => x.pad).filter(Boolean); // per formaat de schermen, dan het einde

  // 2. Matrix over alle vaardigheden × niveaus, en de items.
  const matrix = { combinaties: 0, metingen: 0, problemen: [] };
  const items = itemIds ? { ids: itemIds.length, combinaties: 0, metingen: 0, problemen: [] } : null;
  const groepen = [];
  if (!info) matrix.overgeslagen = 'geen data-sw-matrix (motor ouder dan het sjabloon)';
  else {
    const shots = info.example ? ['voorbeeld', 'vraag', 'juist', 'feedback', 'uitleg'] : ['vraag', 'juist', 'feedback', 'uitleg'];
    for (const skill of info.skills) for (let n = 1; n <= info.levels; n++) {
      groepen.push({ doel: matrix, label: `${skill} niveau ${n}`, params: `vaardigheid=${encodeURIComponent(skill)}&niveau=${n}`, shots });
    }
  }
  for (const id of itemIds || []) groepen.push({ doel: items, label: `item ${id}`, params: `opgave=${encodeURIComponent(id)}`, shots: ['vraag', 'juist', 'feedback', 'uitleg'] });
  const res = await pool(chrome, groepen, (g, nieuw) => meetGroep(nieuw, basis, g));
  res.forEach((r, k) => {
    const doel = groepen[k].doel;
    doel.combinaties += r.combinaties;
    doel.metingen += r.metingen;
    doel.problemen.push(...r.problemen);
    if (r.afgebroken) doel.afgebroken = true;
  });
  const layout = resultaten.find((r) => r.shot === 'vraag' && r.formaat === 'chromebook')?.layout || null;
  return { resultaten, autoplay: auto, fotos, matrix, ...(items ? { items } : {}), layout, layouts: info?.layouts || null, skills: info?.skills || null, parallel: PARALLEL, duur: Math.round((Date.now() - START) / 1000) };
}

// ------------------------------------------------------------------ main

function leesItems(pad) {
  return readFileSync(pad, 'utf8').split('\n').map((x) => x.replace(/#.*/, '').trim()).filter(Boolean);
}

async function main(chrome, args) {
  if (args[0] === '--foto') {
    const [, entry, query, formaat, uit] = args;
    if (!uit) throw new Error('gebruik: --foto <index.html> "<query>" <formaat> <uit.png>');
    await chrome.start();
    return (await pool(chrome, [0], (_, nieuw) => maakFoto(nieuw, pathToFileURL(entry).href, query, formaat, uit)))[0];
  }
  if (args[0] === '--fotos') {
    const [, entry, lijst] = args;
    if (!lijst) throw new Error('gebruik: --fotos <index.html> <lijst met per regel query<TAB>formaat<TAB>uit.png>');
    const regels = readFileSync(lijst, 'utf8').split('\n').map((x) => x.replace(/\r$/, '')).filter((x) => x.trim() && !x.trim().startsWith('#'));
    await chrome.start();
    const basis = pathToFileURL(entry).href;
    const fotos = await pool(chrome, regels, async (regel, nieuw) => {
      const [query = '', formaat = '', uit = ''] = regel.split('\t').map((x) => x.trim());
      try {
        if (!uit) throw new Error('verwacht query<TAB>formaat<TAB>uit.png');
        return { query, formaat, ...(await maakFoto(nieuw, basis, query, formaat, uit)) };
      } catch (e) { return { query, formaat, foto: uit || null, fout: String(e?.message || e) }; }
    });
    return { fotos, mislukt: fotos.filter((f) => f.fout).length };
  }
  const pos = [], opties = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--items') opties.items = args[++i];
    else pos.push(args[i]);
  }
  const [entry, outDir] = pos;
  if (!outDir) throw new Error('gebruik: <index.html> <uitvoermap> [--items <bestand>]');
  const itemIds = opties.items ? leesItems(opties.items) : null;
  await chrome.start();
  return volledigeTest(chrome, pathToFileURL(entry).href, outDir, itemIds);
}

const args = process.argv.slice(2);
// Zonder antwoord van Chrome stopt het script na de time-out (20 s extra per item en per foto).
let extraTijd = 0;
try {
  const i = args.indexOf('--items');
  if (i >= 0) extraTijd = 20000 * leesItems(args[i + 1]).length;
  if (args[0] === '--fotos') extraTijd = 20000 * readFileSync(args[2], 'utf8').split('\n').filter((x) => x.trim()).length;
} catch {}
BUDGET += extraTijd;
const chrome = new Chrome();
// Schrijf het resultaat helemaal weg voor het script stopt: op macOS schrijft Node asynchroon naar een pipe, en een
// process.exit() meteen erna knipt de JSON af na 64 kB.
const stop = (uit, code) => { chrome.stop(); process.stdout.write(JSON.stringify(uit), () => process.exit(code)); };
const wachter = setTimeout(() => stop({ fout: `time-out (${Math.round((580000 + extraTijd) / 1000)} s)` }, 2), 580000 + extraTijd);
main(chrome, args)
  .then((uit) => { clearTimeout(wachter); stop(uit, uit?.mislukt ? 2 : 0); })
  .catch((e) => { clearTimeout(wachter); stop({ fout: String(e?.message || e) }, 2); });
