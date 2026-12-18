import test from 'node:test';
import assert from 'node:assert/strict';
import {FONTS, PRESETS, addLayer, createDocument, createHistory, duplicateLayer, hitTest, isImage, normalise, removeLayer, reorderLayer, setPage, toSvg, updateLayer} from '../src/model.mjs';

const ids = () => { let n = 0; return () => 'layer-' + (++n); };
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/l1xM0wAAAABJRU5ErkJggg==';

test('a new document takes its size from the chosen format', () => {
  const doc = createDocument('story', '  Sortie single  ');
  assert.deepEqual([doc.name, doc.width, doc.height, doc.layers.length], ['Sortie single', 1080, 1920, 0]);
  assert.throws(() => createDocument('nope'), /Format inconnu/);
  assert.ok(PRESETS.every(p => p.width <= 8000 && p.height <= 8000));
  const page = setPage(doc, {width: 999999, height: 2, background: 'red', name: ''});
  assert.deepEqual([page.width, page.height, page.background, page.name], [8000, 16, '#11141b', 'Sans titre'], 'sizes are bounded, an invalid colour is ignored');
});

test('layers are added centred, updated with bounded values, and keep their type', () => {
  const id = ids();
  let {doc, layer} = addLayer(createDocument('square'), 'rect', {}, id);
  assert.deepEqual([layer.x, layer.y, layer.w, layer.h, layer.fill, layer.name], [324, 324, 432, 432, '#8e80ff', 'Rectangle']);
  ({doc, layer} = addLayer(doc, 'text', {text: 'ALBUM'}, id));
  assert.deepEqual([layer.fontSize, layer.align, layer.font, layer.w], [108, 'center', 'sans', 864]);
  ({doc, layer} = updateLayer(doc, 'layer-2', {fontSize: 99999, opacity: -3, fill: 'javascript:alert(1)', font: 'comic', align: 'justify', rotation: 720, text: 'x'.repeat(5000)}));
  assert.deepEqual([layer.fontSize, layer.opacity, layer.fill, layer.font, layer.align, layer.rotation, layer.text.length, layer.type], [2000, 0, '#ffffff', 'sans', 'center', 360, 2000, 'text']);
  assert.throws(() => updateLayer(doc, 'nobody', {}), /Calque introuvable/);
  assert.throws(() => addLayer(doc, 'video'), /Type de calque inconnu/);
  assert.throws(() => addLayer(doc, 'image', {src: 'https://example.com/a.png'}), /Image non prise en charge/);
  assert.equal(addLayer(doc, 'image', {src: PIXEL}, id).layer.src, PIXEL);
  assert.equal(isImage('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false, 'an SVG could carry script: only raster pictures');
  let full = createDocument('square');
  for (let i = 0; i < 200; i++) full = addLayer(full, 'rect', {}, id).doc;
  assert.throws(() => addLayer(full, 'rect'), /Nombre maximal/);
});

test('duplicate, reorder and remove', () => {
  const id = ids();
  let doc = createDocument('square');
  for (const type of ['rect', 'ellipse', 'text']) doc = addLayer(doc, type, {}, id).doc;
  const copy = duplicateLayer(doc, 'layer-1', id);
  assert.deepEqual(copy.doc.layers.map(l => l.id), ['layer-1', 'layer-4', 'layer-2', 'layer-3'], 'the copy sits just above its source');
  assert.deepEqual([copy.layer.name, copy.layer.x - doc.layers[0].x], ['Rectangle (copie)', 32]);
  assert.deepEqual(reorderLayer(doc, 'layer-1', 1).layers.map(l => l.id), ['layer-2', 'layer-1', 'layer-3']);
  assert.equal(reorderLayer(doc, 'layer-3', 1), doc, 'already in front');
  assert.equal(reorderLayer(doc, 'layer-1', -1), doc, 'already at the back');
  assert.deepEqual(removeLayer(doc, 'layer-2').layers.map(l => l.id), ['layer-1', 'layer-3']);
});

test('clicking picks the front-most visible layer, following rotation and round shapes', () => {
  const id = ids();
  let doc = createDocument('square');
  doc = addLayer(doc, 'rect', {x: 100, y: 100, w: 400, h: 200}, id).doc;
  doc = addLayer(doc, 'ellipse', {x: 300, y: 100, w: 200, h: 200}, id).doc;
  assert.equal(hitTest(doc, 400, 200).id, 'layer-2');
  assert.equal(hitTest(doc, 305, 105).id, 'layer-1', 'the corner of the ellipse box is outside the ellipse');
  assert.equal(hitTest(doc, 50, 50), null);
  doc = updateLayer(doc, 'layer-2', {visible: false}).doc;
  assert.equal(hitTest(doc, 400, 200).id, 'layer-1');
  // A 400×200 rectangle turned by 90° around its centre (300, 200) now covers x 200-400, y 0-400.
  doc = updateLayer(doc, 'layer-1', {rotation: 90}).doc;
  assert.equal(hitTest(doc, 300, 20).id, 'layer-1');
  assert.equal(hitTest(doc, 120, 200), null);
});

test('the SVG draws every visible layer and escapes what the user typed', () => {
  const id = ids();
  let doc = createDocument('square');
  doc = addLayer(doc, 'rect', {x: 10, y: 20, w: 300, h: 100, radius: 500, stroke: '#ff0000', strokeWidth: 4, rotation: 15, opacity: 0.5}, id).doc;
  doc = addLayer(doc, 'ellipse', {x: 0, y: 0, w: 200, h: 100, fill: 'none', stroke: '#00ff00', strokeWidth: 2}, id).doc;
  doc = addLayer(doc, 'text', {text: '<script>alert("x")</script>\nA & B', x: 0, y: 0, w: 1080, h: 300, fontSize: 100, bold: true, italic: true, align: 'right', font: 'display'}, id).doc;
  doc = addLayer(doc, 'image', {src: PIXEL, x: 5, y: 6, w: 7, h: 8}, id).doc;
  doc = addLayer(doc, 'rect', {visible: false, fill: '#123456'}, id).doc;
  const svg = toSvg(doc);
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080"><rect width="1080" height="1080" fill="#11141b"/>'));
  assert.ok(svg.includes('<rect x="10" y="20" width="300" height="100" rx="50" fill="#8e80ff" stroke="#ff0000" stroke-width="4" transform="rotate(15 160 70)" opacity="0.5"/>'), 'corner radius is capped at half the short side');
  assert.ok(svg.includes('<ellipse cx="100" cy="50" rx="100" ry="50" fill="none" stroke="#00ff00" stroke-width="2"/>'));
  assert.ok(svg.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</tspan>'));
  assert.ok(svg.includes('>A &amp; B</tspan>'));
  assert.equal(svg.includes('<script'), false);
  assert.match(svg, /<text x="1080" font-family="Impact, &quot;Arial Black&quot;[^>]* font-weight="700" font-style="italic" text-anchor="end"/);
  assert.ok(svg.includes(`<image x="5" y="6" width="7" height="8" preserveAspectRatio="xMidYMid slice" href="${PIXEL}"/>`));
  assert.equal(svg.includes('#123456'), false, 'hidden layers are not drawn');
  assert.equal((svg.match(/<tspan/g) || []).length, 2);
  assert.ok(FONTS.every(font => !/url\(|@import|https?:/.test(font.stack)), 'no font is fetched');
});

test('an opened file is checked: unknown or hostile content never reaches the page', () => {
  const id = ids();
  let doc = createDocument('banner', 'Bannière');
  doc = addLayer(doc, 'text', {text: 'Bonjour'}, id).doc;
  doc = addLayer(doc, 'image', {src: PIXEL}, id).doc;
  assert.deepEqual(normalise(JSON.parse(JSON.stringify(doc))), doc, 'a document survives a round trip unchanged');
  for (const bad of [null, [], {}, {schema: 'other', layers: []}, {schema: 'warlike.designer.v1', layers: 'x'}]) assert.throws(() => normalise(bad), /non reconnu/);
  const dirty = JSON.parse(JSON.stringify(doc));
  dirty.width = '<svg onload=alert(1)>'; dirty.background = 'url(https://evil.example)';
  dirty.layers.push({id: 'a b', type: 'rect'}, {id: 'layer-1', type: 'rect'}, {id: 'img', type: 'image', src: 'https://evil.example/track.gif'}, {id: 'vid', type: 'video'}, 'text',
    {id: 'ok', type: 'rect', fill: '"/><script>alert(1)</script>', x: 'NaN', w: -5, onclick: 'alert(1)'});
  const clean = normalise(dirty);
  assert.deepEqual([clean.width, clean.background, clean.layers.map(l => l.id)], [1080, '#11141b', ['layer-1', 'layer-2', 'ok']]);
  const ok = clean.layers[2];
  assert.deepEqual([ok.fill, ok.x, ok.w, 'onclick' in ok], ['#8e80ff', 0, 1, false]);
  assert.doesNotMatch(toSvg(clean), /script|evil|onclick|onload/);
});

test('undo and redo; a drag amends one step; the past is bounded', () => {
  const a = createDocument('square'), b = setPage(a, {background: '#ffffff'}), c = setPage(b, {background: '#000000'}), d = setPage(c, {background: '#ff0000'});
  const history = createHistory(a, 3);
  assert.deepEqual([history.canUndo, history.canRedo], [false, false]);
  history.push(b); history.push(c);
  assert.equal(history.undo(), b);
  assert.equal(history.redo(), c);
  history.undo();
  history.push(d);
  assert.equal(history.canRedo, false, 'a new change forgets the undone future');
  assert.equal(history.undo(), b);
  history.redo();
  const moved = setPage(d, {background: '#00ff00'});
  history.amend(moved);
  assert.equal(history.current, moved);
  assert.equal(history.undo(), b, 'the amended step replaced d instead of adding to it');
  history.redo(); history.push(a); history.push(c);
  let steps = 0;
  while (history.canUndo) { history.undo(); steps++; }
  assert.equal(steps, 2, 'only the last three documents are kept');
  assert.equal(history.push(history.current), history.current);
});
