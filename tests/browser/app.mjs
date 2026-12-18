// Drives the editor in Chromium, served with the policy of _headers, and reads back what it exports.
//   npm install --no-save playwright && npx playwright install chromium && npm run test:browser
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {chromium} from 'playwright';

const root = path.resolve(import.meta.dirname, '..', '..');
const policy = fs.readFileSync(path.join(root, '_headers'), 'utf8').match(/Content-Security-Policy: (.*)/)[1];
const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript'};
const server = http.createServer((request, response) => {
  const name = new URL(request.url, 'http://x').pathname, file = path.join(root, name === '/' ? 'index.html' : name);
  if (!file.startsWith(root) || !types[path.extname(file)] || !fs.existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, {'Content-Type': types[path.extname(file)], 'Content-Security-Policy': policy}).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}/`, work = fs.mkdtempSync(path.join(os.tmpdir(), 'designer-'));

// A 40×20 PNG, left half pure red and right half pure blue, to place as an image layer.
function png(width, height, pixel) {
  const chunk = (kind, data) => { const body = Buffer.concat([Buffer.from(kind), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({length: height}, (_, y) => Buffer.concat([Buffer.from([0]), ...Array.from({length: width}, (_, x) => Buffer.from(pixel(x, y)))])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(path.join(work, 'halves.png'), png(40, 20, x => x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
fs.writeFileSync(path.join(work, 'notes.txt'), 'not an image');

const browser = await chromium.launch({headless: true});
try {
  const context = await browser.newContext({acceptDownloads: true, viewport: {width: 1400, height: 900}});
  await context.addInitScript(() => { window.__violations = []; document.addEventListener('securitypolicyviolation', event => window.__violations.push(event.violatedDirective + ' ' + event.blockedURI)); });
  const page = await context.newPage(), problems = [];
  page.on('pageerror', error => problems.push('pageerror ' + error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push('console ' + message.text()); });
  await page.goto(origin);
  const text = selector => page.locator(selector).textContent();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('warlike.designer.v1')));
  const prop = label => page.locator('#props label', {hasText: new RegExp('^' + label.replace(/[()]/g, '\\$&'))}).locator('input, select, textarea');
  const setNumber = async (label, value) => { await prop(label).fill(String(value)); await prop(label).dispatchEvent('change'); };
  // Colour of one page pixel in an exported PNG, read by the browser itself.
  const pixels = (file, points) => page.evaluate(async ({data, points}) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], {type: 'image/png'}));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return {width: bitmap.width, height: bitmap.height, colours: points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3))};
  }, {data: fs.readFileSync(file).toString('base64'), points});
  const exportPng = async name => { const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportPng')]); const file = path.join(work, name); await download.saveAs(file); return file; };

  // A new banner document.
  await page.click('#newDoc');
  await page.fill('#newForm [name=name]', 'Essai bannière');
  await page.selectOption('#presetSelect', 'banner');
  await page.click('#newForm button[value=create]');
  await page.waitForFunction(() => document.getElementById('message').textContent === 'Nouveau document créé.');
  assert.match(await text('#pageInfo'), /Essai bannière — 1500 × 500 px/);

  // Background, a rectangle, an ellipse, a text, an image.
  await prop('Couleur du fond').fill('#102030');
  await page.click('[data-add=rect]');
  await setNumber('X', 100); await setNumber('Y', 100); await setNumber('Largeur', 300); await setNumber('Hauteur', 200);
  await prop('Couleur de remplissage').fill('#00ff00');
  await page.click('[data-add=ellipse]');
  await setNumber('X', 600); await setNumber('Y', 150); await setNumber('Largeur', 200); await setNumber('Hauteur', 200);
  await prop('Couleur de remplissage').fill('#ffff00');
  await page.click('[data-add=text]');
  await prop('Texte').fill('SORTIE <b>&</b>\nLE 12');
  assert.equal(await page.locator('#props textarea').evaluate(node => node === document.activeElement), true, 'typing keeps the text box focused');
  await page.setInputFiles('#imageFile', path.join(work, 'halves.png'));
  await page.waitForFunction(() => document.querySelectorAll('#layers li').length === 4);
  await setNumber('X', 1100); await setNumber('Y', 300); await setNumber('Largeur', 200); await setNumber('Hauteur', 100);
  await page.setInputFiles('#imageFile', path.join(work, 'notes.txt'));
  assert.match(await text('#message'), /Image refusée/);
  assert.deepEqual(await page.locator('#layers .pick').allTextContents(), ['halves', 'Texte', 'Ellipse', 'Rectangle'], 'front-most first');

  // The PNG is the page at full size, with every layer where it was put.
  let shot = await pixels(await exportPng('first.png'), [[10, 10], [250, 200], [700, 250], [605, 155], [1150, 350], [1250, 350]]);
  assert.deepEqual([shot.width, shot.height], [1500, 500]);
  assert.deepEqual(shot.colours, [[16, 32, 48], [0, 255, 0], [255, 255, 0], [16, 32, 48], [255, 0, 0], [0, 0, 255]], 'background, rectangle, ellipse, outside the ellipse corner, image halves');

  // Select on the page, drag, nudge, resize; one drag is one undo step.
  const box = await page.locator('#stage').boundingBox(), scale = box.width / 1500, at = (x, y) => [box.x + x * scale, box.y + y * scale];
  await page.mouse.click(...at(250, 200));
  assert.equal(await text('#propsTitle'), 'Rectangle');
  await page.mouse.move(...at(250, 200)); await page.mouse.down(); await page.mouse.move(...at(300, 230), {steps: 4}); await page.mouse.move(...at(350, 260), {steps: 4}); await page.mouse.up();
  let rect = (await saved()).layers[0];
  assert.ok(Math.abs(rect.x - 200) <= 2 && Math.abs(rect.y - 160) <= 2, `dragged to ${rect.x}, ${rect.y}`);
  await page.click('#undo');
  assert.deepEqual([(await saved()).layers[0].x, (await saved()).layers[0].y], [100, 100], 'the whole drag is undone at once');
  await page.click('#redo');
  await page.locator('#stage').focus();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
  const nudged = (await saved()).layers[0];
  assert.deepEqual([nudged.x - rect.x, nudged.y - rect.y], [1, 10]);
  const handle = await page.locator('#handle').boundingBox();
  await page.mouse.move(handle.x + 8, handle.y + 8); await page.mouse.down(); await page.mouse.move(handle.x + 8 + 100 * scale, handle.y + 8 + 50 * scale, {steps: 5}); await page.mouse.up();
  const resized = (await saved()).layers[0];
  assert.ok(Math.abs(resized.w - 400) <= 3 && Math.abs(resized.h - 250) <= 3 && resized.x === nudged.x, `resized to ${resized.w} × ${resized.h}`);

  // Order, visibility, duplicate, delete.
  await page.mouse.click(...at(700, 250));
  assert.equal(await text('#propsTitle'), 'Texte', 'the text box lies over the middle of the ellipse and is in front');
  await page.mouse.click(...at(700, 180));
  assert.equal(await text('#propsTitle'), 'Ellipse');
  await page.keyboard.press('Control+d');
  assert.equal(await page.locator('#layers li').count(), 5);
  await page.keyboard.press('Delete');
  assert.equal(await page.locator('#layers li').count(), 4);
  await page.locator('#layers li', {hasText: 'halves'}).locator('button[title=Masquer]').click();
  shot = await pixels(await exportPng('hidden.png'), [[1150, 350]]);
  assert.deepEqual(shot.colours, [[16, 32, 48]], 'a hidden layer is not exported');
  await page.locator('#layers li', {hasText: 'halves'}).locator('button[title=Afficher]').click();

  // SVG export: valid, escaped, self-contained.
  const [svgDownload] = await Promise.all([page.waitForEvent('download'), page.click('#exportSvg')]);
  const svg = fs.readFileSync(await svgDownload.path(), 'utf8');
  assert.equal(svgDownload.suggestedFilename(), 'Essai banniere.svg', 'accents are folded in file names');
  assert.ok(svg.includes('SORTIE &lt;b&gt;&amp;&lt;/b&gt;') && svg.includes('>LE 12</tspan>'));
  assert.equal(await page.evaluate(source => new DOMParser().parseFromString(source, 'image/svg+xml').querySelector('parsererror') === null, svg), true, 'the SVG is well-formed');
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/);

  // Project file: saved, reopened in a fresh browser, identical; kept across a reload.
  const [project] = await Promise.all([page.waitForEvent('download'), page.click('#saveFile')]);
  const projectFile = path.join(work, 'project.json');
  await project.saveAs(projectFile);
  const before = await saved();
  await page.reload();
  assert.equal(await page.locator('#layers li').count(), 4, 'the document is kept by the browser');
  assert.deepEqual(await page.evaluate(() => window.__violations), [], 'Content-Security-Policy violations');
  assert.deepEqual(problems, []);
  await context.close();

  const other = await browser.newContext({acceptDownloads: true, viewport: {width: 1400, height: 900}}), second = await other.newPage();
  await second.goto(origin);
  await second.setInputFiles('#openFile', projectFile);
  await second.waitForFunction(() => document.getElementById('message').textContent === 'Projet ouvert.');
  assert.deepEqual(await second.evaluate(() => JSON.parse(localStorage.getItem('warlike.designer.v1'))), before);
  fs.writeFileSync(path.join(work, 'bad.json'), '{"schema":"other"}');
  await second.setInputFiles('#openFile', path.join(work, 'bad.json'));
  await second.waitForFunction(() => document.getElementById('message').textContent.startsWith('Ouverture refusée'));
  assert.equal(await second.locator('#layers li').count(), 4, 'a refused file leaves the open document alone');
  await other.close();
  console.log('PASS Designer — layers, pixel-exact PNG export, drag, resize, undo, order, SVG, project file, reload');
} finally {
  await browser.close();
  server.close();
  fs.rmSync(work, {recursive: true, force: true});
}
