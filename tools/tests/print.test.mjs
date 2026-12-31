import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = readFileSync(join(root, 'app', 'index.html'), 'utf8');
const pdfLibSource = readFileSync(join(root, 'libraries', 'pdf-lib.min.js'), 'utf8');

function loadPrintHelpers() {
  const m = html.match(/\/\* >>> PRINT-PDF \*\/([\s\S]*?)\/\* <<< PRINT-PDF \*\//);
  assert.ok(m, 'PRINT-PDF block missing in app/index.html');
  return new Function(`${m[1]}\nreturn { SW_MM, SW_A4_W_MM, SW_A4_H_MM, SW_CARD_PRESETS, SW_WORKSHEET_PRESETS, swPdfText, swHexRgb, swCardCellRect, swDrawSchoolwijsBrand, swBuildCardsPdf, swBuildWorksheetPdf };`)();
}

function loadPdfLib() {
  const host = {};
  new Function('window', 'self', 'globalThis', pdfLibSource).call(host, host, host, host);
  assert.ok(host.PDFLib?.PDFDocument, 'libraries/pdf-lib.min.js did not expose PDFLib');
  return host.PDFLib;
}

const helpers = loadPrintHelpers();
const PDFLib = loadPdfLib();

test('swCardCellRect mirrors front and back cells identically for long-edge duplex printing', () => {
  for (const [presetId, preset] of Object.entries(helpers.SW_CARD_PRESETS)) {
    for (let r = 0; r < preset.rows; r++) {
      for (let c = 0; c < preset.cols; c++) {
        const front = helpers.swCardCellRect(presetId, r, c, 'front');
        const back = helpers.swCardCellRect(presetId, r, c, 'back');
        assert.equal(back.col, preset.cols - 1 - c);
        assert.equal(back.row, front.row);
        assert.ok(Math.abs(back.yMm - front.yMm) < 1e-9, `${presetId} (${r},${c}) vertical mismatch`);
        assert.ok(Math.abs(back.hMm - front.hMm) < 1e-9);
        assert.ok(Math.abs(back.wMm - front.wMm) < 1e-9);
        // Flipping A4 (210 mm) along the long edge maps front [x, x+w] to [210 - (x+w), 210 - x]
        const mirroredX = helpers.SW_A4_W_MM - (front.xMm + front.wMm);
        assert.ok(Math.abs(back.xMm - mirroredX) < 1e-9, `${presetId} (${r},${c}) horizontal mismatch: ${back.xMm} vs ${mirroredX}`);
      }
    }
  }
});

test('swPdfText converts mathematical minus and non-breaking spaces to WinAnsi-safe text', () => {
  assert.equal(helpers.swPdfText('10 \u2212 3 = .'), '10 \u2013 3 = .');
  assert.equal(helpers.swPdfText('7\u00a0×\u00a06 = .'), '7 × 6 = .');
  assert.equal(helpers.swPdfText('Reeks één… ✓'), 'Reeks één... ');
});

test('swBuildCardsPdf builds valid duplex A4 PDFs for 1 and 2 sheets', async () => {
  const makeItems = (n) => Array.from({ length: n }, (_, i) => ({
    front: `${i + 1} \u2212 1 = .`,
    back: String(i),
  }));

  const bytes1 = await helpers.swBuildCardsPdf(PDFLib, {
    title: 'Rekentrainer',
    subtitle: 'Tafels van 2, 3, 4',
    presetId: '5x9',
    items: makeItems(45),
    accent: '#28543e',
  });
  assert.equal(new TextDecoder().decode(bytes1.slice(0, 5)), '%PDF-');
  const doc1 = await PDFLib.PDFDocument.load(bytes1);
  assert.equal(doc1.getPageCount(), 2);
  const { width, height } = doc1.getPage(0).getSize();
  assert.ok(Math.abs(width - 210 * helpers.SW_MM) < 0.1);
  assert.ok(Math.abs(height - 297 * helpers.SW_MM) < 0.1);

  const bytes2 = await helpers.swBuildCardsPdf(PDFLib, {
    title: 'Rekentrainer',
    subtitle: '2 bladen',
    presetId: '5x9',
    items: makeItems(90),
  });
  const doc2 = await PDFLib.PDFDocument.load(bytes2);
  assert.equal(doc2.getPageCount(), 4);
});

test('swBuildWorksheetPdf builds valid A4 worksheets with and without answer key', async () => {
  const items = Array.from({ length: 45 }, (_, i) => ({
    front: `${i + 1} × 2 = .`,
    worksheet: `${i + 1} × 2 =`,
    back: String((i + 1) * 2),
  }));

  const withKey = await helpers.swBuildWorksheetPdf(PDFLib, {
    title: 'Tafeltrainer',
    subtitle: 'Tafel van 2',
    presetId: '3x15',
    items,
    includeKey: true,
    accent: '#28543e',
  });
  assert.equal(new TextDecoder().decode(withKey.slice(0, 5)), '%PDF-');
  assert.equal((await PDFLib.PDFDocument.load(withKey)).getPageCount(), 2);

  const noKey = await helpers.swBuildWorksheetPdf(PDFLib, {
    title: 'Tafeltrainer',
    subtitle: 'Tafel van 2',
    presetId: '2x15',
    items: items.slice(0, 30),
    includeKey: false,
  });
  assert.equal(new TextDecoder().decode(noKey.slice(0, 5)), '%PDF-');
  assert.equal((await PDFLib.PDFDocument.load(noKey)).getPageCount(), 1);
});

test('swDrawSchoolwijsBrand draws the Schoolwijs owl and schoolwijs.be vector wordmark', () => {
  const paths = [];
  const ellipses = [];
  const circles = [];
  const fakePage = {
    drawSvgPath: (path, opts) => paths.push({ path, opts }),
    drawEllipse: (opts) => ellipses.push(opts),
    drawCircle: (opts) => circles.push(opts),
  };
  const width = helpers.swDrawSchoolwijsBrand(fakePage, PDFLib, { x: 34, y: 18, height: 15 });
  assert.equal(ellipses.length, 2, 'expected owl body and belly ellipses');
  assert.equal(paths.length, 4, 'expected owl ears, beak, belly feathers, and wordmark paths');
  assert.equal(circles.length, 6, 'expected 2 eyes, 2 pupils, and 2 eye glints');
  assert.ok(width > 60 && width < 200, `unexpected brand width ${width}`);
});

test('swBuildCardsPdf draws solid black cut lines equal to the outer border on front and back', async () => {
  const items = Array.from({ length: 45 }, (_, i) => ({ front: `${i + 1} × 2 = .`, back: String((i + 1) * 2) }));
  const rects = [];
  const lines = [];
  const patchedPDFLib = {
    ...PDFLib,
    PDFDocument: {
      create: async () => {
        const inner = await PDFLib.PDFDocument.create();
        const add = inner.addPage.bind(inner);
        inner.addPage = (...args) => {
          const p = add(...args);
          const origRect = p.drawRectangle.bind(p);
          const origLine = p.drawLine.bind(p);
          p.drawRectangle = (opts) => { if (opts.borderColor) rects.push(opts); return origRect(opts); };
          p.drawLine = (opts) => { lines.push(opts); return origLine(opts); };
          return p;
        };
        return inner;
      },
    },
  };
  await helpers.swBuildCardsPdf(patchedPDFLib, { title: 'Tafels', subtitle: 'Test', presetId: '5x9', items });
  assert.equal(rects.length, 2, 'front and back grid borders');
  assert.equal(lines.length, (4 + 8) * 2, 'front and back internal 5x9 cut lines');
  for (const r of rects) {
    assert.deepEqual(r.borderColor, PDFLib.rgb(0, 0, 0));
    assert.equal(r.borderWidth, 0.85);
  }
  for (const l of lines) {
    assert.deepEqual(l.color, PDFLib.rgb(0, 0, 0));
    assert.equal(l.thickness, 0.85);
  }
});

/** PDFLib that keeps the texts of each page: [{ text, size, font, x }]. */
function recordTexts() {
  const pages = [];
  const create = async () => {
    const doc = await PDFLib.PDFDocument.create(), addPage = doc.addPage.bind(doc);
    doc.addPage = (...args) => {
      const page = addPage(...args), drawText = page.drawText.bind(page), texts = [];
      pages.push(texts);
      page.drawText = (text, options) => { texts.push({ text, ...options }); drawText(text, options); };
      return page;
    };
    return doc;
  };
  return { pages, library: { ...PDFLib, PDFDocument: { create } } };
}
const items = (n, sign = '×') => Array.from({ length: n }, (_, i) => ({ front: `${i + 1} ${sign} 2 = .`, back: String((i + 1) * 2) }));
const has = (page, text) => page.some((t) => t.text.includes(text));

test('cards (drilkaartjes) come in a set (pakje) for each learner (leerling), with the name on both sides', async () => {
  const { pages, library } = recordTexts();
  await helpers.swBuildCardsPdf(library, { title: 'Tafels', subtitle: 'Tafel van 2', presetId: '3x6', sets: [{ name: 'Amina', items: items(20) }, { name: 'Bram', items: items(18) }] });
  assert.deepEqual(pages.map((page) => ['Amina', 'Bram'].filter((name) => has(page, name)).join()), ['Amina', 'Amina', 'Amina', 'Amina', 'Bram', 'Bram']);
  assert.ok(has(pages[0], 'Blad 1/2') && has(pages[2], 'Blad 2/2') && has(pages[4], 'Blad 1/1'), 'a set counts its own sheets');
  assert.ok(has(pages[0], 'Tafels  ·  Tafel van 2'), 'the title stays');
});

test('a long name gets smaller, so that it stays in its width', async () => {
  const { pages, library } = recordTexts(), name = 'Maximiliaan-Alexander Van den Broeck-Vandermeersch de Montmorency';
  await helpers.swBuildCardsPdf(library, { title: 'Tafels', presetId: '5x9', sets: [{ name, items: items(45) }] });
  const { size, font } = pages[0].find((t) => t.text === name);
  assert.ok(size < 12 && font.widthOfTextAtSize(name, size) <= 0.48 * 186 * helpers.SW_MM + 0.01, `size ${size}`);
});

test('a worksheet (invulblad) comes as often as asked, and the answers once at the end', async () => {
  const { pages, library } = recordTexts();
  await helpers.swBuildWorksheetPdf(library, { title: 'Tafels', presetId: '2x15', items: [...items(30), ...items(30, '+')], copies: 3 });
  const headings = ['Tafels — Invulblad 1', 'Tafels — Invulblad 2', 'Tafels — Verbetersleutel 1', 'Tafels — Verbetersleutel 2'];
  assert.deepEqual(pages.map((page) => headings.findIndex((heading) => has(page, heading))), [0, 1, 0, 1, 0, 1, 2, 3]);
  assert.ok(has(pages[0], '× 2') && has(pages[1], '+ 2') && has(pages[6], '× 2') && has(pages[7], '+ 2'));
});

test('a worksheet and its answers have the name of the learner', async () => {
  const { pages, library } = recordTexts();
  await helpers.swBuildWorksheetPdf(library, { title: 'Tafels', presetId: '2x15', sets: [{ name: 'Amina', items: items(30) }, { name: 'Bram', items: items(30) }] });
  assert.deepEqual(pages.map((page) => [page.find((t) => ['Amina', 'Bram'].includes(t.text)).text, has(page, 'Verbetersleutel')]), [['Amina', false], ['Bram', false], ['Amina', true], ['Bram', true]]);
});
