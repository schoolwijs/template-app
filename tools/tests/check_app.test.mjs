// Tests van tools/check_app.mjs: node --test 'tools/tests/*.test.mjs'
// Elke test werkt op een kopie van app/. Een nagemaakte check.mjs houdt de tests offline: wat de upload controleert,
// test het platform. De tests in Chrome slaan over als Chrome ontbreekt.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHECKER = join(ROOT, 'tools', 'check_app.mjs');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const mappen = [];
after(() => mappen.forEach((m) => rmSync(m, { recursive: true, force: true })));

function nieuweMap() {
  const map = mkdtempSync(join(tmpdir(), 'sw-check-app-'));
  mappen.push(map);
  return map;
}

/** Een kopie van app/ in `map`, met per bestand een functie die de tekst aanpast. Geeft de map van de app. */
function kopie(aanpassingen = {}, map = nieuweMap(), naam = 'app') {
  const app = join(map, naam);
  cpSync(join(ROOT, 'app'), app, { recursive: true });
  for (const [bestand, pas] of Object.entries(aanpassingen)) {
    const pad = join(app, bestand);
    const oud = readFileSync(pad, 'utf8');
    const nieuw = pas(oud);
    assert.notEqual(nieuw, oud, `de aanpassing van ${bestand} veranderde niets`);
    writeFileSync(pad, nieuw);
  }
  return app;
}

/** Een check.mjs die deze uitvoer geeft, zoals die van Schoolwijs. */
function checkMjs(uitvoer, code = 0) {
  const pad = join(nieuweMap(), 'check.mjs');
  writeFileSync(pad, `process.stdout.write(${JSON.stringify(uitvoer)});\nprocess.exitCode = ${code};\n`);
  return pad;
}

const IN_ORDE = checkMjs('Schoolwijs controleert app\n\nIn orde: "Sjabloon: getallen" (sjabloon-demo), 5 bestanden.\n- Getallen vergelijken: LO 4 · 2.1.7\n\nDeze controle leest enkel de bestanden.\n');

function check(args, env = {}) {
  const res = spawnSync(process.execPath, [CHECKER, ...args], {
    encoding: 'utf8',
    timeout: 600000,
    env: { ...process.env, SW_CHECK_MJS: IN_ORDE, ...env },
  });
  return { code: res.status, uit: res.stdout + res.stderr };
}

/** Controleert zonder Chrome en geeft het rapport. */
const statisch = (app, env) => check([app, '--statisch'], env);

describe('check_app.mjs zonder Chrome', () => {
  test('het sjabloon is groen', () => {
    const { code, uit } = statisch(kopie());
    assert.equal(code, 0, uit);
    assert.match(uit, /\[GROEN\] .*app/);
    assert.match(uit, /· In orde: "Sjabloon: getallen" \(sjabloon-demo\), 5 bestanden\./);
    assert.match(uit, /· Getallen vergelijken: LO 4 · 2\.1\.7/);
    assert.match(uit, /1\/1 apps groen/);
  });

  test('toont de fouten en de waarschuwingen van check.mjs', () => {
    const fouten = checkMjs(
      'Schoolwijs controleert app\n\nFouten: Schoolwijs weigert deze upload.\n- manifest: title: tekst van max 60 tekens\n\n' +
        'Waarschuwingen:\n- index.html: alert() werkt niet in Schoolwijs.\n\nDeze controle leest enkel de bestanden.\n',
      1,
    );
    const { code, uit } = statisch(kopie(), { SW_CHECK_MJS: fouten });
    assert.equal(code, 1, uit);
    assert.match(uit, /\[ROOD \]/);
    assert.match(uit, /✗ manifest: title: tekst van max 60 tekens/);
    assert.match(uit, /! index\.html: alert\(\) werkt niet in Schoolwijs\./);
  });

  test('meldt een check.mjs die faalt zonder fouten te noemen', () => {
    const { code, uit } = statisch(kopie(), { SW_CHECK_MJS: checkMjs('kapot', 1) });
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ check\.mjs: kapot/);
  });

  test('meldt een SW_CHECK_MJS die niet bestaat', () => {
    const { code, uit } = statisch(kopie(), { SW_CHECK_MJS: join(nieuweMap(), 'bestaat-niet.mjs') });
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ SW_CHECK_MJS: '.*bestaat-niet\.mjs' bestaat niet/);
  });

  test('vergelijkt de sleutels in sw-sleutels met het manifest', () => {
    const app = kopie({ 'index.html': (t) => t.replace('"skills": ["vergelijken", "ordenen",', '"skills": ["vergelijken", "extra",') });
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ skills in de code maar niet in het manifest: extra/);
    assert.match(uit, /! skills in het manifest maar niet in sw-sleutels: ordenen/);
  });

  test('eist een blok sw-sleutels', () => {
    const app = kopie({ 'index.html': (t) => t.replace(/<script type="application\/json" id="sw-sleutels">[\s\S]*?<\/script>/, '') });
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ geen <script type=application\/json id=sw-sleutels>/);
  });

  test('meldt een blok sw-sleutels dat geen JSON is', () => {
    const app = kopie({ 'index.html': (t) => t.replace('"skills": [', '"skills": [,') });
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ sw-sleutels is geen geldige JSON/);
  });

  test('eist de media query voor het digibord', () => {
    const app = kopie({ 'index.html': (t) => t.replaceAll(/min-width:\s*1600px/g, 'min-width: 1700px') });
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ geen digibord-media query/);
  });

  test('eist dat de app ook zonder Schoolwijs werkt', () => {
    const app = kopie({ 'index.html': (t) => t.replaceAll('window.Schoolwijs', 'window.Iets') });
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ de app controleert niet of window\.Schoolwijs bestaat/);
  });

  test('waarschuwt zonder regel voor de leesvoorkeur large', () => {
    const app = kopie({ 'index.html': (t) => t.replaceAll('data-sw-reading', 'data-x-reading') });
    const { code, uit } = statisch(app);
    assert.equal(code, 0, uit);
    assert.match(uit, /! geen regel voor html\[data-sw-reading='large'\]/);
  });

  test('weigert een module-script uit een bestand, behalve dat van de SDK', () => {
    const app = kopie({
      'index.html': (t) =>
        t.replace('</head>', '<script type="module" src="lib/extra.js"></script><script type="module" src="/_sdk/v1/x.js"></script></head>'),
    });
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ <script type=module src=lib\/extra\.js>: houd JS inline/);
    assert.doesNotMatch(uit, /src=\/_sdk/);
  });

  test('controleert het formaat van de cover en zoekt er tekst in', () => {
    const app = kopie({ 'cover.svg': (t) => t.replace('viewBox="0 0 960 540"', 'viewBox="0 0 100 100"').replace('</svg>', '<text>Titel</text></svg>') });
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ cover\.svg: viewBox moet "0 0 960 540" zijn/);
    assert.match(uit, /! cover\.svg bevat <text>/);
  });

  test('meldt een cover die ontbreekt', () => {
    const app = kopie();
    rmSync(join(app, 'cover.svg'));
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ cover\.svg ontbreekt/);
  });

  test('vindt de apps onder een map en meldt twee apps met dezelfde id', () => {
    const map = nieuweMap();
    kopie({}, map, 'a');
    kopie({}, map, 'b');
    const { code, uit } = statisch(map);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ id 'sjabloon-demo' wordt ook gebruikt door .*a/);
    assert.match(uit, /1\/2 apps groen/);
  });

  test('slaat node_modules en de uitvoer in .check over', () => {
    const map = nieuweMap();
    kopie({}, map, 'app');
    mkdirSync(join(map, 'node_modules', 'pakket'), { recursive: true });
    kopie({}, join(map, 'node_modules', 'pakket'), 'app');
    mkdirSync(join(map, '.check-large'));
    kopie({}, join(map, '.check-large'), 'app');
    const { code, uit } = statisch(map);
    assert.equal(code, 0, uit);
    assert.match(uit, /1\/1 apps groen/);
  });
});

/** Maakt van het manifest een bundle met twee varianten, die de vaardigheden verdelen. De tweede heeft een eigen cover. */
function metVarianten(pas = (v) => v) {
  return (tekst) => {
    const m = JSON.parse(tekst);
    const kies = (...namen) => Object.fromEntries(namen.map((n) => [n, m.skills[n]]));
    const variants = pas([
      { id: 'getallen-klein', title: 'Getallen tot 100', skills: kies('vergelijken', 'ordenen') },
      { id: 'getallen-groot', title: 'Getallen tot 1000', skills: kies('koppelen', 'sorteren', 'aantikken'), cover: 'cover-groot.svg' },
    ]);
    // Elke variant heeft eigen vaardigheden: de bundle zelf heeft er geen.
    const { skills, ...rest } = m;
    return JSON.stringify({ ...rest, schemaVersion: 2, variants }, null, 2);
  };
}

/** Een app met varianten, met de cover van de tweede variant erbij. */
function bundle(pas, map, naam) {
  const app = kopie({ 'schoolwijs.json': metVarianten(pas) }, map, naam);
  cpSync(join(app, 'cover.svg'), join(app, 'cover-groot.svg'));
  return app;
}

describe('check_app.mjs met varianten', () => {
  test('vergelijkt sw-sleutels met de sleutels van alle varianten samen', () => {
    const { code, uit } = statisch(bundle());
    assert.equal(code, 0, uit);
    assert.doesNotMatch(uit, /sw-sleutels/);
  });

  test('waarschuwt voor een sleutel van een variant die niet in sw-sleutels staat', () => {
    const app = bundle(([klein, groot]) => [klein, { ...groot, skills: { ...groot.skills, schatten: { label: 'Schatten' } } }]);
    const { code, uit } = statisch(app);
    assert.equal(code, 0, uit);
    assert.match(uit, /! skills in het manifest maar niet in sw-sleutels: schatten/);
  });

  test('controleert de cover van elke variant', () => {
    const app = bundle();
    rmSync(join(app, 'cover-groot.svg'));
    const { code, uit } = statisch(app);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ cover-groot\.svg ontbreekt/);
    assert.doesNotMatch(uit, /✗ cover\.svg/);
  });

  test('meldt een id van een variant die al in een andere map staat', () => {
    const map = nieuweMap();
    bundle(undefined, map, 'a');
    kopie({ 'schoolwijs.json': (t) => t.replace('"id": "sjabloon-demo"', '"id": "getallen-groot"') }, map, 'b');
    const { code, uit } = statisch(map);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ id 'getallen-groot' wordt ook gebruikt door .*a/);
  });

  test('toont de apps van de bundle uit check.mjs, met hun vaardigheden', () => {
    const lijst = checkMjs(
      'Schoolwijs controleert app\n\nIn orde: "Sjabloon" (sjabloon-demo), 6 bestanden.\n- "Getallen tot 100" (getallen-klein)\n' +
        '  - Getallen vergelijken: LO 4 · 2.1.7\n\nDeze controle leest enkel de bestanden.\n',
    );
    const { code, uit } = statisch(bundle(), { SW_CHECK_MJS: lijst });
    assert.equal(code, 0, uit);
    assert.match(uit, /· "Getallen tot 100" \(getallen-klein\)\n {3}· {3}Getallen vergelijken: LO 4 · 2\.1\.7/);
  });
});

describe('check_app.mjs: de opties', () => {
  const fout = (args, melding) => {
    const { code, uit } = check(args);
    assert.equal(code, 2, uit);
    assert.match(uit, melding);
    assert.doesNotMatch(uit, /apps groen/);
  };

  test('stopt bij een onbekende optie', () => fout([kopie(), '--onbekend'], /onbekende optie '--onbekend'/));
  test('legt uit wat te doen als een optie en haar waarde één woord zijn', () =>
    fout(['--lees large', kopie()], /onbekende optie '--lees large'\. .*zet ze in zsh in een array/));
  test('stopt bij een map die niet bestaat', () => fout([join(nieuweMap(), 'weg')], /'.*weg' bestaat niet/));
  test('stopt bij een map zonder app', () => fout([nieuweMap()], /geen app in '/));
  test('stopt zonder map', () => fout([], /geef minstens één app-map/));
  test('stopt bij --set zonder =', () => fout([kopie(), '--set', 'stroom'], /--set verwacht K=V, niet 'stroom'/));
  test('stopt bij een onbekende leesvoorkeur', () => fout([kopie(), '--lees', 'groot'], /--lees: kies large, dyslexia, niet 'groot'/));
  test('stopt bij een lay-out zonder waarde', () => fout([kopie(), '--layout'], /--layout verwacht een waarde/));
  test('stopt bij --items met een bestand dat niet bestaat', () =>
    fout([kopie(), '--items', join(nieuweMap(), 'items.txt')], /--items: '.*items\.txt' bestaat niet/));

  test('toont de hulp met --help', () => {
    const { code, uit } = check(['--help']);
    assert.equal(code, 0, uit);
    assert.match(uit, /Gebruik:\n {4}node tools\/check_app\.mjs/);
  });
});

/** Een programma in de plaats van Chrome: een shellscript met deze regels. */
function nepChrome(...regels) {
  const pad = join(nieuweMap(), 'chrome');
  writeFileSync(pad, `#!/bin/sh\n${regels.join('\n')}\n`, { mode: 0o755 });
  return pad;
}

describe('check_app.mjs met een Chrome die moeilijk start', () => {
  test('meldt meteen een Chrome die bij de start stopt', { timeout: 60000 }, () => {
    const t0 = Date.now();
    const { code, uit } = check([kopie(), '--geen-schermafdruk'], { CHROME_BIN: nepChrome('exit 3') });
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ browsertest mislukt: Chrome stopte bij de start \(code 3\)/);
    assert.ok(Date.now() - t0 < 8000, `duurde ${Date.now() - t0} ms`);
  });

  // Op een nieuwe runner van GitHub start Chrome de eerste keer soms pas na meer dan 10 s.
  test('wacht op een Chrome die traag start', { skip: !existsSync(CHROME) && 'Chrome niet gevonden', timeout: 600000 }, () => {
    const traag = nepChrome('sleep 12', `exec "${CHROME}" "$@"`);
    const { code, uit } = check([kopie(), '--geen-schermafdruk'], { CHROME_BIN: traag });
    assert.equal(code, 0, uit);
    assert.match(uit, /· matrix: \d+ schermen .*, 0 probleem\/problemen/);
  });
});

describe('check_app.mjs in Chrome', { skip: existsSync(CHROME) ? false : `Chrome niet gevonden op ${CHROME} (zet CHROME_BIN)` }, () => {
  test('het sjabloon past op elk formaat', { timeout: 600000 }, () => {
    const app = kopie();
    const { code, uit } = check([app, '--geen-schermafdruk']);
    assert.equal(code, 0, uit);
    assert.match(uit, /· matrix: \d+ schermen .*, 0 probleem\/problemen/);
    assert.match(uit, /· autoplay: .*complete=1/);
    assert.ok(existsSync(join(dirname(app), '.check', 'feedback-gsm-390x670.png')), 'geen schermafdruk op de gsm');
  });

  test('test elke variant met ?variant=<id>, en maakt de schermafdruk van de eerste', { timeout: 600000 }, () => {
    const app = bundle();
    const { code, uit } = check([app]);
    assert.equal(code, 0, uit);
    assert.match(uit, /· variant getallen-klein: matrix: .*, 0 probleem\/problemen/);
    assert.match(uit, /· variant getallen-groot: matrix: .*, 0 probleem\/problemen/);
    assert.match(uit, /· variant getallen-klein: schermafdruk voor de notitie/);
    assert.doesNotMatch(uit, /variant getallen-groot: schermafdruk voor de notitie/);
    for (const map of ['.check-getallen-klein', '.check-getallen-groot', 'schermafdruk.png']) {
      assert.ok(existsSync(join(dirname(app), map)), `${map} ontbreekt`);
    }
  });

  test('meldt een app die te breed is, met de query om het na te spelen', { timeout: 600000 }, () => {
    const app = kopie({ 'index.html': (t) => t.replace('</style>', 'main { min-width: 2500px }</style>') });
    const { code, uit } = check([app, '--geen-schermafdruk', '--layout', 'gestapeld']);
    assert.equal(code, 1, uit);
    assert.match(uit, /✗ vraag @ digibord 1920×870: past niet zonder scrollen .*\[shot=vraag&layout=gestapeld\]/);
    assert.match(uit, /✗ matrix: … en nog \d+ probleem\/problemen \(alle: --alle\)/);
    assert.ok(existsSync(join(dirname(app), '.check-layout-gestapeld')), 'geen eigen map voor de lay-out');
  });
});
