#!/usr/bin/env node
// Controleer Schoolwijs hero apps tegen de regels uit https://www.schoolwijs.be/llms.txt (geen dependencies, Node ≥ 22).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HULP = `Controleer Schoolwijs hero apps tegen de regels uit https://www.schoolwijs.be/llms.txt.

Gebruik:
    node tools/check_app.mjs <app-map of map met apps> [...] [opties]

Een app-map is een map met schoolwijs.json, zoals app/ in dit sjabloon.
Geef je een hogere map op, dan worden alle schoolwijs.json eronder gecontroleerd.
De schermafdrukken komen in .check/ naast de app-map.
Heeft schoolwijs.json varianten (variants, schemaVersion 2), dan controleert het elke variant: de sleutels van alle
varianten samen, de cover van elke variant en de browsertest met ?variant=<id> (schermafdrukken in .check-<id>/).

Eerst de regels van de upload, met check.mjs van Schoolwijs: het manifest, de doelcodes, de bestanden en wat niet
werkt in Schoolwijs. De checker haalt check.mjs bij elke start op van Schoolwijs. Met SW_CHECK_MJS=<pad> neemt hij
dat bestand.
Dan de regels van het sjabloon: sleutels (sw-keys-blok == manifest), window.Schoolwijs, de digibord-media query,
data-sw-reading, <script type=module src> en cover.svg.
Dynamisch (headless Chrome, uit te schakelen met --statisch):
  - ?scherm=start|voorbeeld|vraag|juist|feedback|uitleg op 1920×870, 1366×550, 1024×610, 768×870 en 390×670 (feedback: na een
    eerste fout; met een tip is dat de tweede kans, de vraag opnieuw met de tip en het vorige antwoord)
    (exacte viewport via het DevTools-protocol, zie browser_check.mjs):
    geen overloop, geen afgeknipte tekst/knoppen, geen kaart of knop die buiten haar container valt of een
    andere bedekt, geen JS- of consolefouten; per lay-out (data-layout): gestapeld = beeld ≥ 28 % van de
    hoogte, podium = beeld en paneel overlappen niet; geen groot leeg vlak in #practice (een lege wand van ≥ 25 %
    van de breedte en ≥ 50 % van de hoogte, of ≥ 40 % van het vlak)
  - ?scherm=automatisch: de hele reeks automatisch spelen; complete precies één keer
  - schermafdrukken van ?scherm=feedback op alle formaten in <vakmap>/.check/
  - <vakmap>/schermafdruk.png = feedback op 1366×550 (voor de notitie)
  Elk probleem eindigt met de query om het na te spelen: [scherm=…&vaardigheid=…&niveau=…&opgave=…], te gebruiken met
  node tools/browser_check.mjs --foto app/index.html "<query>" <formaat> uit.png

Opties:
  --statisch               alleen statische controles (geen Chrome)
  --geen-schermafdruk      schermafdruk.png niet (over)schrijven
  --lees large|dyslexia    test met de leesvoorkeur van de leerling (uitvoer in .check-<lees>/)
  --geluid-uit             test zonder geluid, zoals de voorkeur sound: false
  --set K=V                instelling voor elke meting, als &instelling.K=V (herhaalbaar), bv. --set stroom=b
  --layout <naam>          lay-out voor elke meting, als &indeling=<naam>: naast, gestapeld, podium of eigen
  --items <bestand>        per regel een item-id: test die items ook als vraag, juist, feedback en uitleg op de 5 formaten
  --alle                   toon alle problemen van de matrix, niet enkel de eerste 12
  Met --lees, --geluid-uit, --set en --layout komt de uitvoer in .check-…/ en blijft schermafdruk.png ongemoeid.

Exitcode 0 = alles groen, 1 = minstens één fout, 2 = een onbekende optie of een pad dat niet bestaat (de checker
test dan niets). Waarschuwingen laten de exitcode ongemoeid.`;

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHECK_MJS = 'https://www.schoolwijs.be/_sdk/check.mjs';
const BROWSER_CHECK = join(dirname(fileURLToPath(import.meta.url)), 'browser_check.mjs');

class Rapport {
  constructor(naam) {
    this.naam = naam;
    this.fouten = [];
    this.waarschuwingen = [];
    this.info = [];
  }

  fout(m) {
    this.fouten.push(m);
  }

  letOp(m) {
    this.waarschuwingen.push(m);
  }

  druk() {
    console.log(`[${this.fouten.length ? 'ROOD ' : 'GROEN'}] ${this.naam}`);
    for (const m of this.fouten) console.log(`   ✗ ${m}`);
    for (const m of this.waarschuwingen) console.log(`   ! ${m}`);
    for (const m of this.info) console.log(`   · ${m}`);
  }
}

/** Een waarde uit de JSON van browser_check.mjs als tekst in een melding. */
const tekst = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? null));

// ------------------------------------------------------------------ statisch

/** check.mjs van Schoolwijs, met de regels van de upload zoals ze vandaag gelden. Geeft het pad, of de fout. */
async function haalCheckMjs() {
  const eigen = process.env.SW_CHECK_MJS;
  if (eigen) return existsSync(eigen) && statSync(eigen).isFile() ? { pad: eigen } : { fout: `SW_CHECK_MJS: '${eigen}' bestaat niet` };
  let data;
  try {
    const res = await fetch(CHECK_MJS, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    return { fout: `${CHECK_MJS} niet opgehaald (${e.cause?.message ?? e.message}). Zet SW_CHECK_MJS op een check.mjs op je computer` };
  }
  const pad = join(tmpdir(), 'schoolwijs-check.mjs');
  const tmp = `${pad}.${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, pad);
  return { pad };
}

function controleerUpload(app, checkMjs, r) {
  if (checkMjs.fout) {
    r.fout(checkMjs.fout);
    return;
  }
  const res = spawnSync(process.execPath, [checkMjs.pad, app], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
  const voor = r.fouten.length;
  let lijst = null;
  for (const regel of (res.stdout ?? '').split('\n')) {
    if (regel.startsWith('Fouten:')) lijst = r.fouten;
    else if (regel.startsWith('Waarschuwingen:')) lijst = r.waarschuwingen;
    else if (regel.startsWith('In orde:')) {
      lijst = r.info;
      r.info.push(regel);
    } else if (regel.startsWith('Fout: ')) r.fout(regel.slice('Fout: '.length));
    else if (/^\s*- /.test(regel) && lijst) lijst.push(regel.replace(/^(\s*)- /, '$1'));
    else if (!regel.trim()) lijst = null;
  }
  if (res.status !== 0 && r.fouten.length === voor) {
    r.fout(`check.mjs: ${((res.stdout ?? '') + (res.stderr ?? '') || res.error?.message || '').trim().slice(-500)}`);
  }
}

/** De velden van een variant die de regels van het sjabloon gebruiken. Een variant vervangt een veld helemaal. */
const VARIANT_VELDEN = ['cover', 'skills', 'errorTypes', 'milestones', 'settings'];

const varianten = (m) => (Array.isArray(m?.variants) ? m.variants.filter((v) => v !== null && typeof v === 'object') : []);

/** Het manifest van elke app: de bundle met de velden van een variant, of zonder varianten de bundle zelf. */
function appManifesten(m) {
  const { variants, ...bundle } = m ?? {};
  if (!varianten(m).length) return [bundle];
  return varianten(m).map((v) => ({ ...bundle, ...Object.fromEntries(VARIANT_VELDEN.filter((k) => k in v).map((k) => [k, v[k]])), id: v.id }));
}

/** Het manifest, voor de regels van het sjabloon. Een ongeldig manifest meldt check.mjs. */
function leesManifest(app) {
  try {
    const m = JSON.parse(readFileSync(join(app, 'schoolwijs.json'), 'utf8'));
    return m !== null && typeof m === 'object' && !Array.isArray(m) ? m : null;
  } catch {
    return null;
  }
}

/** De attributen van een tag, met de naam in kleine letters. */
function attributen(tag) {
  const a = {};
  for (const [, naam, ...waarde] of tag.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    a[naam.toLowerCase()] = waarde.find((w) => w !== undefined) ?? '';
  }
  return a;
}

/** De src van elk <script type=module src=…> en de inhoud van <script id=sw-keys>. */
function scripts(html) {
  const moduleSrc = [];
  let sleutels = '';
  for (const [, tag, inhoud] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const a = attributen(tag);
    if (a.type === 'module' && a.src) moduleSrc.push(a.src);
    if (a.id === 'sw-keys') sleutels += inhoud;
  }
  return { moduleSrc, sleutels };
}

function controleerHtml(app, m, r) {
  const entry = join(app, m?.entry || 'index.html');
  if (!existsSync(entry)) return;
  const html = readFileSync(entry, 'utf8');
  const p = scripts(html);
  for (const u of p.moduleSrc) {
    if (!u.startsWith('/_sdk/')) r.fout(`<script type=module src=${u}>: houd JS inline in index.html (modules laden niet vanaf file://)`);
  }
  if (!html.includes('window.Schoolwijs')) r.fout('de app controleert niet of window.Schoolwijs bestaat (moet ook standalone werken)');
  if (!/@media[^{]*min-width:\s*1600px/.test(html)) r.fout('geen digibord-media query (min-width: 1600px) and (min-height: 800px) met 1,5× tekst');
  if (!html.includes('data-sw-reading')) r.letOp("geen regel voor html[data-sw-reading='large']");
  if (!p.sleutels.trim()) {
    r.fout('geen <script type=application/json id=sw-keys> met de gebruikte sleutels');
    return;
  }
  let s;
  try {
    s = JSON.parse(p.sleutels);
  } catch (e) {
    r.fout(`sw-keys is geen geldige JSON: ${e.message}`);
    return;
  }
  if (!m) return;
  // Eén index.html dient alle varianten: de code gebruikt de sleutels van alle varianten samen.
  for (const soort of ['skills', 'errorTypes', 'milestones', 'settings']) {
    const code = new Set(Array.isArray(s?.[soort]) ? s[soort] : []);
    const mani = new Set(appManifesten(m).flatMap((am) => Object.keys(am[soort] ?? {})));
    const enkelCode = [...code].filter((k) => !mani.has(k)).sort();
    const enkelMani = [...mani].filter((k) => !code.has(k)).sort();
    if (enkelCode.length) r.fout(`${soort} in de code maar niet in het manifest: ${enkelCode.join(', ')}`);
    if (enkelMani.length) r.letOp(`${soort} in het manifest maar niet in sw-keys: ${enkelMani.join(', ')}`);
  }
}

/** De cover van elke app. Elk bestand één keer, ook als meer varianten het gebruiken. */
function controleerCover(app, m, r) {
  for (const naam of new Set(appManifesten(m).map((am) => am.cover || 'cover.svg'))) controleerSvg(join(app, naam), naam, r);
}

function controleerSvg(pad, naam, r) {
  if (!existsSync(pad)) {
    r.fout(`${naam} ontbreekt`);
    return;
  }
  const t = readFileSync(pad, 'utf8');
  const svg = t.match(/<svg\b[^>]*>/)?.[0];
  if (!svg) {
    r.fout(`${naam} heeft geen <svg>-element`);
    return;
  }
  if (!/viewBox\s*=\s*"0 0 960 540"/.test(svg)) r.fout(`${naam}: viewBox moet "0 0 960 540" zijn`);
  if (!/width\s*=\s*"960"/.test(svg) || !/height\s*=\s*"540"/.test(svg)) r.fout(`${naam}: width/height moeten 960 en 540 zijn`);
  if (/<text\b/.test(t)) r.letOp(`${naam} bevat <text>: geen titeltekst (Schoolwijs toont de titel al)`);
  if (/(href|src)\s*=\s*"(https?:)?\/\//.test(t) || t.includes('@import') || (t.includes('<image') && !t.includes('data:'))) {
    r.fout(`${naam} verwijst naar externe bestanden of fonts`);
  }
}

// ------------------------------------------------------------------ dynamisch

const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Codeert een waarde voor de query. De tekens in `veilig` blijven staan, zodat de query leesbaar blijft. */
function codeer(waarde, veilig = '') {
  let q = encodeURIComponent(waarde).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  for (const c of veilig) q = q.replaceAll(encodeURIComponent(c), c);
  return q;
}

/** De query om een scherm na te spelen met browser_check.mjs --foto (met het item als de motor het meldde). */
function naspelen(t) {
  let q = t.query || `scherm=${t.shot}`;
  if (t.item && !q.includes('opgave=')) q += `&opgave=${codeer(t.item)}`;
  return q;
}

function controleerDynamisch(app, m, r, opties, variant = null, eerste = true) {
  if (!existsSync(CHROME)) {
    r.letOp(`Chrome niet gevonden op ${CHROME}: dynamische controle overgeslagen (zet CHROME_BIN)`);
    return;
  }
  const entry = m?.entry || 'index.html';
  const vakmap = dirname(app);
  const delen = [opties.lees ? `lees=${opties.lees}` : '', opties.geluidUit ? 'geluid=uit' : ''];
  const namen = [opties.lees, opties.geluidUit ? 'geluid-uit' : null];
  for (const kv of opties.set) {
    const i = kv.indexOf('=');
    const [k, v] = [kv.slice(0, i), kv.slice(i + 1)];
    delen.push(`instelling.${k.trim()}=${codeer(v.trim(), '[]",:/')}`);
    namen.push(slug(`${k}-${v}`));
  }
  if (opties.layout) {
    delen.push(`indeling=${opties.layout}`);
    namen.push(`layout-${slug(opties.layout)}`);
  }
  if (process.env.SW_QUERY) {
    delen.push(process.env.SW_QUERY.replace(/^[?&]+/, ''));
    namen.push(slug(process.env.SW_QUERY));
  }
  // De schermafdruk voor de notitie is die met de standaardvoorkeuren, bij varianten die van de eerste.
  const schermafdruk = opties.schermafdruk && eerste && !delen.some(Boolean);
  if (variant) {
    delen.push(`variant=${codeer(variant)}`);
    namen.push(slug(variant));
  }
  const extra = delen.filter(Boolean).join('&');
  const uit = join(vakmap, `.check${namen.filter(Boolean).map((x) => `-${x}`).join('')}`);
  rmSync(uit, { recursive: true, force: true });
  const cmd = [BROWSER_CHECK, resolve(app, entry), uit];
  let nItems = 0;
  if (opties.items) {
    nItems = readFileSync(opties.items, 'utf8').split('\n').filter((x) => x.split('#')[0].trim()).length;
    cmd.push('--items', resolve(opties.items));
  }
  const res = spawnSync(process.execPath, cmd, {
    encoding: 'utf8',
    timeout: (620 + 20 * nItems) * 1000,
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CHROME_BIN: CHROME, SW_QUERY: extra },
  });
  let data;
  try {
    if (res.error) throw res.error;
    data = JSON.parse(res.stdout || '{}');
  } catch (e) {
    r.fout(`browsertest mislukt: ${e.message}`);
    return;
  }
  if (data.fout) {
    r.fout(`browsertest mislukt: ${data.fout}`);
    return;
  }
  for (const t of data.resultaten ?? []) {
    const shot = t.shot === 'feedback' && t.tip ? 'tweede kans' : t.shot;
    const waar = `${shot} @ ${t.formaat} ${t.w}×${t.h}`;
    const q = ` [${naspelen(t)}]`;
    if (!t.klaar) r.fout(`${waar}: de app kwam niet klaar (data-sw-shot-ready ontbreekt)${q}`);
    if (t.fouten) r.fout(`${waar}: JS-fouten ${tekst(t.foutLijst)}${q}`);
    for (const c of t.consoleFouten ?? []) r.fout(`${waar}: console: ${c}${q}`);
    if ((t.breedte || 0) > t.w + 1) r.fout(`${waar}: inhoud te breed, de pagina wordt ${t.breedte} px i.p.v. ${t.w} px (gsm zoomt uit)${q}`);
    if ((t.overloopY || 0) > 2 || (t.overloopX || 0) > 2) r.fout(`${waar}: past niet zonder scrollen (overloop ${tekst(t.overloopX)}×${tekst(t.overloopY)} px)${q}`);
    for (const g of [...(t.geknipt ?? []), ...(t.bedekt ?? []), ...(t.layoutFouten ?? [])]) r.fout(`${waar}: ${g}${q}`);
  }
  const a = data.autoplay || {};
  let auto;
  try {
    auto = JSON.parse(a.autoplay || '{}');
  } catch {
    auto = {};
  }
  if (!auto || !Object.keys(auto).length) r.fout('autoplay: de reeks liep niet tot het einde (data-sw-autoplay ontbreekt)');
  else {
    if (auto.complete !== 1) r.fout(`autoplay: evidence.complete werd ${tekst(auto.complete)} keer opgeroepen (moet 1 zijn)`);
    if (a.fouten || a.consoleFouten?.length) r.fout(`autoplay: fouten ${tekst(a.foutLijst)} ${tekst(a.consoleFouten)}`);
    r.info.push(`autoplay: ${tekst(auto.answers)} antwoorden (${auto.hints ?? 0} na een tip) in ${tekst(auto.steps)} stappen, complete=${tekst(auto.complete)}, ` +
      `mijlpalen=${tekst(auto.milestones)}, eindniveaus=${tekst(auto.model)}`);
    if (auto.order) r.info.push(`volgorde: ${tekst(auto.order)}`);
  }
  const toon = opties.alle ? Infinity : 12;
  const problemen = (soort, x) => {
    const probs = x.problemen ?? [];
    for (const pr of probs.slice(0, toon)) r.fout(`${soort}: ${pr}`);
    if (probs.length > toon) r.fout(`${soort}: … en nog ${probs.length - toon} probleem/problemen (alle: --alle)`);
    return probs.length;
  };
  // De app toont de vaardigheden van haar eigen manifest: Schoolwijs weigert een antwoord bij een andere vaardigheid.
  const am = appManifesten(m).find((x) => x.id === (variant ?? m?.id));
  if (am && Array.isArray(data.skills)) {
    const inManifest = Object.keys(am.skills ?? {});
    const teVeel = data.skills.filter((s) => !inManifest.includes(s));
    const nooit = inManifest.filter((s) => !data.skills.includes(s));
    if (teVeel.length) r.fout(`de app toont vaardigheden die niet in het manifest staan: ${teVeel.join(', ')}. Schoolwijs weigert hun antwoorden.`);
    if (nooit.length) r.letOp(`vaardigheden in het manifest die de app nooit toont: ${nooit.join(', ')}`);
  }
  const mx = data.matrix || {};
  if (mx.overgeslagen) r.letOp(`matrix: ${mx.overgeslagen}`);
  else {
    const n = problemen('matrix', mx);
    if (mx.afgebroken) r.letOp('matrix: afgebroken na 520 s (niet alle combinaties gemeten)');
    r.info.push(`matrix: ${tekst(mx.combinaties)} schermen (vaardigheid × niveau × voorbeeld/vraag/juist/tweede kans of feedback/uitleg), ` +
      `${tekst(mx.metingen)} metingen op 5 formaten, ${n} probleem/problemen`);
  }
  const it = data.items;
  if (it) {
    const n = problemen('items', it);
    if (it.afgebroken) r.letOp('items: afgebroken (niet alle items gemeten)');
    r.info.push(`items: ${tekst(it.ids)} items, ${tekst(it.combinaties)} schermen (vraag/juist/feedback/uitleg), ${tekst(it.metingen)} metingen op 5 formaten, ${n} probleem/problemen`);
  }
  if (extra) r.info.push(`elke meting met: ${extra}`);
  const layouts = Object.entries(data.layouts ?? {});
  if (new Set(layouts.map(([, v]) => v)).size > 1) r.info.push(`lay-out: ${layouts.map(([k, v]) => `${k}=${v}`).join(', ')}`);
  else if (layouts.length || data.layout) r.info.push(`lay-out: ${layouts[0]?.[1] || data.layout}`);
  r.info.push(`browsertest: ${tekst(data.duur)} s, ${tekst(data.parallel)} pagina's tegelijk`);
  r.info.push(`schermafdrukken: ${uit}`);
  if (schermafdruk) {
    const bron = join(uit, 'feedback-chromebook-1366x550.png');
    if (existsSync(bron)) {
      copyFileSync(bron, join(vakmap, 'schermafdruk.png'));
      r.info.push(`schermafdruk voor de notitie: ${join(vakmap, 'schermafdruk.png')}`);
    }
  }
}

// ------------------------------------------------------------------ main

/** Elke map met schoolwijs.json in of onder de paden, zonder node_modules, .git en de uitvoer in .check…/. */
function vindApps(paden) {
  const apps = [];
  const zoek = (map) => {
    for (const d of readdirSync(map, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
      if (!d.isDirectory() || d.name === 'node_modules' || d.name === '.git' || d.name.startsWith('.check')) continue;
      const sub = join(map, d.name);
      if (existsSync(join(sub, 'schoolwijs.json'))) apps.push(sub);
      zoek(sub);
    }
  };
  for (const p of paden.map((x) => resolve(x))) {
    if (existsSync(join(p, 'schoolwijs.json'))) apps.push(p);
    else zoek(p);
  }
  return apps;
}

function stop(melding) {
  console.error(`Gebruik: node tools/check_app.mjs <app-map of map met apps> [...] [opties] (--help voor meer)\ncheck_app.mjs: fout: ${melding}`);
  process.exit(2);
}

/**
 * Een onbekende optie of een pad dat niet bestaat is een fout, geen app-map. Zo test de checker nooit stil iets anders
 * dan gevraagd: zsh geeft "--lees large" uit een variabele door als één woord.
 */
function leesArgumenten(argv) {
  const opties = { paden: [], statisch: false, schermafdruk: true, lees: null, geluidUit: false, set: [], layout: null, items: null, alle: false };
  const vlaggen = { '--statisch': 'statisch', '--geluid-uit': 'geluidUit', '--alle': 'alle' };
  const keuzes = { '--lees': ['large', 'dyslexia'], '--layout': ['naast', 'gestapeld', 'podium', 'eigen'] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      console.log(HULP);
      process.exit(0);
    }
    if (arg === '--') {
      opties.paden.push(...argv.slice(i + 1));
      break;
    }
    if (!arg.startsWith('-') || arg === '-') {
      opties.paden.push(arg);
      continue;
    }
    const gelijk = arg.indexOf('=');
    const naam = gelijk > 0 ? arg.slice(0, gelijk) : arg;
    if (naam in vlaggen && gelijk < 0) opties[vlaggen[naam]] = true;
    else if (naam === '--geen-schermafdruk' && gelijk < 0) opties.schermafdruk = false;
    else if (['--lees', '--set', '--layout', '--items'].includes(naam)) {
      const waarde = gelijk > 0 ? arg.slice(gelijk + 1) : argv[++i];
      if (waarde === undefined) stop(`${naam} verwacht een waarde`);
      if (keuzes[naam] && !keuzes[naam].includes(waarde)) stop(`${naam}: kies ${keuzes[naam].join(', ')}, niet '${waarde}'`);
      if (naam === '--lees') opties.lees = waarde;
      if (naam === '--layout') opties.layout = waarde;
      if (naam === '--items') opties.items = waarde;
      if (naam === '--set') {
        if (!/^[A-Za-z0-9_-]+=.*$/.test(waarde)) stop(`--set verwacht K=V, niet '${waarde}'`);
        opties.set.push(waarde);
      }
    } else {
      const hint = arg.includes(' ')
        ? ' Een optie en haar waarde kwamen als één woord binnen: schrijf ze los (--lees large),' +
          ' of zet ze in zsh in een array: opties=(--lees large); check_app.mjs $opties app'
        : '';
      stop(`onbekende optie '${arg}'.${hint}`);
    }
  }
  if (!opties.paden.length) stop('geef minstens één app-map');
  if (opties.items && !(existsSync(opties.items) && statSync(opties.items).isFile())) stop(`--items: '${opties.items}' bestaat niet`);
  for (const p of opties.paden) {
    if (!existsSync(p)) stop(`'${p}' bestaat niet. Geef een app-map (met schoolwijs.json) of een map met apps.`);
    if (!vindApps([p]).length) stop(`geen app in '${p}': er staat geen schoolwijs.json in of onder die map.`);
  }
  return opties;
}

const opties = leesArgumenten(process.argv.slice(2));
const apps = vindApps(opties.paden);
const checkMjs = await haalCheckMjs();
const ids = new Map();
let rood = 0;
for (const app of apps) {
  const rel = relative(process.cwd(), app);
  const naam = rel === '' ? '.' : rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel) ? app : rel;
  const r = new Rapport(naam);
  controleerUpload(app, checkMjs, r);
  const m = leesManifest(app);
  // De id van de bundle en van elke variant: Schoolwijs weigert een id die al in een andere map staat.
  for (const id of new Set([m?.id, ...appManifesten(m).map((am) => am.id)].filter(Boolean))) {
    if (ids.has(id)) r.fout(`id '${id}' wordt ook gebruikt door ${ids.get(id)}`);
    ids.set(id, app);
  }
  controleerHtml(app, m, r);
  controleerCover(app, m, r);
  if (!opties.statisch) {
    // Een variant speelt met ?variant=<id>, zoals standalone. Elke melding noemt dan de variant.
    const vids = varianten(m).map((v) => v.id);
    for (const [n, vid] of (vids.length ? vids : [null]).entries()) {
      if (!vid) {
        controleerDynamisch(app, m, r, opties);
        continue;
      }
      const sub = new Rapport(naam);
      controleerDynamisch(app, m, sub, opties, vid, n === 0);
      r.fouten.push(...sub.fouten.map((x) => `variant ${vid}: ${x}`));
      r.waarschuwingen.push(...sub.waarschuwingen.map((x) => `variant ${vid}: ${x}`));
      r.info.push(...sub.info.map((x) => `variant ${vid}: ${x}`));
    }
  }
  r.druk();
  if (r.fouten.length) rood++;
}
console.log(`\n${apps.length - rood}/${apps.length} apps groen`);
process.exitCode = rood ? 1 : 0;
