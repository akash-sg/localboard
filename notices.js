// Writes the license notices of everything bundled into the app. MIT and similar licenses require
// their text to travel with copies, and it is read from what esbuild actually included.
const fs = require('node:fs');
const path = require('node:path');

module.exports = function notices(metafiles) {
  const folders = new Set();
  for (const input of metafiles.flatMap((m) => Object.keys(m.inputs))) {
    // the innermost node_modules folder names the package
    const found = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
    if (found) folders.add(found[1]);
  }
  const entries = new Map();
  const missing = [];
  for (const folder of folders) {
    const { name, version, license } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const own = path.join('licenses', `${name.replace(/^@(excalidraw|radix-ui)\/.*/, '$1')}.txt`);
    const inside = fs.readdirSync(folder).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f));
    const texts = (inside.length ? inside.map((f) => path.join(folder, f)) : fs.existsSync(own) ? [own] : []).map((f) => fs.readFileSync(f, 'utf8').trim());
    if (!texts.length) missing.push(name);
    entries.set(`${name} ${version}`, `${name} ${version} (${typeof license === 'string' ? license : 'see text'})\n\n${texts.join('\n\n') || 'No license file is included with this package.'}`);
  }
  const intro =
    'Localboard is built on Excalidraw (https://github.com/excalidraw/excalidraw) and the software below.\n' +
    'The drawing fonts are those distributed with Excalidraw; each font file carries its own license details.';
  const text = [intro, ...[...entries.keys()].sort().map((key) => entries.get(key))].join(`\n\n${'-'.repeat(70)}\n\n`);
  return { text: `${text}\n`, count: entries.size, missing };
};
