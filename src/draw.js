// Turns what an AI asks for into board elements, and board elements back into something short to read.
// New elements carry no version: the app turns them into full Excalidraw elements when it shows them.
const { randomUUID } = require('node:crypto');

const SHAPES = ['rectangle', 'ellipse', 'diamond', 'sticky'];
const CLEAN = { roughness: 0 };

function size(el) {
  if (el.type === 'sticky') return { width: el.width ?? 180, height: el.height ?? 180 };
  const lines = (el.text || '').split('\n');
  const longest = Math.max(...lines.map((line) => line.length));
  return { width: el.width ?? Math.min(360, Math.max(160, longest * 11 + 48)), height: el.height ?? Math.max(80, lines.length * 26 + 36) };
}

const centre = (box) => [box.x + (box.width || 0) / 2, box.y + (box.height || 0) / 2];

// Where the line from a box's centre towards a point leaves the box, a little outside it.
function edge(box, [tx, ty]) {
  const [cx, cy] = centre(box);
  const dx = tx - cx;
  const dy = ty - cy;
  const length = Math.hypot(dx, dy) || 1;
  const t = Math.min(1, Math.min(dx ? (box.width || 0) / 2 / Math.abs(dx) : Infinity, dy ? (box.height || 0) / 2 / Math.abs(dy) : Infinity) + 8 / length);
  return [cx + dx * t, cy + dy * t];
}

// The position and points of an arrow that runs from one box to another; a free end stays where it was.
function route(start, end, from, to) {
  const a = start ? edge(start, end ? centre(end) : to) : from;
  const b = end ? edge(end, start ? centre(start) : from) : to;
  return { x: a[0], y: a[1], width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]), points: [[0, 0], [b[0] - a[0], b[1] - a[1]]] };
}

function build(requests, existing) {
  const ids = {};
  const known = new Map(existing.filter((el) => !el.isDeleted).map((el) => [el.id, el]));
  const fresh = new Set();
  const added = [];
  // shapes first, so that arrows can point at anything in the same call
  const linked = (el) => el.from !== undefined || el.to !== undefined;
  for (const request of [...requests].sort((a, b) => linked(a) - linked(b))) {
    const { id: ref, type, text, from, to, ...rest } = request;
    const id = randomUUID();
    if (ref) ids[ref] = id;
    const out = { ...CLEAN, ...rest, type, id, x: rest.x ?? 0, y: rest.y ?? 0 };
    const label = text ? { text, fontFamily: 6 } : undefined;
    if (type === 'text') Object.assign(out, { text: text || '', fontFamily: 6 });
    else if (label) out.label = label;
    if (SHAPES.includes(type)) Object.assign(out, size(request));
    if (type === 'sticky') {
      Object.assign(out, {
        type: 'rectangle',
        backgroundColor: rest.backgroundColor || '#ffec99',
        strokeColor: 'transparent',
        fillStyle: 'solid',
        customData: { sticky: true },
        label: { text: text || 'Note', fontFamily: 6, strokeColor: '#1e1e1e' },
      });
    }
    if (type === 'arrow' || type === 'line') {
      const find = (name) => {
        if (name === undefined) return null;
        const found = known.get(ids[name] ?? name);
        if (!found) throw new Error(`There is no element "${name}" to connect to.`);
        return found;
      };
      const start = find(from);
      const end = find(to);
      if (start || end) {
        const at = [out.x, out.y];
        Object.assign(out, route(start, end, at, start ? [edge(start, at)[0] + 100, edge(start, at)[1]] : at));
        // Excalidraw can keep the arrow attached only to shapes converted together with it.
        if (start && fresh.has(start.id)) out.start = { id: start.id };
        if (end && fresh.has(end.id)) out.end = { id: end.id };
      } else if (!out.points) out.points = [[0, 0], [rest.width ?? 100, rest.height ?? 0]];
    }
    added.push(out);
    known.set(id, out);
    fresh.add(id);
  }
  return { added, ids };
}

const bump = (el) => (el.version ? { version: el.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() } : {});

function change(elements, changes) {
  const byId = new Map(elements.map((el) => [el.id, el]));
  const set = (el, values) => byId.set(el.id, { ...el, ...values, ...bump(el) });
  let updated = 0;
  const resized = new Set(); // boxes that moved or grew, whose arrows must follow
  for (const { id, x, y, text, strokeColor, backgroundColor } of changes) {
    const el = byId.get(id);
    if (!el || el.isDeleted) continue;
    const inside = [...byId.values()].find((other) => other.containerId === id && !other.isDeleted);
    const dx = x === undefined ? 0 : x - el.x;
    const dy = y === undefined ? 0 : y - el.y;
    const values = { x: el.x + dx, y: el.y + dy };
    if (strokeColor) values.strokeColor = strokeColor;
    if (backgroundColor) values.backgroundColor = backgroundColor;
    let lines = 0;
    if (text !== undefined && el.type === 'text') Object.assign(values, { text, originalText: text });
    else if (text !== undefined && el.type !== 'arrow' && el.type !== 'line') {
      // grow the box when the new words would not fit: about 11 pixels a letter, 25 a line
      const perLine = Math.max(1, Math.floor(((el.width || 160) - 20) / 11));
      lines = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
      values.height = Math.max(el.height || 0, lines * 25 + 40);
    }
    if (text !== undefined && el.type !== 'text' && !inside) values.label = { fontFamily: 6, ...el.label, text };
    set(el, values);
    if (inside && (dx || dy || text !== undefined)) {
      const middle = lines ? { y: values.y + (values.height - lines * 25) / 2, height: lines * 25 } : { y: inside.y + dy };
      set(inside, { x: inside.x + dx, ...middle, ...(text !== undefined && { text, originalText: text }) });
    }
    if (dx || dy || values.height > (el.height || 0)) resized.add(id);
    updated++;
  }
  for (const arrow of [...byId.values()]) {
    const from = arrow.startBinding?.elementId ?? arrow.start?.id;
    const to = arrow.endBinding?.elementId ?? arrow.end?.id;
    if (arrow.isDeleted || (!resized.has(from) && !resized.has(to))) continue;
    const last = arrow.points.at(-1);
    const moved = route(byId.get(from), byId.get(to), [arrow.x, arrow.y], [arrow.x + last[0], arrow.y + last[1]]);
    set(arrow, moved);
    const label = [...byId.values()].find((other) => other.containerId === arrow.id && !other.isDeleted);
    if (label) set(label, { x: moved.x + moved.points[1][0] / 2 - (label.width || 0) / 2, y: moved.y + moved.points[1][1] / 2 - (label.height || 0) / 2 });
  }
  return { elements: [...byId.values()], updated };
}

function describe(elements) {
  const live = elements.filter((el) => !el.isDeleted);
  const words = new Map(live.filter((el) => el.containerId).map((el) => [el.containerId, el.originalText ?? el.text]));
  const ids = new Set(live.map((el) => el.id));
  return live
    .filter((el) => !ids.has(el.containerId))
    .map((el) => ({
      id: el.id,
      type: el.customData?.sticky ? 'sticky' : el.type,
      x: Math.round(el.x),
      y: Math.round(el.y),
      width: Math.round(el.width || 0),
      height: Math.round(el.height || 0),
      text: words.get(el.id) ?? el.originalText ?? el.text ?? el.label?.text,
      from: el.startBinding?.elementId ?? el.start?.id,
      to: el.endBinding?.elementId ?? el.end?.id,
      color: el.backgroundColor && el.backgroundColor !== 'transparent' ? el.backgroundColor : undefined,
    }));
}

module.exports = { build, change, describe };
