// Tests of tools/check_app.mjs: node --test 'tools/tests/*.test.mjs'
// Each test works on a copy of app/. A fake check.mjs keeps the tests offline: what the upload checks
// is the test of the platform. The tests in Chrome are skipped if Chrome is missing.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHECKER = join(ROOT, 'tools', 'check_app.mjs');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const dirs = [];
after(() => dirs.forEach((m) => rmSync(m, { recursive: true, force: true })));

function newDir() {
  const dir = mkdtempSync(join(tmpdir(), 'sw-check-app-'));
  dirs.push(dir);
  return dir;
}

/** A copy of app/ in `dir`, with per file a function that changes the text. Gives the folder of the app. */
function copyApp(edits = {}, dir = newDir(), name = 'app') {
  const app = join(dir, name);
  cpSync(join(ROOT, 'app'), app, { recursive: true });
  for (const [file, edit] of Object.entries(edits)) {
    const path = join(app, file);
    const old = readFileSync(path, 'utf8');
    const fresh = edit(old);
    assert.notEqual(fresh, old, `the edit of ${file} changed nothing`);
    writeFileSync(path, fresh);
  }
  return app;
}

/** A check.mjs that gives this output, like the one of Schoolwijs. */
function checkMjs(output, code = 0) {
  const path = join(newDir(), 'check.mjs');
  writeFileSync(path, `process.stdout.write(${JSON.stringify(output)});\nprocess.exitCode = ${code};\n`);
  return path;
}

const ALL_OK = checkMjs('Schoolwijs controleert app\n\nIn orde: "Sjabloon: getallen" (sjabloon-demo), 5 bestanden.\n- Getallen vergelijken: LO 4 · 2.1.7\n\nDeze controle leest enkel de bestanden.\n');

function check(args, env = {}) {
  const res = spawnSync(process.execPath, [CHECKER, ...args], {
    encoding: 'utf8',
    timeout: 1200000,
    env: { ...process.env, SW_CHECK_MJS: ALL_OK, ...env },
  });
  return { code: res.status, out: res.stdout + res.stderr };
}

/** Checks without Chrome and gives the report. */
const staticOnly = (app, env) => check([app, '--statisch'], env);

describe('check_app.mjs without Chrome', () => {
  test('the template is green', () => {
    const { code, out } = staticOnly(copyApp());
    assert.equal(code, 0, out);
    assert.match(out, /\[GROEN\] .*app/);
    assert.match(out, /· In orde: "Sjabloon: getallen" \(sjabloon-demo\), 5 bestanden\./);
    assert.match(out, /· Getallen vergelijken: LO 4 · 2\.1\.7/);
    assert.match(out, /1\/1 apps groen/);
    assert.doesNotMatch(out, /sw-keys/);
  });

  test('shows the errors and the warnings of check.mjs', () => {
    const errors = checkMjs(
      'Schoolwijs controleert app\n\nFouten: Schoolwijs weigert deze upload.\n- manifest: title: tekst van max 60 tekens\n\n' +
        'Waarschuwingen:\n- index.html: alert() werkt niet in Schoolwijs.\n\nDeze controle leest enkel de bestanden.\n',
      1,
    );
    const { code, out } = staticOnly(copyApp(), { SW_CHECK_MJS: errors });
    assert.equal(code, 1, out);
    assert.match(out, /\[ROOD \]/);
    assert.match(out, /✗ manifest: title: tekst van max 60 tekens/);
    assert.match(out, /! index\.html: alert\(\) werkt niet in Schoolwijs\./);
  });

  test('reports a check.mjs that fails without naming errors', () => {
    const { code, out } = staticOnly(copyApp(), { SW_CHECK_MJS: checkMjs('kapot', 1) });
    assert.equal(code, 1, out);
    assert.match(out, /✗ check\.mjs: kapot/);
  });

  test('reports a SW_CHECK_MJS that does not exist', () => {
    const { code, out } = staticOnly(copyApp(), { SW_CHECK_MJS: join(newDir(), 'bestaat-niet.mjs') });
    assert.equal(code, 1, out);
    assert.match(out, /✗ SW_CHECK_MJS: '.*bestaat-niet\.mjs' bestaat niet/);
  });

  test('compares the keys in sw-keys with the manifest', () => {
    const app = copyApp({ 'index.html': (t) => t.replace('"skills": ["vergelijken", "ordenen",', '"skills": ["vergelijken", "extra",') });
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ skills in de code maar niet in het manifest: extra/);
    assert.match(out, /! skills in het manifest maar niet in sw-keys: ordenen/);
  });

  test('requires a sw-keys block', () => {
    const app = copyApp({ 'index.html': (t) => t.replace(/<script type="application\/json" id="sw-keys">[\s\S]*?<\/script>/, '') });
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ geen <script type=application\/json id=sw-keys>/);
  });

  test('reports a sw-keys block that is not JSON', () => {
    const app = copyApp({ 'index.html': (t) => t.replace('"skills": [', '"skills": [,') });
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ sw-keys is geen geldige JSON/);
  });

  test('requires the media query for the classroom screen (digibord)', () => {
    const app = copyApp({ 'index.html': (t) => t.replaceAll(/min-width:\s*1600px/g, 'min-width: 1700px') });
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ geen digibord-media query/);
  });

  test('requires that the app also works without Schoolwijs', () => {
    const app = copyApp({ 'index.html': (t) => t.replaceAll('window.Schoolwijs', 'window.Iets') });
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ de app controleert niet of window\.Schoolwijs bestaat/);
  });

  test('warns when there is no rule for the reading preference large', () => {
    const app = copyApp({ 'index.html': (t) => t.replaceAll('data-sw-reading', 'data-x-reading') });
    const { code, out } = staticOnly(app);
    assert.equal(code, 0, out);
    assert.match(out, /! geen regel voor html\[data-sw-reading='large'\]/);
  });

  test('refuses a module script from a file, except the one of the SDK', () => {
    const app = copyApp({
      'index.html': (t) =>
        t.replace('</head>', '<script type="module" src="lib/extra.js"></script><script type="module" src="/_sdk/v1/x.js"></script></head>'),
    });
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ <script type=module src=lib\/extra\.js>: houd JS inline/);
    assert.doesNotMatch(out, /src=\/_sdk/);
  });

  test('reports a brace too many or too few in the CSS, with its line', () => {
    const line = (text, part) => text.slice(0, text.indexOf(part)).split('\n').length;
    const css = (rule) => copyApp({ 'index.html': (t) => t.replace('</style>\n</head>', `/* } */ .a::before { content: '}'; }\n${rule}\n</style>\n</head>`) });
    const many = css('.b { color: red; } }'), few = css('.c { color: red;');
    const at = (app, part) => line(readFileSync(join(app, 'index.html'), 'utf8'), part);
    assert.match(staticOnly(many).out, new RegExp(`✗ CSS: een } te veel op regel ${at(many, '.b { color')}\\.`));
    assert.match(staticOnly(few).out, new RegExp(`✗ CSS: de \\{ op regel ${at(few, '.c { color')} heeft geen }`));
    assert.doesNotMatch(staticOnly(css('.d { color: red; }')).out, /CSS:/);
  });

  test('checks the size of the cover and looks for text in it', () => {
    const app = copyApp({ 'cover.svg': (t) => t.replace('viewBox="0 0 960 540"', 'viewBox="0 0 100 100"').replace('</svg>', '<text>Titel</text></svg>') });
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ cover\.svg: viewBox moet "0 0 960 540" zijn/);
    assert.match(out, /! cover\.svg bevat <text>/);
  });

  test('reports a cover that is missing', () => {
    const app = copyApp();
    rmSync(join(app, 'cover.svg'));
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ cover\.svg ontbreekt/);
  });

  test('finds the apps under a folder and reports two apps with the same id', () => {
    const dir = newDir();
    copyApp({}, dir, 'a');
    copyApp({}, dir, 'b');
    const { code, out } = staticOnly(dir);
    assert.equal(code, 1, out);
    assert.match(out, /✗ id 'sjabloon-demo' wordt ook gebruikt door .*a/);
    assert.match(out, /1\/2 apps groen/);
  });

  test('skips node_modules and the output in .check', () => {
    const dir = newDir();
    copyApp({}, dir, 'app');
    mkdirSync(join(dir, 'node_modules', 'pakket'), { recursive: true });
    copyApp({}, join(dir, 'node_modules', 'pakket'), 'app');
    mkdirSync(join(dir, '.check-large'));
    copyApp({}, join(dir, '.check-large'), 'app');
    const { code, out } = staticOnly(dir);
    assert.equal(code, 0, out);
    assert.match(out, /1\/1 apps groen/);
  });
});

/** Turns the bundle into one app with the keys of all variants together, like an app without variants. */
function singleApp(text) {
  const { variants, ...m } = JSON.parse(text);
  const merged = (field) => Object.assign({}, ...variants.map((v) => v[field]));
  return JSON.stringify({ ...m, skills: merged('skills'), milestones: merged('milestones'), settings: merged('settings') }, null, 2);
}

/** Changes the variant with this index in the manifest. */
const editVariant = (i, edit) => (text) => {
  const m = JSON.parse(text);
  m.variants[i] = edit(m.variants[i]);
  return JSON.stringify(m, null, 2);
};

describe('check_app.mjs with variants', () => {
  test('also checks an app without variants', () => {
    const { code, out } = staticOnly(copyApp({ 'schoolwijs.json': singleApp }));
    assert.equal(code, 0, out);
    assert.doesNotMatch(out, /sw-keys/);
  });

  test('warns about a key of a variant that is not in sw-keys', () => {
    const app = copyApp({ 'schoolwijs.json': editVariant(1, (v) => ({ ...v, skills: { ...v.skills, schatten: { label: 'Schatten' } } })) });
    const { code, out } = staticOnly(app);
    assert.equal(code, 0, out);
    assert.match(out, /! skills in het manifest maar niet in sw-keys: schatten/);
  });

  test('checks the cover of each variant', () => {
    const app = copyApp();
    rmSync(join(app, 'cover-1000.svg'));
    const { code, out } = staticOnly(app);
    assert.equal(code, 1, out);
    assert.match(out, /✗ cover-1000\.svg ontbreekt/);
    assert.doesNotMatch(out, /✗ cover\.svg/);
  });

  test('reports an id of a variant that is already in another folder', () => {
    const dir = newDir();
    copyApp({}, dir, 'a');
    copyApp({ 'schoolwijs.json': (t) => singleApp(t).replace('"id": "sjabloon-demo"', '"id": "sjabloon-demo-tot-1000"') }, dir, 'b');
    const { code, out } = staticOnly(dir);
    assert.equal(code, 1, out);
    assert.match(out, /✗ id 'sjabloon-demo-tot-1000' wordt ook gebruikt door .*a/);
  });

  test('shows the apps of the bundle from check.mjs, with their skills (vaardigheden)', () => {
    const list = checkMjs(
      'Schoolwijs controleert app\n\nIn orde: "Sjabloon: getallen" (sjabloon-demo), 6 bestanden.\n- "Sjabloon: getallen tot 100" (sjabloon-demo-tot-100)\n' +
        '  - Getallen vergelijken: LO 4 · 2.1.7\n\nDeze controle leest enkel de bestanden.\n',
    );
    const { code, out } = staticOnly(copyApp(), { SW_CHECK_MJS: list });
    assert.equal(code, 0, out);
    assert.match(out, /· "Sjabloon: getallen tot 100" \(sjabloon-demo-tot-100\)\n {3}· {3}Getallen vergelijken: LO 4 · 2\.1\.7/);
  });
});

describe('check_app.mjs: the options', () => {
  const error = (args, message) => {
    const { code, out } = check(args);
    assert.equal(code, 2, out);
    assert.match(out, message);
    assert.doesNotMatch(out, /apps groen/);
  };

  test('stops at an unknown option', () => error([copyApp(), '--onbekend'], /onbekende optie '--onbekend'/));
  test('explains what to do when an option and its value are one word', () =>
    error(['--lees large', copyApp()], /onbekende optie '--lees large'\. .*zet ze in zsh in een array/));
  test('stops at a folder that does not exist', () => error([join(newDir(), 'weg')], /'.*weg' bestaat niet/));
  test('stops at a folder without an app', () => error([newDir()], /geen app in '/));
  test('stops without a folder', () => error([], /geef minstens één app-map/));
  test('stops at --set without =', () => error([copyApp(), '--set', 'stroom'], /--set verwacht K=V, niet 'stroom'/));
  test('stops at an unknown reading preference', () => error([copyApp(), '--lees', 'groot'], /--lees: kies large, dyslexia, niet 'groot'/));
  test('stops at an unknown mode', () => error([copyApp(), '--modus', 'klas'], /--modus: kies digibord, niet 'klas'/));
  test('stops at a layout without a value', () => error([copyApp(), '--layout'], /--layout verwacht een waarde/));
  test('stops at --items with a file that does not exist', () =>
    error([copyApp(), '--items', join(newDir(), 'items.txt')], /--items: '.*items\.txt' bestaat niet/));

  test('shows the help with --help', () => {
    const { code, out } = check(['--help']);
    assert.equal(code, 0, out);
    assert.match(out, /Gebruik:\n {4}node tools\/check_app\.mjs/);
  });
});

/** A program in place of Chrome: a shell script with these lines. */
function fakeChrome(...lines) {
  const path = join(newDir(), 'chrome');
  writeFileSync(path, `#!/bin/sh\n${lines.join('\n')}\n`, { mode: 0o755 });
  return path;
}

describe('check_app.mjs with a Chrome that starts slowly', () => {
  test('reports a Chrome that stops at the start at once', { timeout: 60000 }, () => {
    const t0 = Date.now();
    const { code, out } = check([copyApp({ 'schoolwijs.json': singleApp }), '--geen-schermafdruk'], { CHROME_BIN: fakeChrome('exit 3') });
    assert.equal(code, 1, out);
    assert.match(out, /✗ browsertest mislukt: Chrome stopte bij de start \(code 3\)/);
    assert.ok(Date.now() - t0 < 8000, `took ${Date.now() - t0} ms`);
  });

  // On a new GitHub runner, Chrome sometimes starts only after more than 10 s the first time.
  test('waits for a Chrome that starts slowly', { skip: !existsSync(CHROME) && 'Chrome not found', timeout: 600000 }, () => {
    const slow = fakeChrome('sleep 12', `exec "${CHROME}" "$@"`);
    const { code, out } = check([copyApp({ 'schoolwijs.json': singleApp }), '--geen-schermafdruk'], { CHROME_BIN: slow });
    assert.equal(code, 0, out);
    assert.match(out, /· matrix: \d+ schermen .*, 0 probleem\/problemen/);
  });
});

describe('check_app.mjs in Chrome', { skip: existsSync(CHROME) ? false : `Chrome not found at ${CHROME} (set CHROME_BIN)` }, () => {
  test('the template fits on every device, in every variant', { timeout: 1200000 }, () => {
    const app = copyApp();
    const { code, out } = check([app]);
    assert.equal(code, 0, out);
    // Each variant shows its own skills: 3 and 4, each with 3 levels and 5 screens.
    assert.match(out, /· variant sjabloon-demo-tot-100: matrix: 45 schermen .*, 0 probleem\/problemen/);
    assert.match(out, /· variant sjabloon-demo-tot-1000: matrix: 60 schermen .*, 0 probleem\/problemen/);
    assert.match(out, /· variant sjabloon-demo-tot-100: autoplay: .*complete=1/);
    assert.match(out, /· variant sjabloon-demo-tot-1000: autoplay: .*complete=1/);
    assert.match(out, /· variant sjabloon-demo-tot-100: spraak: 20 teksten met een mp3/);
    assert.match(out, /· variant sjabloon-demo-tot-100: schermafdruk voor de notitie/);
    assert.doesNotMatch(out, /variant sjabloon-demo-tot-1000: schermafdruk voor de notitie/);
    for (const path of ['.check-sjabloon-demo-tot-100/feedback-gsm-390x670.png', '.check-sjabloon-demo-tot-1000/feedback-gsm-390x670.png', 'screenshot.png']) {
      assert.ok(existsSync(join(dirname(app), path)), `${path} is missing`);
    }
  });

  test('reports a fixed text without an mp3 file', { timeout: 600000 }, () => {
    const app = copyApp({ 'schoolwijs.json': singleApp, 'index.html': (html) => html.replace('FRENCH.slice(1)', "['bonjour', ...FRENCH.slice(1)]") });
    const sept = JSON.parse(/SW_SPEECH = ([\s\S]*);/.exec(readFileSync(join(app, 'speech', 'speech.js'), 'utf8'))[1])['fr-FR'].sept;
    rmSync(join(app, 'speech', `${sept}.mp3`));
    const { code, out } = check([app, '--geen-schermafdruk']);
    assert.equal(code, 1, out);
    assert.match(out, /✗ spraak: 2 van de 21 teksten hebben geen mp3 \("bonjour", "sept"\)\. Draai node tools\/make_speech\.mjs/);
  });

  test('reports a score that does not match the answers', { timeout: 600000 }, () => {
    const app = copyApp({ 'schoolwijs.json': singleApp, 'index.html': (html) => html.replace('const score = state.points;', 'const score = 1;') });
    const { code, out } = check([app, '--geen-schermafdruk']);
    assert.equal(code, 1, out);
    assert.match(out, /autoplay: de score is 1 van 10, maar \d+ van de 10 vragen waren juist zonder tip/);
  });

  test('reports a variant that is not in EXERCISE.variants', { timeout: 600000 }, () => {
    const app = copyApp({ 'schoolwijs.json': singleApp });
    const { code, out } = check([app, '--geen-schermafdruk'], { SW_QUERY: 'variant=weg' });
    assert.equal(code, 1, out);
    assert.match(out, /JS-fouten .*Onbekende variant: weg/);
  });

  test('compares the skills that each variant shows with its manifest', { timeout: 1200000 }, () => {
    const app = copyApp({ 'index.html': (t) => t.replace("variant(['vergelijken', 'ordenen', 'koppelen']", "variant(['vergelijken', 'ordenen', 'sorteren']") });
    const { code, out } = check([app, '--geen-schermafdruk']);
    assert.equal(code, 1, out);
    assert.match(out, /✗ variant sjabloon-demo-tot-100: de app toont vaardigheden die niet in het manifest staan: sorteren\. Schoolwijs weigert hun antwoorden\./);
    assert.match(out, /! variant sjabloon-demo-tot-100: vaardigheden in het manifest die de app nooit toont: koppelen/);
    assert.doesNotMatch(out, /variant sjabloon-demo-tot-1000: (de app toont|vaardigheden in het manifest)/);
  });

  describe('the drawings and the questions', () => {
    // One check of an app with four mistakes: a text outside the drawing, small letters, an id that the hidden start screen also has,
    // and questions without a key.
    let out;
    before(() => {
      const gradient = '<linearGradient id="dm-verloop"><stop stop-color="red"/></linearGradient>';
      const app = copyApp({
        'schoolwijs.json': singleApp,
        'index.html': (t) => t.replace('aria-label="${a} en ${b}">', () => `aria-label="\${a} en \${b}">${gradient}<text x="196" y="60" font-size="12">buiten beeld</text><text x="100" y="10" font-size="2">mini</text>`)
          .replace("return { id, key, skill: 'koppelen'", "return { id, skill: 'koppelen'"),
      });
      out = check([app, '--geen-schermafdruk', '--alle']).out;
    }, { timeout: 1200000 });

    test('a text outside the drawing is an error', () => {
      assert.match(out, /✗ matrix: vraag vergelijken niveau 1 @ gsm: text "buiten beeld": valt buiten de tekening/);
      assert.doesNotMatch(out, /"mini": valt buiten/);
    });

    test('letters under 8 px in a drawing are a warning', () => {
      assert.match(out, /! matrix: vraag vergelijken niveau 1 @ gsm: letters van [\d.]+ px in de tekening \("mini"\): minstens 8 px/);
    });

    test('a color that a hidden drawing also has is an error, after a tap on Start', () => {
      assert.match(out, /✗ na Start @ gsm 390×670: de id "dm-verloop" staat twee keer in de pagina, en de eerste is verborgen.*\[scherm=start&klik=%23startButton\]/);
      assert.doesNotMatch(out, /✗ matrix: .*dm-verloop/);
    });

    test('the same cards in another order without a key are a warning', () => {
      assert.match(out, /! koppelen niveau 1: k1-[\d-]+ en k1-[\d-]+ vragen hetzelfde in een andere volgorde\. Geef ze dezelfde key/);
      assert.doesNotMatch(out, /! (ordenen|vergelijken|sorteren|aantikken) niveau \d: .*vragen hetzelfde/);
    });
  });

  // The stage must keep its place, its size and the letters during one question (vraag, juist, tweede kans, uitleg).
  describe('a stage that jumps', () => {
    const FEEDBACK_MOVES = "#practice[data-phase='feedback'] #stage { transform: translateY(-12px); }";
    /** The template with this CSS at the end of the styles, and a change of the code. */
    const jump = (css, change = (t) => t) =>
      copyApp({ 'schoolwijs.json': singleApp, 'index.html': (t) => change(t).replace('</style>\n</head>', `${css}\n</style>\n</head>`) });
    const run = (app) => check([app, '--geen-schermafdruk', '--alle', '--layout', 'naast']);

    test('reports a stage that moves when the feedback comes', { timeout: 600000 }, () => {
      const { code, out } = run(jump(FEEDBACK_MOVES));
      assert.equal(code, 1, out);
      assert.match(out, /✗ matrix: uitleg \w+ niveau \d @ digibord: Het beeld verspringt tussen vraag en uitleg \(y \d+ → \d+ px\) \[scherm=uitleg&/);
      assert.doesNotMatch(out, /✗ .*tweede kans.*Het beeld verspringt/);
    });

    test('reports letters that change when the feedback comes', { timeout: 600000 }, () => {
      const { code, out } = run(jump("html:has(#practice[data-phase='feedback']) { font-size: 90%; }"));
      assert.equal(code, 1, out);
      assert.match(out, /✗ matrix: uitleg \w+ niveau \d @ chromebook: De letters worden groter of kleiner tussen vraag en uitleg \(16 px → 14\.4 px\)/);
    });

    test('accepts a difference of 2 px or less', { timeout: 600000 }, () => {
      const { code, out } = run(jump("#practice[data-phase='feedback'] #stage { transform: translateY(1.5px); }"));
      assert.equal(code, 0, out);
      assert.doesNotMatch(out, /✗ .*(Het beeld verspringt|De letters worden)/);
    });

    test('on a narrow screen, it is a warning if the engine gave up the reserved space', { timeout: 600000 }, () => {
      // An engine that gives up the reserve on each screen narrower than 800 px.
      const giveUp = (t) => t.replace("practice.querySelector('.feedback-slot') && swSettledTooBig()", "practice.querySelector('.feedback-slot') && (swSettledTooBig() || innerWidth < 800)");
      const { code, out } = run(jump(FEEDBACK_MOVES, giveUp));
      assert.equal(code, 1, out);
      assert.match(out, /✗ matrix: uitleg \w+ niveau \d @ digibord: Het beeld verspringt/);
      assert.match(out, /! matrix: uitleg \w+ niveau \d @ gsm: Het beeld verspringt tussen vraag en uitleg .*Met het gereserveerde vlak past de feedback niet/);
      assert.doesNotMatch(out, /✗ matrix: .* @ (gsm|ipad-staand): Het beeld verspringt/);
    });
  });

  describe('the mode classroom (digibord)', () => {
    const classroom = (app) => check([app, '--geen-schermafdruk', '--alle', '--modus', 'digibord']);

    test('the template fits, on the classroom screen only', { timeout: 600000 }, () => {
      const app = copyApp({ 'schoolwijs.json': singleApp });
      const { code, out } = classroom(app);
      assert.equal(code, 0, out);
      assert.match(out, /· matrix: (\d+) schermen .*, \1 metingen op 1 formaat, 0 probleem\/problemen/);
      assert.match(out, /· autoplay: .*complete=1/);
      assert.match(out, /· elke meting met: modus=digibord/);
      assert.ok(existsSync(join(dirname(app), '.check-digibord', 'feedback-digibord-1920x870.png')), 'no own folder for the mode');
    });

    test('reports a stage that only moves in this mode', { timeout: 1200000 }, () => {
      const css = ".is-classroom #practice[data-phase='feedback'] #stage { transform: translateY(-12px); }";
      const app = copyApp({ 'schoolwijs.json': singleApp, 'index.html': (t) => t.replace('</style>\n</head>', `${css}\n</style>\n</head>`) });
      const standalone = check([app, '--geen-schermafdruk', '--alle']);
      assert.equal(standalone.code, 0, standalone.out);
      const { code, out } = classroom(app);
      assert.equal(code, 1, out);
      assert.match(out, /✗ matrix: uitleg \w+ niveau \d @ digibord: Het beeld verspringt tussen vraag en uitleg/);
    });
  });

  // The panel has no background or border here, and the feedback is high. So during the question (vraag), a big part of the panel is empty.
  describe('the space that the engine keeps for the feedback', () => {
    const WALL = /✗ matrix: vraag [^\n]*groot leeg vlak in #practice/;
    const tall = (extra = '') => {
      const css = `#practice .panel { background: none; border: 0; box-shadow: none; } :is(.feedback, .feedback-reserve) { min-height: 21rem; } ${extra}`;
      const app = copyApp({ 'schoolwijs.json': singleApp, 'index.html': (t) => t.replace('</style>\n</head>', `${css}\n</style>\n</head>`) });
      return check([app, '--geen-schermafdruk', '--alle', '--modus', 'digibord', '--layout', 'naast']).out;
    };

    test('is not a big empty area', { timeout: 600000 }, () => {
      assert.doesNotMatch(tall(), WALL);
    });

    test('is a big empty area without the slot', { timeout: 600000 }, () => {
      assert.match(tall('.feedback-slot { display: none !important; }'), WALL);
    });
  });

  test('reports an app that is too wide, with the query to replay it', { timeout: 600000 }, () => {
    const app = copyApp({ 'schoolwijs.json': singleApp, 'index.html': (t) => t.replace('</style>', 'main { min-width: 2500px }</style>') });
    const { code, out } = check([app, '--geen-schermafdruk', '--layout', 'gestapeld']);
    assert.equal(code, 1, out);
    assert.match(out, /✗ vraag @ digibord 1920×870: past niet zonder scrollen .*\[scherm=vraag&indeling=gestapeld\]/);
    assert.match(out, /✗ matrix: … en nog \d+ probleem\/problemen \(alle: --alle\)/);
    assert.ok(existsSync(join(dirname(app), '.check-layout-gestapeld')), 'no own folder for the layout');
  });
});
