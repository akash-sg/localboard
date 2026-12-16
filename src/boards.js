// Board files, shared by the app and the MCP server. A board is a plain .excalidraw JSON file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { merge } = require('./merge');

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

// ponytail: read-merge-write without a file lock; add one if two AI sessions write the same board.
function write(name, elements, files) {
  fs.mkdirSync(DIR, { recursive: true });
  const next = { type: 'excalidraw', version: 2, source: 'localboard', elements, files };
  const tmp = `${file(name)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next));
  fs.renameSync(tmp, file(name)); // atomic: a crash never leaves half a board
  return next;
}

function save(name, { elements, files = {} }) {
  const old = read(name);
  return write(name, merge(old.elements, elements), { ...old.files, ...files });
}

// Changes elements in place, for edits that the newer-version rule of `save` cannot express.
function edit(name, change) {
  const old = read(name);
  write(name, change(old.elements), old.files);
}

function rename(from, to) {
  // Windows file names ignore case, so changing only the case is not "taken".
  if (from.toLowerCase() !== to.toLowerCase() && fs.existsSync(file(to))) throw new Error('A board with that name exists.');
  if (fs.existsSync(file(from))) fs.renameSync(file(from), file(to));
}

module.exports = { DIR, file, list, read, save, edit, rename, merge };
