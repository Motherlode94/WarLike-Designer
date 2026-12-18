// WarLike Designer — the document: a page of layers (shapes, text, images), the rules that keep
// it valid, and its drawing as SVG. Pure functions: every change returns a new document.

export const SCHEMA = 'warlike.designer.v1';
export const PRESETS = [
  {id: 'cover', label: 'Pochette carrée', width: 3000, height: 3000},
  {id: 'square', label: 'Publication carrée', width: 1080, height: 1080},
  {id: 'story', label: 'Story verticale', width: 1080, height: 1920},
  {id: 'banner', label: 'Bannière', width: 1500, height: 500},
  {id: 'poster', label: 'Affiche A3 (300 ppp)', width: 3508, height: 4961},
  {id: 'thumbnail', label: 'Miniature vidéo', width: 1280, height: 720},
];
// Fonts are named by role and drawn with what the device has: no font file is loaded or embedded.
export const FONTS = [
  {id: 'sans', label: 'Sans empattement', stack: 'Inter, "Segoe UI", Helvetica, Arial, sans-serif'},
  {id: 'serif', label: 'Avec empattement', stack: 'Georgia, "Times New Roman", serif'},
  {id: 'display', label: 'Titre gras', stack: 'Impact, "Arial Black", "Helvetica Neue", sans-serif'},
  {id: 'mono', label: 'Chasse fixe', stack: '"Courier New", Consolas, monospace'},
];
export const TYPES = [{id: 'text', label: 'Texte'}, {id: 'rect', label: 'Rectangle'}, {id: 'ellipse', label: 'Ellipse'}, {id: 'image', label: 'Image'}];
const LIMITS = {size: 8000, layers: 200, text: 2000, name: 80, image: 6 * 1024 * 1024};

const fail = message => { throw new Error(message); };
const number = (value, fallback, low, high) => { const v = Number(value); return Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : fallback; };
const colour = (value, fallback) => typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value.toLowerCase() : fallback;
const paint = (value, fallback) => value === 'none' ? 'none' : colour(value, fallback);
const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
// Embedded pictures only: a data URL of a raster image. No link to anything outside the document.
export const isImage = value => typeof value === 'string' && value.length <= LIMITS.image * 1.4 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value);
const newId = () => globalThis.crypto.randomUUID();

function layerFields(type, input, previous = {}) {
  const get = key => input[key] ?? previous[key];
  // An invalid colour or choice keeps what the layer had, then falls back to the default.
  const choice = (key, allowed, fallback) => allowed.includes(input[key]) ? input[key] : allowed.includes(previous[key]) ? previous[key] : fallback;
  const base = {
    name: text(get('name'), LIMITS.name).trim() || TYPES.find(t => t.id === type).label,
    x: number(get('x'), 0, -LIMITS.size, 2 * LIMITS.size), y: number(get('y'), 0, -LIMITS.size, 2 * LIMITS.size),
    w: number(get('w'), 100, 1, 2 * LIMITS.size), h: number(get('h'), 100, 1, 2 * LIMITS.size),
    rotation: number(get('rotation'), 0, -360, 360), opacity: number(get('opacity'), 1, 0, 1), visible: get('visible') !== false,
  };
  if (type === 'rect' || type === 'ellipse') return {...base, fill: paint(input.fill, paint(previous.fill, '#8e80ff')), stroke: paint(input.stroke, paint(previous.stroke, 'none')), strokeWidth: number(get('strokeWidth'), 0, 0, 400),
    ...(type === 'rect' ? {radius: number(get('radius'), 0, 0, LIMITS.size)} : {})};
  if (type === 'text') return {...base, text: text(get('text') ?? 'Texte', LIMITS.text), fill: colour(input.fill, colour(previous.fill, '#ffffff')), font: choice('font', FONTS.map(f => f.id), 'sans'),
    fontSize: number(get('fontSize'), 96, 4, 2000), bold: get('bold') === true, italic: get('italic') === true, align: choice('align', ['left', 'center', 'right'], 'left'),
    lineHeight: number(get('lineHeight'), 1.15, 0.5, 4)};
  if (type === 'image') { const src = get('src'); return {...base, src: isImage(src) ? src : fail('Image non prise en charge (PNG, JPEG ou WEBP intégré)')}; }
  return fail('Type de calque inconnu');
}

export function createDocument(presetId = 'square', name = 'Sans titre') {
  const preset = PRESETS.find(p => p.id === presetId) ?? fail('Format inconnu');
  return {schema: SCHEMA, name: text(name, LIMITS.name).trim() || 'Sans titre', width: preset.width, height: preset.height, background: '#11141b', layers: []};
}

export function setPage(doc, input) {
  return {...doc, name: 'name' in input ? text(input.name, LIMITS.name).trim() || 'Sans titre' : doc.name, width: Math.round(number(input.width ?? doc.width, doc.width, 16, LIMITS.size)),
    height: Math.round(number(input.height ?? doc.height, doc.height, 16, LIMITS.size)), background: colour(input.background ?? doc.background, doc.background)};
}

// A new layer is centred on the page and sized in proportion to it; layers are listed back to front.
export function addLayer(doc, type, input = {}, id = newId) {
  if (!TYPES.some(t => t.id === type)) fail('Type de calque inconnu');
  if (doc.layers.length >= LIMITS.layers) fail('Nombre maximal de calques atteint');
  const side = Math.min(doc.width, doc.height), w = input.w ?? (type === 'text' ? doc.width * 0.8 : side * 0.4), h = input.h ?? (type === 'text' ? side * 0.14 : side * 0.4);
  const defaults = {w, h, x: (doc.width - w) / 2, y: (doc.height - h) / 2, ...(type === 'text' ? {fontSize: Math.round(side * 0.1), align: 'center'} : {})};
  const layer = {id: id(), type, ...layerFields(type, {...defaults, ...input})};
  return {doc: {...doc, layers: [...doc.layers, layer]}, layer};
}

export function updateLayer(doc, id, input) {
  const previous = doc.layers.find(l => l.id === id) ?? fail('Calque introuvable');
  const layer = {id, type: previous.type, ...layerFields(previous.type, input, previous)};
  return {doc: {...doc, layers: doc.layers.map(l => l.id === id ? layer : l)}, layer};
}

export const removeLayer = (doc, id) => ({...doc, layers: doc.layers.filter(l => l.id !== id)});

export function duplicateLayer(doc, id, newLayerId = newId) {
  const index = doc.layers.findIndex(l => l.id === id);
  if (index < 0) fail('Calque introuvable');
  if (doc.layers.length >= LIMITS.layers) fail('Nombre maximal de calques atteint');
  const source = doc.layers[index], shift = Math.round(Math.min(doc.width, doc.height) * 0.03);
  const layer = {...source, id: newLayerId(), name: text(source.name + ' (copie)', LIMITS.name), x: source.x + shift, y: source.y + shift};
  return {doc: {...doc, layers: [...doc.layers.slice(0, index + 1), layer, ...doc.layers.slice(index + 1)]}, layer};
}

// direction: 1 brings the layer one step forward, -1 sends it one step back.
export function reorderLayer(doc, id, direction) {
  const index = doc.layers.findIndex(l => l.id === id), target = index + Math.sign(direction);
  if (index < 0 || target < 0 || target >= doc.layers.length) return doc;
  const layers = [...doc.layers];
  [layers[index], layers[target]] = [layers[target], layers[index]];
  return {...doc, layers};
}

// The front-most visible layer under a point of the page, taking rotation into account.
export function hitTest(doc, x, y) {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const layer = doc.layers[i];
    if (!layer.visible) continue;
    const cx = layer.x + layer.w / 2, cy = layer.y + layer.h / 2, angle = -layer.rotation * Math.PI / 180;
    const dx = x - cx, dy = y - cy, lx = dx * Math.cos(angle) - dy * Math.sin(angle), ly = dx * Math.sin(angle) + dy * Math.cos(angle);
    if (Math.abs(lx) > layer.w / 2 || Math.abs(ly) > layer.h / 2) continue;
    if (layer.type === 'ellipse' && (lx / (layer.w / 2)) ** 2 + (ly / (layer.h / 2)) ** 2 > 1) continue;
    return layer;
  }
  return null;
}

// Reads a saved or opened document. Anything malformed is refused or dropped.
export function normalise(raw) {
  if (!raw || typeof raw !== 'object' || raw.schema !== SCHEMA || !Array.isArray(raw.layers)) fail('Document Designer non reconnu');
  const page = setPage({name: 'Sans titre', width: 1080, height: 1080, background: '#11141b'}, raw), seen = new Set(), layers = [];
  for (const item of raw.layers.slice(0, LIMITS.layers)) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(item.id) || seen.has(item.id) || !TYPES.some(t => t.id === item.type)) continue;
    try { layers.push({id: item.id, type: item.type, ...layerFields(item.type, item)}); seen.add(item.id); } catch { /* an image that is not an embedded picture is dropped */ }
  }
  return {schema: SCHEMA, ...page, layers};
}

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const round = value => Math.round(value * 100) / 100;

// The document as a standalone SVG: the preview, the SVG export and the source of the PNG export.
export function toSvg(doc) {
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}">`,
    `<rect width="${doc.width}" height="${doc.height}" fill="${doc.background}"/>`];
  for (const l of doc.layers) {
    if (!l.visible) continue;
    const cx = round(l.x + l.w / 2), cy = round(l.y + l.h / 2);
    const common = `${l.rotation ? ` transform="rotate(${round(l.rotation)} ${cx} ${cy})"` : ''}${l.opacity < 1 ? ` opacity="${round(l.opacity)}"` : ''}`;
    const outline = l.stroke && l.stroke !== 'none' && l.strokeWidth > 0 ? ` stroke="${l.stroke}" stroke-width="${round(l.strokeWidth)}"` : '';
    if (l.type === 'rect') parts.push(`<rect x="${round(l.x)}" y="${round(l.y)}" width="${round(l.w)}" height="${round(l.h)}"${l.radius ? ` rx="${round(Math.min(l.radius, l.w / 2, l.h / 2))}"` : ''} fill="${l.fill}"${outline}${common}/>`);
    else if (l.type === 'ellipse') parts.push(`<ellipse cx="${cx}" cy="${cy}" rx="${round(l.w / 2)}" ry="${round(l.h / 2)}" fill="${l.fill}"${outline}${common}/>`);
    else if (l.type === 'image') parts.push(`<image x="${round(l.x)}" y="${round(l.y)}" width="${round(l.w)}" height="${round(l.h)}" preserveAspectRatio="xMidYMid slice" href="${escape(l.src)}"${common}/>`);
    else {
      const lines = l.text.split('\n'), step = l.fontSize * l.lineHeight, anchor = {left: 'start', center: 'middle', right: 'end'}[l.align];
      const x = round(l.align === 'left' ? l.x : l.align === 'right' ? l.x + l.w : cx), first = l.y + (l.h - step * lines.length) / 2 + l.fontSize * 0.82 + (step - l.fontSize) / 2;
      const stack = escape(FONTS.find(f => f.id === l.font).stack);
      parts.push(`<text x="${x}" font-family="${stack}" font-size="${round(l.fontSize)}"${l.bold ? ' font-weight="700"' : ''}${l.italic ? ' font-style="italic"' : ''} text-anchor="${anchor}" fill="${l.fill}" xml:space="preserve"${common}>` +
        lines.map((line, i) => `<tspan x="${x}" y="${round(first + i * step)}">${escape(line)}</tspan>`).join('') + '</text>');
    }
  }
  return parts.join('') + '</svg>';
}

// Undo and redo: a bounded list of past documents and the position in it.
export function createHistory(doc, limit = 100) {
  let past = [doc], at = 0;
  return {
    get current() { return past[at]; },
    get canUndo() { return at > 0; },
    get canRedo() { return at < past.length - 1; },
    push(next) { if (next === past[at]) return next; past = [...past.slice(Math.max(0, at + 2 - limit), at + 1), next]; at = past.length - 1; return next; },
    // Replaces the current step: a drag is one undo step, however many moves it took.
    amend(next) { past[at] = next; past.length = at + 1; return next; },
    undo() { if (at > 0) at--; return past[at]; },
    redo() { if (at < past.length - 1) at++; return past[at]; },
    reset(next) { past = [next]; at = 0; return next; },
  };
}
