// WarLike Designer — the page. The document rules and its drawing live in src/model.mjs.
import {FONTS, PRESETS, TYPES, addLayer, createDocument, createHistory, duplicateLayer, hitTest, normalise, removeLayer, reorderLayer, setPage, toSvg, updateLayer} from './src/model.mjs';

const KEY = 'warlike.designer.v1', $ = id => document.getElementById(id);
const IMAGE_LIMIT = 6 * 1024 * 1024;

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter(child => child != null && child !== false));
  return node;
}

let history = createHistory(createDocument('square')), selected = null, viewUrl = null, scale = 1, liveKey = null, liveAt = 0;
const doc = () => history.current;
const layer = () => doc().layers.find(l => l.id === selected) ?? null;

function say(text, bad = false) { $('message').textContent = text; $('message').classList.toggle('bad', bad); }

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(doc())); }
  catch { say('Ce document est trop lourd pour être gardé par le navigateur : utilise « Enregistrer le projet ».', true); }
}

// Apply a change as a new undo step. A refusal (bad image, too many layers…) is reported, not thrown.
function change(make, {amend = false, keep = false} = {}) {
  try {
    const result = make(doc()), next = result.doc ?? result;
    if (amend) history.amend(next); else history.push(next);
    if (result.layer) selected = result.layer.id;
    if (!keep) save();
    render();
    return result;
  } catch (error) { say(error.message, true); return null; }
}

function download(name, blob) {
  const url = URL.createObjectURL(blob), link = h('a', {href: url, download: name});
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// File names are reduced to unaccented letters and digits: some browsers drop a name with other characters.
const fileName = extension => (doc().name.normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^A-Za-z0-9 _-]+/g, '').trim() || 'design') + extension;

// ---- Page view
function renderView() {
  const current = doc(), stage = $('stage'), room = stage.parentElement;
  scale = Math.min((room.clientWidth - 24) / current.width, (room.clientHeight - 48) / current.height, 1);
  if (!(scale > 0)) scale = 0.1;
  const view = $('view');
  view.width = Math.round(current.width * scale); view.height = Math.round(current.height * scale);
  if (viewUrl) URL.revokeObjectURL(viewUrl);
  viewUrl = URL.createObjectURL(new Blob([toSvg(current)], {type: 'image/svg+xml'}));
  view.src = viewUrl;
  $('pageInfo').textContent = `${current.name} — ${current.width} × ${current.height} px, affiché à ${Math.round(scale * 100)} %`;
  const frame = $('frame'), active = layer();
  frame.hidden = !active;
  if (active) {
    frame.style.left = active.x * scale + 'px'; frame.style.top = active.y * scale + 'px';
    frame.style.width = active.w * scale + 'px'; frame.style.height = active.h * scale + 'px';
    frame.style.transform = `rotate(${active.rotation}deg)`;
  }
}

// ---- Layers list (front-most first)
function renderLayers() {
  const rows = [...doc().layers].reverse().map(l => h('li', {'aria-current': l.id === selected ? 'true' : null, class: l.visible ? '' : 'hidden-layer'},
    h('button', {type: 'button', class: 'pick', text: l.name, title: TYPES.find(t => t.id === l.type).label, onclick: () => { selected = l.id; render(); }}),
    h('button', {type: 'button', class: 'icon', text: l.visible ? '◉' : '○', title: l.visible ? 'Masquer' : 'Afficher', 'aria-label': (l.visible ? 'Masquer ' : 'Afficher ') + l.name, onclick: () => change(d => updateLayer(d, l.id, {visible: !l.visible}))}),
    h('button', {type: 'button', class: 'icon', text: '↑', title: 'Avancer', 'aria-label': 'Avancer ' + l.name, onclick: () => change(d => reorderLayer(d, l.id, 1))}),
    h('button', {type: 'button', class: 'icon', text: '↓', title: 'Reculer', 'aria-label': 'Reculer ' + l.name, onclick: () => change(d => reorderLayer(d, l.id, -1))})));
  $('layers').replaceChildren(...rows);
  $('noLayers').hidden = rows.length > 0;
}

// ---- Properties
function field(label, input) { return h('label', {}, label, input); }
function numberInput(value, apply, {min, max, step = 1} = {}) {
  return h('input', {type: 'number', value: String(Math.round(value * 100) / 100), min, max, step, onchange: event => { const v = Number(event.target.value); if (Number.isFinite(v)) apply(v); }});
}
function colourInput(value, apply) { return h('input', {type: 'color', value: /^#[0-9a-f]{6}$/.test(value) ? value : '#000000', oninput: event => apply(event.target.value)}); }

function renderProps() {
  const active = layer(), form = $('props'), current = doc();
  // Continuous edits (typing, dragging in a colour picker) of one property are a single undo step.
  const set = (input, {live} = {}) => {
    const key = live && active.id + ':' + live, now = Date.now(), amend = !!key && key === liveKey && now - liveAt < 1500;
    liveKey = key || null; liveAt = now;
    return change(d => updateLayer(d, active.id, input), {amend});
  };
  // A colour picker that is open must not be rebuilt under the pointer.
  if (document.activeElement?.type === 'color' && form.contains(document.activeElement) && form.dataset.for === (active?.id ?? 'document')) return;
  form.dataset.for = active?.id ?? 'document';
  if (!active) {
    $('propsTitle').textContent = 'Document';
    form.replaceChildren(
      field('Nom', h('input', {value: current.name, maxLength: 80, onchange: e => change(d => setPage(d, {name: e.target.value}))})),
      h('div', {class: 'pair'}, field('Largeur (px)', numberInput(current.width, v => change(d => setPage(d, {width: v})), {min: 16, max: 8000})), field('Hauteur (px)', numberInput(current.height, v => change(d => setPage(d, {height: v})), {min: 16, max: 8000}))),
      field('Couleur du fond', colourInput(current.background, v => change(d => setPage(d, {background: v})))),
      h('p', {class: 'muted', text: 'Sélectionne un calque sur la page ou dans la liste pour modifier ses propriétés.'}));
    return;
  }
  $('propsTitle').textContent = TYPES.find(t => t.id === active.type).label;
  const rows = [field('Nom du calque', h('input', {value: active.name, maxLength: 80, onchange: e => set({name: e.target.value})}))];
  if (active.type === 'text') rows.push(
    field('Texte', h('textarea', {rows: 3, maxLength: 2000, value: active.text, oninput: e => set({text: e.target.value}, {live: 'text'})})),
    field('Police', h('select', {onchange: e => set({font: e.target.value})}, ...FONTS.map(f => h('option', {value: f.id, text: f.label, selected: f.id === active.font})))),
    h('div', {class: 'pair'}, field('Taille (px)', numberInput(active.fontSize, v => set({fontSize: v}), {min: 4, max: 2000})), field('Interligne', numberInput(active.lineHeight, v => set({lineHeight: v}), {min: 0.5, max: 4, step: 0.05}))),
    field('Alignement', h('select', {onchange: e => set({align: e.target.value})}, ...[['left', 'À gauche'], ['center', 'Centré'], ['right', 'À droite']].map(([value, text]) => h('option', {value, text, selected: value === active.align})))),
    h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: active.bold, onchange: e => set({bold: e.target.checked})}), 'Gras'),
    h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: active.italic, onchange: e => set({italic: e.target.checked})}), 'Italique'),
    field('Couleur', colourInput(active.fill, v => set({fill: v}, {live: 'fill'}))));
  if (active.type === 'rect' || active.type === 'ellipse') rows.push(
    h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: active.fill !== 'none', onchange: e => set({fill: e.target.checked ? '#8e80ff' : 'none'})}), 'Remplissage'),
    active.fill !== 'none' ? field('Couleur de remplissage', colourInput(active.fill, v => set({fill: v}, {live: 'fill'}))) : null,
    h('div', {class: 'pair'}, field('Contour (px)', numberInput(active.strokeWidth, v => set({strokeWidth: v, stroke: active.stroke === 'none' ? '#ffffff' : active.stroke}), {min: 0, max: 400})),
      field('Couleur du contour', colourInput(active.stroke === 'none' ? '#ffffff' : active.stroke, v => set({stroke: v, strokeWidth: active.strokeWidth || 4}, {live: 'stroke'})))),
    active.type === 'rect' ? field('Coins arrondis (px)', numberInput(active.radius, v => set({radius: v}), {min: 0, max: 8000})) : null);
  rows.push(
    h('div', {class: 'pair'}, field('X', numberInput(active.x, v => set({x: v}))), field('Y', numberInput(active.y, v => set({y: v})))),
    h('div', {class: 'pair'}, field('Largeur', numberInput(active.w, v => set({w: v}), {min: 1})), field('Hauteur', numberInput(active.h, v => set({h: v}), {min: 1}))),
    h('div', {class: 'pair'}, field('Rotation (°)', numberInput(active.rotation, v => set({rotation: v}), {min: -360, max: 360})), field('Opacité (%)', numberInput(active.opacity * 100, v => set({opacity: v / 100}), {min: 0, max: 100}))),
    h('div', {class: 'row-buttons'},
      h('button', {type: 'button', text: 'Centrer', onclick: () => set({x: (current.width - active.w) / 2, y: (current.height - active.h) / 2})}),
      h('button', {type: 'button', text: 'Dupliquer', onclick: () => change(d => duplicateLayer(d, active.id))}),
      h('button', {type: 'button', text: 'Supprimer', onclick: removeSelected})));
  // Typing in the text box redraws the page; keep the caret where it was.
  const typing = document.activeElement?.tagName === 'TEXTAREA' && form.contains(document.activeElement) ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  form.replaceChildren(...rows.filter(Boolean));
  if (typing) { const box = form.querySelector('textarea'); box.focus(); box.setSelectionRange(...typing); }
}

function removeSelected() { const id = selected; if (!id) return; selected = null; change(d => removeLayer(d, id)); }

function render() {
  if (selected && !layer()) selected = null;
  renderView(); renderLayers(); renderProps();
  $('undo').disabled = !history.canUndo; $('redo').disabled = !history.canRedo;
}

// ---- Pointer: select, move, resize
const point = event => { const box = $('stage').getBoundingClientRect(); return {x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale}; };
let drag = null;
$('stage').addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  const at = point(event), onHandle = event.target === $('handle');
  if (!onHandle) { selected = hitTest(doc(), at.x, at.y)?.id ?? null; render(); }
  const active = layer();
  if (!active) return;
  $('stage').setPointerCapture(event.pointerId);
  drag = {mode: onHandle ? 'resize' : 'move', start: at, origin: active, moved: false};
});
$('stage').addEventListener('pointermove', event => {
  if (!drag) return;
  const at = point(event), o = drag.origin;
  let input;
  if (drag.mode === 'move') input = {x: Math.round(o.x + at.x - drag.start.x), y: Math.round(o.y + at.y - drag.start.y)};
  else {
    // The top-left corner stays where it is, whatever the rotation; the pointer sets the opposite corner.
    const angle = o.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    const ax = cx + (-o.w / 2) * cos - (-o.h / 2) * sin, ay = cy + (-o.w / 2) * sin + (-o.h / 2) * cos;
    // Size follows how far the pointer travelled, measured along the layer's own axes.
    const dx = at.x - drag.start.x, dy = at.y - drag.start.y;
    let w = Math.max(4, o.w + dx * cos + dy * sin), hgt = Math.max(4, o.h - dx * sin + dy * cos);
    if (event.shiftKey) { const ratio = o.w / o.h; if (w / hgt > ratio) hgt = w / ratio; else w = hgt * ratio; }
    const ncx = ax + (w / 2) * cos - (hgt / 2) * sin, ncy = ay + (w / 2) * sin + (hgt / 2) * cos;
    input = {w: Math.round(w), h: Math.round(hgt), x: Math.round(ncx - w / 2), y: Math.round(ncy - hgt / 2)};
  }
  // The whole drag is one undo step: the first move adds it, the following ones replace it.
  change(d => updateLayer(d, o.id, input), {amend: drag.moved, keep: true});
  drag.moved = true;
});
for (const name of ['pointerup', 'pointercancel']) $('stage').addEventListener(name, () => { if (drag?.moved) save(); drag = null; });

// ---- Keyboard
document.addEventListener('keydown', event => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') || document.querySelector('dialog[open]');
  const command = event.ctrlKey || event.metaKey;
  if (command && event.key.toLowerCase() === 'z' && !typing) { event.preventDefault(); event.shiftKey ? redo() : undo(); return; }
  if (command && event.key.toLowerCase() === 'y' && !typing) { event.preventDefault(); redo(); return; }
  if (typing) return;
  const active = layer();
  if (event.key === 'Escape') { selected = null; render(); return; }
  if (!active) return;
  const step = event.shiftKey ? 10 : 1, move = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[event.key];
  if (move) { event.preventDefault(); change(d => updateLayer(d, active.id, {x: active.x + move[0], y: active.y + move[1]})); }
  else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeSelected(); }
  else if (command && event.key.toLowerCase() === 'd') { event.preventDefault(); change(d => duplicateLayer(d, active.id)); }
});
function undo() { history.undo(); save(); render(); }
function redo() { history.redo(); save(); render(); }
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);

// ---- Adding layers
for (const button of document.querySelectorAll('[data-add]')) button.addEventListener('click', () => change(d => addLayer(d, button.dataset.add)));
$('imageFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return say('Image refusée : PNG, JPEG ou WEBP uniquement.', true);
  if (file.size > IMAGE_LIMIT) return say('Image refusée : 6 Mo au plus.', true);
  try {
    const src = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(Error('Lecture impossible')); reader.readAsDataURL(file); });
    const picture = await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(Error('Image illisible')); image.src = src; });
    // Fit the picture in 60 % of the page, keeping its proportions.
    const current = doc(), fit = Math.min(current.width * 0.6 / picture.naturalWidth, current.height * 0.6 / picture.naturalHeight), w = picture.naturalWidth * fit, hgt = picture.naturalHeight * fit;
    change(d => addLayer(d, 'image', {src, w, h: hgt, x: (current.width - w) / 2, y: (current.height - hgt) / 2, name: file.name.replace(/\.[^.]+$/, '')}));
  } catch (error) { say('Image refusée : ' + error.message, true); }
});

// ---- Documents: new, open, save, export
$('presetSelect').append(...PRESETS.map(p => h('option', {value: p.id, text: `${p.label} — ${p.width} × ${p.height}`})));
$('newDoc').addEventListener('click', () => { $('newForm').reset(); $('newDialog').showModal(); });
$('newDialog').addEventListener('close', () => {
  if ($('newDialog').returnValue !== 'create') return;
  const form = $('newForm');
  history.reset(createDocument(form.elements.preset.value, form.elements.name.value)); selected = null; save(); render(); say('Nouveau document créé.');
});
$('saveFile').addEventListener('click', () => download(fileName('.wdesign.json'), new Blob([JSON.stringify(doc())], {type: 'application/json'})));
$('openFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 60 * 1024 * 1024) throw Error('fichier trop volumineux');
    history.reset(normalise(JSON.parse(await file.text()))); selected = null; save(); render(); say('Projet ouvert.');
  } catch (error) { say('Ouverture refusée : ' + (error instanceof SyntaxError ? 'ce fichier n’est pas un projet Designer' : error.message), true); }
});
$('exportSvg').addEventListener('click', () => download(fileName('.svg'), new Blob([toSvg(doc())], {type: 'image/svg+xml'})));
$('exportPng').addEventListener('click', async () => {
  const current = doc(), url = URL.createObjectURL(new Blob([toSvg(current)], {type: 'image/svg+xml'}));
  try {
    const picture = await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(Error('rendu impossible')); image.src = url; });
    const canvas = h('canvas', {width: current.width, height: current.height});
    canvas.getContext('2d').drawImage(picture, 0, 0, current.width, current.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('image trop grande pour ce navigateur');
    download(fileName('.png'), blob);
    say(`PNG exporté : ${current.width} × ${current.height} px.`);
  } catch (error) { say('Export PNG impossible : ' + error.message, true); }
  finally { URL.revokeObjectURL(url); }
});

// ---- Start
try { const saved = localStorage.getItem(KEY); if (saved) history.reset(normalise(JSON.parse(saved))); }
catch { say('Le document enregistré dans ce navigateur était illisible : nouveau document.', true); }
window.addEventListener('resize', renderView);
render();
