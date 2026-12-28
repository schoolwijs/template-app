#!/usr/bin/env node
// Check Schoolwijs hero apps against the rules of https://www.schoolwijs.be/llms.txt (no dependencies, Node ≥ 22).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HELP = `Controleer Schoolwijs hero apps tegen de regels uit https://www.schoolwijs.be/llms.txt.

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
  - het beeld (#stage) blijft tijdens één vraag op dezelfde plaats en even groot, en de letters blijven even groot: vraag, juist,
    tweede kans en uitleg van dezelfde opgave hebben dezelfde plaats, grootte en letters (meer dan 2 px verschil of andere
    letters = fout; het voorbeeld telt niet mee). Op een smal scherm (< 800 px) is het een waarschuwing als de motor de reservering voor die vraag
    opgaf (data-reserve="off"), want dan past de feedback anders niet
  - ?scherm=automatisch: de hele reeks automatisch spelen; complete precies één keer
  - schermafdrukken van ?scherm=feedback op alle formaten in <vakmap>/.check/
  - <vakmap>/screenshot.png = feedback op 1366×550 (voor de notitie)
  Elk probleem eindigt met de query om het na te spelen: [scherm=…&vaardigheid=…&niveau=…&opgave=…], te gebruiken met
  node tools/browser_check.mjs --foto app/index.html "<query>" <formaat> uit.png

Opties:
  --statisch               alleen statische controles (geen Chrome)
  --geen-schermafdruk      screenshot.png niet (over)schrijven
  --lees large|dyslexia    test met de leesvoorkeur van de leerling (uitvoer in .check-<lees>/)
  --modus digibord         test zoals op het digibord: de app krijgt de modus classroom van Schoolwijs, en de checker meet
                           enkel op 1920×870 (uitvoer in .check-digibord/)
  --geluid-uit             test zonder geluid, zoals de voorkeur sound: false
  --set K=V                instelling voor elke meting, als &instelling.K=V (herhaalbaar), bv. --set stroom=b
  --layout <naam>          lay-out voor elke meting, als &indeling=<naam>: naast, gestapeld, podium of eigen
  --items <bestand>        per regel een item-id: test die items ook als vraag, juist, feedback en uitleg op de 5 formaten
  --alle                   toon alle problemen van de matrix, niet enkel de eerste 12
  Met --lees, --modus, --geluid-uit, --set en --layout komt de uitvoer in .check-…/ en blijft screenshot.png ongemoeid.

Exitcode 0 = alles groen, 1 = minstens één fout, 2 = een onbekende optie of een pad dat niet bestaat (de checker
test dan niets). Waarschuwingen laten de exitcode ongemoeid.`;

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHECK_MJS = 'https://www.schoolwijs.be/_sdk/check.mjs';
// The modes of --modus, with their name in the SDK. The other modes of Schoolwijs show a question as the app does standalone.
const MODES = { digibord: 'classroom' };
const BROWSER_CHECK = join(dirname(fileURLToPath(import.meta.url)), 'browser_check.mjs');

class Report {
  constructor(name) {
    this.name = name;
    this.errors = [];
    this.warnings = [];
    this.info = [];
  }

  error(m) {
    this.errors.push(m);
  }

  warn(m) {
    this.warnings.push(m);
  }

  print() {
    console.log(`[${this.errors.length ? 'ROOD ' : 'GROEN'}] ${this.name}`);
    for (const m of this.errors) console.log(`   ✗ ${m}`);
    for (const m of this.warnings) console.log(`   ! ${m}`);
    for (const m of this.info) console.log(`   · ${m}`);
  }
}

/** A value from the JSON of browser_check.mjs as text in a message. */
const text = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? null));

// ------------------------------------------------------------------ static

/** check.mjs of Schoolwijs, with the rules of the upload as they apply today. Gives the path, or the error. */
async function fetchCheckMjs() {
  const own = process.env.SW_CHECK_MJS;
  if (own) return existsSync(own) && statSync(own).isFile() ? { path: own } : { error: `SW_CHECK_MJS: '${own}' bestaat niet` };
  let data;
  try {
    const res = await fetch(CHECK_MJS, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    return { error: `${CHECK_MJS} niet opgehaald (${e.cause?.message ?? e.message}). Zet SW_CHECK_MJS op een check.mjs op je computer` };
  }
  const path = join(tmpdir(), 'schoolwijs-check.mjs');
  const tmp = `${path}.${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
  return { path };
}

function checkUpload(app, checkMjs, r) {
  if (checkMjs.error) {
    r.error(checkMjs.error);
    return;
  }
  const res = spawnSync(process.execPath, [checkMjs.path, app], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
  const before = r.errors.length;
  let list = null;
  for (const line of (res.stdout ?? '').split('\n')) {
    if (line.startsWith('Fouten:')) list = r.errors;
    else if (line.startsWith('Waarschuwingen:')) list = r.warnings;
    else if (line.startsWith('In orde:')) {
      list = r.info;
      r.info.push(line);
    } else if (line.startsWith('Fout: ')) r.error(line.slice('Fout: '.length));
    else if (/^\s*- /.test(line) && list) list.push(line.replace(/^(\s*)- /, '$1'));
    else if (!line.trim()) list = null;
  }
  if (res.status !== 0 && r.errors.length === before) {
    r.error(`check.mjs: ${((res.stdout ?? '') + (res.stderr ?? '') || res.error?.message || '').trim().slice(-500)}`);
  }
}

/** The fields of a variant that the rules of the template use. A variant replaces a field completely. */
const VARIANT_FIELDS = ['cover', 'skills', 'errorTypes', 'milestones', 'settings', 'modes'];

const variantList = (m) => (Array.isArray(m?.variants) ? m.variants.filter((v) => v !== null && typeof v === 'object') : []);

/** The manifest of each app: the bundle with the fields of a variant, or without variants the bundle itself. */
function appManifests(m) {
  const { variants, ...bundle } = m ?? {};
  if (!variantList(m).length) return [bundle];
  return variantList(m).map((v) => ({ ...bundle, ...Object.fromEntries(VARIANT_FIELDS.filter((k) => k in v).map((k) => [k, v[k]])), id: v.id }));
}

/** The manifest, for the rules of the template. An invalid manifest is reported by check.mjs. */
function readManifest(app) {
  try {
    const m = JSON.parse(readFileSync(join(app, 'schoolwijs.json'), 'utf8'));
    return m !== null && typeof m === 'object' && !Array.isArray(m) ? m : null;
  } catch {
    return null;
  }
}

/** The attributes of a tag, with the name in lower case. */
function attributes(tag) {
  const a = {};
  for (const [, name, ...value] of tag.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    a[name.toLowerCase()] = value.find((w) => w !== undefined) ?? '';
  }
  return a;
}

/** The src of each <script type=module src=…> and the content of <script id=sw-keys>. */
function scripts(html) {
  const moduleSrc = [];
  let keys = '';
  for (const [, tag, content] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const a = attributes(tag);
    if (a.type === 'module' && a.src) moduleSrc.push(a.src);
    if (a.id === 'sw-keys') keys += content;
  }
  return { moduleSrc, keys };
}

// A brace too many or too few: the browser then skips the next rule, or all rules after it, without an error.
function checkStyles(html, r) {
  const blank = (x) => x.replace(/[^\n]/g, ' ');
  for (const m of html.matchAll(/(<style\b[^>]*>)([\s\S]*?)<\/style>/gi)) {
    const css = m[2].replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, blank);
    const first = html.slice(0, m.index + m[1].length).split('\n').length;
    const open = [];
    let line = first;
    for (const c of css) {
      if (c === '\n') line++;
      else if (c === '{') open.push(line);
      else if (c === '}' && !open.pop()) { r.error(`CSS: een } te veel op regel ${line}. De browser slaat de regel erna over`); return; }
    }
    if (open.length) r.error(`CSS: de { op regel ${open[0]} heeft geen }`);
  }
}

function checkHtml(app, m, r) {
  const entry = join(app, m?.entry || 'index.html');
  if (!existsSync(entry)) return;
  const html = readFileSync(entry, 'utf8');
  checkStyles(html, r);
  const p = scripts(html);
  for (const u of p.moduleSrc) {
    if (!u.startsWith('/_sdk/')) r.error(`<script type=module src=${u}>: houd JS inline in index.html (modules laden niet vanaf file://)`);
  }
  if (!html.includes('window.Schoolwijs')) r.error('de app controleert niet of window.Schoolwijs bestaat (moet ook standalone werken)');
  if (!/@media[^{]*min-width:\s*1600px/.test(html)) r.error('geen digibord-media query (min-width: 1600px) and (min-height: 800px) met 1,5× tekst');
  if (!html.includes('data-sw-reading')) r.warn("geen regel voor html[data-sw-reading='large']");
  if (!p.keys.trim()) {
    r.error('geen <script type=application/json id=sw-keys> met de gebruikte sleutels');
    return;
  }
  let s;
  try {
    s = JSON.parse(p.keys);
  } catch (e) {
    r.error(`sw-keys is geen geldige JSON: ${e.message}`);
    return;
  }
  if (!m) return;
  // One index.html serves all variants: the code uses the keys of all variants together.
  for (const kind of ['skills', 'errorTypes', 'milestones', 'settings']) {
    const code = new Set(Array.isArray(s?.[kind]) ? s[kind] : []);
    const manifestKeys = new Set(appManifests(m).flatMap((am) => Object.keys(am[kind] ?? {})));
    const codeOnly = [...code].filter((k) => !manifestKeys.has(k)).sort();
    const manifestOnly = [...manifestKeys].filter((k) => !code.has(k)).sort();
    if (codeOnly.length) r.error(`${kind} in de code maar niet in het manifest: ${codeOnly.join(', ')}`);
    if (manifestOnly.length) r.warn(`${kind} in het manifest maar niet in sw-keys: ${manifestOnly.join(', ')}`);
  }
}

/** The cover of each app. Each file once, also if more variants use it. */
function checkCover(app, m, r) {
  for (const name of new Set(appManifests(m).map((am) => am.cover || 'cover.svg'))) checkSvg(join(app, name), name, r);
}

function checkSvg(path, name, r) {
  if (!existsSync(path)) {
    r.error(`${name} ontbreekt`);
    return;
  }
  const t = readFileSync(path, 'utf8');
  const svg = t.match(/<svg\b[^>]*>/)?.[0];
  if (!svg) {
    r.error(`${name} heeft geen <svg>-element`);
    return;
  }
  if (!/viewBox\s*=\s*"0 0 960 540"/.test(svg)) r.error(`${name}: viewBox moet "0 0 960 540" zijn`);
  if (!/width\s*=\s*"960"/.test(svg) || !/height\s*=\s*"540"/.test(svg)) r.error(`${name}: width/height moeten 960 en 540 zijn`);
  if (/<text\b/.test(t)) r.warn(`${name} bevat <text>: geen titeltekst (Schoolwijs toont de titel al)`);
  if (/(href|src)\s*=\s*"(https?:)?\/\//.test(t) || t.includes('@import') || (t.includes('<image') && !t.includes('data:'))) {
    r.error(`${name} verwijst naar externe bestanden of fonts`);
  }
}

// ------------------------------------------------------------------ dynamic

const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Encodes a value for the query. The characters in `safe` stay, so the query stays readable. */
function encode(value, safe = '') {
  let q = encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  for (const c of safe) q = q.replaceAll(encodeURIComponent(c), c);
  return q;
}

/** The query to replay a screen with browser_check.mjs --foto (with the item if the engine reported it). */
function replay(t) {
  let q = t.query || `scherm=${t.shot}`;
  if (t.item && !q.includes('opgave=')) q += `&opgave=${encode(t.item)}`;
  return q;
}

/** The fixed texts (vaste teksten) of EXERCISE.spokenTexts(): each one has an mp3 file, so it sounds the same on every device. */
function checkSpeech(app, spoken, r) {
  if (!spoken?.length) return;
  const missing = spoken.filter((x) => !x.file || !existsSync(join(app, 'speech', `${x.file}.mp3`)));
  if (!missing.length) {
    r.info.push(`spraak: ${spoken.length} teksten met een mp3`);
    return;
  }
  const names = missing.slice(0, 12).map((x) => `"${x.text}"`).join(', ') + (missing.length > 12 ? ', …' : '');
  r.error(`spraak: ${missing.length} van de ${spoken.length} teksten hebben geen mp3 (${names}). Draai node tools/make_speech.mjs`);
}

function checkDynamic(app, m, r, options, variant = null, first = true) {
  if (!existsSync(CHROME)) {
    r.warn(`Chrome niet gevonden op ${CHROME}: dynamische controle overgeslagen (zet CHROME_BIN)`);
    return;
  }
  const entry = m?.entry || 'index.html';
  const subjectDir = dirname(app);
  const parts = [options.reading ? `lees=${options.reading}` : '', options.soundOff ? 'geluid=uit' : ''];
  const names = [options.reading, options.mode, options.soundOff ? 'geluid-uit' : null];
  for (const kv of options.settingPairs) {
    const i = kv.indexOf('=');
    const [k, v] = [kv.slice(0, i), kv.slice(i + 1)];
    parts.push(`instelling.${k.trim()}=${encode(v.trim(), '[]",:/')}`);
    names.push(slug(`${k}-${v}`));
  }
  if (options.layout) {
    parts.push(`indeling=${options.layout}`);
    names.push(`layout-${slug(options.layout)}`);
  }
  if (process.env.SW_QUERY) {
    parts.push(process.env.SW_QUERY.replace(/^[?&]+/, ''));
    names.push(slug(process.env.SW_QUERY));
  }
  // The screenshot for the note is the one with the default preferences, for variants the one of the first.
  const screenshot = options.screenshot && first && !options.mode && !parts.some(Boolean);
  if (variant) {
    parts.push(`variant=${encode(variant)}`);
    names.push(slug(variant));
  }
  const extra = parts.filter(Boolean).join('&');
  const out = join(subjectDir, `.check${names.filter(Boolean).map((x) => `-${x}`).join('')}`);
  rmSync(out, { recursive: true, force: true });
  const cmd = [BROWSER_CHECK, resolve(app, entry), out];
  let nItems = 0;
  if (options.items) {
    nItems = readFileSync(options.items, 'utf8').split('\n').filter((x) => x.split('#')[0].trim()).length;
    cmd.push('--items', resolve(options.items));
  }
  const res = spawnSync(process.execPath, cmd, {
    encoding: 'utf8',
    timeout: (620 + 20 * nItems) * 1000,
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CHROME_BIN: CHROME, SW_QUERY: extra, SW_MODE: options.mode ? MODES[options.mode] : '' },
  });
  let data;
  try {
    if (res.error) throw res.error;
    data = JSON.parse(res.stdout || '{}');
  } catch (e) {
    r.error(`browsertest mislukt: ${e.message}`);
    return;
  }
  if (data.error) {
    r.error(`browsertest mislukt: ${data.error}`);
    return;
  }
  for (const t of data.results ?? []) {
    const shot = t.shot === 'feedback' && t.hint ? 'tweede kans' : t.shot;
    const where = `${shot} @ ${t.device} ${t.w}×${t.h}`;
    const q = ` [${replay(t)}]`;
    if (!t.ready) r.error(`${where}: de app kwam niet klaar (data-sw-shot-ready ontbreekt)${q}`);
    if (t.errors) r.error(`${where}: JS-fouten ${text(t.errorList)}${q}`);
    for (const c of t.consoleErrors ?? []) r.error(`${where}: console: ${c}${q}`);
    if ((t.width || 0) > t.w + 1) r.error(`${where}: inhoud te breed, de pagina wordt ${t.width} px i.p.v. ${t.w} px (gsm zoomt uit)${q}`);
    if ((t.overflowY || 0) > 2 || (t.overflowX || 0) > 2) r.error(`${where}: past niet zonder scrollen (overloop ${text(t.overflowX)}×${text(t.overflowY)} px)${q}`);
    for (const g of [...(t.clipped ?? []), ...(t.covered ?? []), ...(t.layoutErrors ?? [])]) r.error(`${where}: ${g}${q}`);
    for (const w of t.warnings ?? []) r.warn(`${where}: ${w}${q}`);
  }
  checkSpeech(app, data.spoken, r);
  for (const { skill, level, ids } of data.sameQuestions ?? []) {
    r.warn(`${skill} niveau ${level}: ${ids.join(' en ')} vragen hetzelfde in een andere volgorde. Geef ze dezelfde key, anders komt de vraag twee keer in een reeks`);
  }
  const a = data.autoplay || {};
  let auto;
  try {
    auto = JSON.parse(a.autoplay || '{}');
  } catch {
    auto = {};
  }
  if (!auto || !Object.keys(auto).length) r.error('autoplay: de reeks liep niet tot het einde (data-sw-autoplay ontbreekt)');
  else {
    if (auto.complete !== 1) r.error(`autoplay: sw.complete werd ${text(auto.complete)} keer opgeroepen (moet 1 zijn)`);
    // An engine without a version does not give `questions`, and the classroom screen (digibord) gives no score.
    if (!options.mode && auto.questions !== undefined && (auto.score !== auto.correct || auto.max !== auto.questions)) {
      r.error(`autoplay: de score is ${text(auto.score)} van ${text(auto.max)}, maar ${text(auto.correct)} van de ${text(auto.questions)} vragen waren juist zonder tip`);
    }
    if (a.errors || a.consoleErrors?.length) r.error(`autoplay: fouten ${text(a.errorList)} ${text(a.consoleErrors)}`);
    r.info.push(`autoplay: ${text(auto.answers)} antwoorden (${auto.hints ?? 0} na een tip) in ${text(auto.steps)} stappen, complete=${text(auto.complete)}, ` +
      `mijlpalen=${text(auto.milestones)}, eindniveaus=${text(auto.model)}`);
    if (auto.order) r.info.push(`volgorde: ${text(auto.order)}`);
  }
  const shown = options.showAll ? Infinity : 12;
  const problems = (kind, x) => {
    const probs = x.problems ?? [];
    for (const pr of probs.slice(0, shown)) r.error(`${kind}: ${pr}`);
    if (probs.length > shown) r.error(`${kind}: … en nog ${probs.length - shown} probleem/problemen (alle: --alle)`);
    const warns = x.warnings ?? [];
    for (const w of warns.slice(0, shown)) r.warn(`${kind}: ${w}`);
    if (warns.length > shown) r.warn(`${kind}: … en nog ${warns.length - shown} waarschuwing(en) (alle: --alle)`);
    return probs.length;
  };
  // The app shows the skills of its own manifest: Schoolwijs refuses an answer for another skill.
  const am = appManifests(m).find((x) => x.id === (variant ?? m?.id));
  if (am && Array.isArray(data.skills)) {
    const inManifest = Object.keys(am.skills ?? {});
    const tooMany = data.skills.filter((s) => !inManifest.includes(s));
    const never = inManifest.filter((s) => !data.skills.includes(s));
    if (tooMany.length) r.error(`de app toont vaardigheden die niet in het manifest staan: ${tooMany.join(', ')}. Schoolwijs weigert hun antwoorden.`);
    if (never.length) r.warn(`vaardigheden in het manifest die de app nooit toont: ${never.join(', ')}`);
  }
  const devices = data.devices === 1 ? '1 formaat' : `${text(data.devices)} formaten`;
  const mx = data.matrix || {};
  if (mx.skipped) r.warn(`matrix: ${mx.skipped}`);
  else {
    const n = problems('matrix', mx);
    if (mx.aborted) r.warn('matrix: afgebroken na 520 s (niet alle combinaties gemeten)');
    r.info.push(`matrix: ${text(mx.combinations)} schermen (vaardigheid × niveau × voorbeeld/vraag/juist/tweede kans of feedback/uitleg), ` +
      `${text(mx.measurements)} metingen op ${devices}, ${n} probleem/problemen`);
  }
  const it = data.items;
  if (it) {
    const n = problems('items', it);
    if (it.aborted) r.warn('items: afgebroken (niet alle items gemeten)');
    r.info.push(`items: ${text(it.ids)} items, ${text(it.combinations)} schermen (vraag/juist/feedback/uitleg), ${text(it.measurements)} metingen op ${devices}, ${n} probleem/problemen`);
  }
  const withEach = [options.mode && `modus=${options.mode}`, extra].filter(Boolean);
  if (withEach.length) r.info.push(`elke meting met: ${withEach.join('&')}`);
  const layouts = Object.entries(data.layouts ?? {});
  if (new Set(layouts.map(([, v]) => v)).size > 1) r.info.push(`lay-out: ${layouts.map(([k, v]) => `${k}=${v}`).join(', ')}`);
  else if (layouts.length || data.layout) r.info.push(`lay-out: ${layouts[0]?.[1] || data.layout}`);
  r.info.push(`browsertest: ${text(data.duration)} s, ${text(data.parallel)} pagina's tegelijk`);
  r.info.push(`schermafdrukken: ${out}`);
  if (screenshot) {
    const source = join(out, 'feedback-chromebook-1366x550.png');
    if (existsSync(source)) {
      copyFileSync(source, join(subjectDir, 'screenshot.png'));
      r.info.push(`schermafdruk voor de notitie: ${join(subjectDir, 'screenshot.png')}`);
    }
  }
}

// ------------------------------------------------------------------ main

/** Each folder with schoolwijs.json in or under the paths, without node_modules, .git and the output in .check…/. */
function findApps(paths) {
  const apps = [];
  const search = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
      if (!d.isDirectory() || d.name === 'node_modules' || d.name === '.git' || d.name.startsWith('.check')) continue;
      const sub = join(dir, d.name);
      if (existsSync(join(sub, 'schoolwijs.json'))) apps.push(sub);
      search(sub);
    }
  };
  for (const p of paths.map((x) => resolve(x))) {
    if (existsSync(join(p, 'schoolwijs.json'))) apps.push(p);
    else search(p);
  }
  return apps;
}

function stop(message) {
  console.error(`Gebruik: node tools/check_app.mjs <app-map of map met apps> [...] [opties] (--help voor meer)\ncheck_app.mjs: fout: ${message}`);
  process.exit(2);
}

/**
 * An unknown option or a path that does not exist is an error, not an app folder. So the checker never silently tests
 * something other than asked: zsh passes "--lees large" from a variable as one word.
 */
function readArguments(argv) {
  const options = { paths: [], staticOnly: false, screenshot: true, reading: null, mode: null, soundOff: false, settingPairs: [], layout: null, items: null, showAll: false };
  const flags = { '--statisch': 'staticOnly', '--geluid-uit': 'soundOff', '--alle': 'showAll' };
  const choices = { '--lees': ['large', 'dyslexia'], '--modus': Object.keys(MODES), '--layout': ['naast', 'gestapeld', 'podium', 'eigen'] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      console.log(HELP);
      process.exit(0);
    }
    if (arg === '--') {
      options.paths.push(...argv.slice(i + 1));
      break;
    }
    if (!arg.startsWith('-') || arg === '-') {
      options.paths.push(arg);
      continue;
    }
    const equals = arg.indexOf('=');
    const name = equals > 0 ? arg.slice(0, equals) : arg;
    if (name in flags && equals < 0) options[flags[name]] = true;
    else if (name === '--geen-schermafdruk' && equals < 0) options.screenshot = false;
    else if (['--lees', '--modus', '--set', '--layout', '--items'].includes(name)) {
      const value = equals > 0 ? arg.slice(equals + 1) : argv[++i];
      if (value === undefined) stop(`${name} verwacht een waarde`);
      if (choices[name] && !choices[name].includes(value)) stop(`${name}: kies ${choices[name].join(', ')}, niet '${value}'`);
      if (name === '--lees') options.reading = value;
      if (name === '--modus') options.mode = value;
      if (name === '--layout') options.layout = value;
      if (name === '--items') options.items = value;
      if (name === '--set') {
        if (!/^[A-Za-z0-9_-]+=.*$/.test(value)) stop(`--set verwacht K=V, niet '${value}'`);
        options.settingPairs.push(value);
      }
    } else {
      const hint = arg.includes(' ')
        ? ' Een optie en haar waarde kwamen als één woord binnen: schrijf ze los (--lees large),' +
          ' of zet ze in zsh in een array: opties=(--lees large); check_app.mjs $opties app'
        : '';
      stop(`onbekende optie '${arg}'.${hint}`);
    }
  }
  if (!options.paths.length) stop('geef minstens één app-map');
  if (options.items && !(existsSync(options.items) && statSync(options.items).isFile())) stop(`--items: '${options.items}' bestaat niet`);
  for (const p of options.paths) {
    if (!existsSync(p)) stop(`'${p}' bestaat niet. Geef een app-map (met schoolwijs.json) of een map met apps.`);
    if (!findApps([p]).length) stop(`geen app in '${p}': er staat geen schoolwijs.json in of onder die map.`);
  }
  return options;
}

const options = readArguments(process.argv.slice(2));
const apps = findApps(options.paths);
const checkMjs = await fetchCheckMjs();
const ids = new Map();
let red = 0;
for (const app of apps) {
  const rel = relative(process.cwd(), app);
  const name = rel === '' ? '.' : rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel) ? app : rel;
  const r = new Report(name);
  checkUpload(app, checkMjs, r);
  const m = readManifest(app);
  // The id of the bundle and of each variant: Schoolwijs refuses an id that is already in another folder.
  for (const id of new Set([m?.id, ...appManifests(m).map((am) => am.id)].filter(Boolean))) {
    if (ids.has(id)) r.error(`id '${id}' wordt ook gebruikt door ${ids.get(id)}`);
    ids.set(id, app);
  }
  checkHtml(app, m, r);
  checkCover(app, m, r);
  if (!options.staticOnly) {
    // A variant plays with ?variant=<id>, as standalone. Each message then names the variant.
    const variantIds = variantList(m).map((v) => v.id);
    for (const [n, variantId] of (variantIds.length ? variantIds : [null]).entries()) {
      if (!variantId) {
        checkDynamic(app, m, r, options);
        continue;
      }
      const sub = new Report(name);
      checkDynamic(app, m, sub, options, variantId, n === 0);
      r.errors.push(...sub.errors.map((x) => `variant ${variantId}: ${x}`));
      r.warnings.push(...sub.warnings.map((x) => `variant ${variantId}: ${x}`));
      r.info.push(...sub.info.map((x) => `variant ${variantId}: ${x}`));
    }
  }
  r.print();
  if (r.errors.length) red++;
}
console.log(`\n${apps.length - red}/${apps.length} apps groen`);
process.exitCode = red ? 1 : 0;
