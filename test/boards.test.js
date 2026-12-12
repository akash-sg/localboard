// Drives the built MCP server the way an AI client does, against a temporary boards folder.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localboard-'));
process.env.LOCALBOARD_DIR = dir;
const boards = require('../src/boards');

test('newer versions win and unsafe names are refused', () => {
  boards.save('t', { elements: [{ id: 'a', version: 2 }] });
  boards.save('t', { elements: [{ id: 'a', version: 1 }, { id: 'b' }] });
  assert.deepStrictEqual(boards.read('t').elements, [{ id: 'a', version: 2 }, { id: 'b' }]);
  assert.throws(() => boards.read('../secrets'));
});

test('a repeated change is not passed on, and ties resolve the same way everywhere', () => {
  const { apply, merge } = require('../src/merge');
  const doc = { elements: [], files: {} };
  const change = { elements: [{ id: 'a', version: 1, versionNonce: 5 }] };
  assert.ok(apply(doc, change));
  assert.strictEqual(apply(doc, change), null);
  const other = [{ id: 'a', version: 1, versionNonce: 3 }];
  assert.deepStrictEqual(merge(doc.elements, other), merge(other, doc.elements));
});

test('MCP: add, read, delete', async () => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
  const [command, script, extra] = process.env.MCP_APP
    ? [process.env.MCP_APP, path.join(path.dirname(process.env.MCP_APP), 'resources/app.asar/out/mcp.js'), { ELECTRON_RUN_AS_NODE: '1' }]
    : [process.execPath, path.join(__dirname, '../out/mcp.js'), {}];
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command, args: [script], env: { ...process.env, ...extra } }));
  const call = async (name, args) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);

  const { added } = await call('add_elements', { board: 'ai', elements: [{ type: 'rectangle', x: 0, y: 0, width: 200, height: 80, text: 'Hi' }] });
  assert.strictEqual((await call('read_board', { board: 'ai' }))[0].text, 'Hi');
  assert.strictEqual((await call('delete_elements', { board: 'ai', ids: added })).deleted, 1);
  assert.deepStrictEqual(await call('read_board', { board: 'ai' }), []);
  await client.close();
});

test('a pasted AI reply keeps only known, sane fields', () => {
  const { parseReply } = require('../src/ai');
  const [box, arrow] = parseReply('Sure:\n```json\n[{"type":"rectangle","x":1,"y":2,"text":"Hi","link":"javascript:alert(1)","backgroundColor":"url(x)"},{"type":"arrow","x":0,"y":0,"points":[[0,0],["a",1]]},{"type":"iframe","x":0,"y":0}]\n```');
  assert.deepStrictEqual(box, { type: 'rectangle', x: 1, y: 2, label: { text: 'Hi' } });
  assert.deepStrictEqual(arrow.points, [[0, 0], [100, 0]]);
  assert.throws(() => parseReply('no json here'));
});
