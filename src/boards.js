// Board files, shared by the app and the MCP server. A board is a plain .excalidraw JSON file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Under the home folder, not Documents: Windows often syncs Documents to OneDrive.
const DIR = process.env.LOCALBOARD_DIR || path.join(os.homedir(), 'Localboard');

function file(name) {
  // Names come from AI tools and the UI: never let one leave DIR.
  if (!/^[\p{L}\p{N} _-]{1,80}$/u.test(name)) throw new Error('Board names use letters, numbers, spaces, - and _ (max 80).');
  return path.join(DIR, `${name}.excalidraw`);
}

function list() {
  fs.mkdirSync(DIR, { recursive: true });
  return fs.readdirSync(DIR).filter((f) => f.endsWith('.excalidraw')).map((f) => f.slice(0, -11)).sort();
}

function read(name) {
  try {
    const data = JSON.parse(fs.readFileSync(file(name), 'utf8'));
    return { elements: data.elements || [], files: data.files || {} };
  } catch (e) {
    if (e.code === 'ENOENT') return { elements: [], files: {} };
    throw e; // a damaged board must not be silently overwritten with an empty one
  }
}

// By id, the higher version wins, so the app and an AI can both write without losing each other's
// work. Elements added by an AI have no version until the app has drawn them.
function merge(a, b) {
  const byId = new Map(a.map((el) => [el.id, el]));
  for (const el of b) {
    const cur = byId.get(el.id);
    if (!cur || (el.version || 0) > (cur.version || 0)) byId.set(el.id, el);
  }
  return [...byId.values()];
}

// ponytail: read-merge-write without a file lock; add one if two AI sessions write the same board.
function save(name, { elements, files = {} }) {
  fs.mkdirSync(DIR, { recursive: true });
  const old = read(name);
  const next = {
    type: 'excalidraw',
    version: 2,
    source: 'localboard',
    elements: merge(old.elements, elements),
    files: { ...old.files, ...files },
  };
  const tmp = `${file(name)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next));
  fs.renameSync(tmp, file(name)); // atomic: a crash never leaves half a board
  return next;
}

module.exports = { DIR, file, list, read, save, merge };
