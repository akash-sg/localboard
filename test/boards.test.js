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

test('MCP: add, read, delete', async (t) => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
  const [command, script, extra] = process.env.MCP_APP
    ? [process.env.MCP_APP, path.join(path.dirname(process.env.MCP_APP), 'resources/app.asar/out/mcp.js'), { ELECTRON_RUN_AS_NODE: '1' }]
    : [process.execPath, path.join(__dirname, '../out/mcp.js'), {}];
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command, args: [script], env: { ...process.env, ...extra } }));
  t.after(() => client.close()); // also when a check fails, or the run never ends
  const call = async (name, args) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);

  const { added } = await call('add_elements', { board: 'ai', elements: [{ type: 'rectangle', x: 0, y: 0, width: 200, height: 80, text: 'Hi' }] });
  assert.strictEqual((await call('read_board', { board: 'ai' }))[0].text, 'Hi');
  assert.strictEqual((await call('delete_elements', { board: 'ai', ids: added })).deleted, 1);
  assert.deepStrictEqual(await call('read_board', { board: 'ai' }), []);

  // a diagram: a sticky note and a box, joined by id, then moved and reworded
  const { ids } = await call('add_elements', {
    board: 'flow',
    elements: [
      { id: 'go', type: 'arrow', from: 'a', to: 'b' },
      { id: 'a', type: 'sticky', x: 0, y: 0, text: 'Start' },
      { id: 'b', type: 'rectangle', x: 400, y: 0, text: 'Sign in' },
    ],
  });
  await call('update_elements', { board: 'flow', changes: [{ id: ids.b, x: 500, text: 'Log in' }] });
  const drawn = Object.fromEntries((await call('read_board', { board: 'flow' })).map((el) => [el.id, el]));
  assert.strictEqual(drawn[ids.a].type, 'sticky');
  assert.deepStrictEqual([drawn[ids.go].from, drawn[ids.go].to], [ids.a, ids.b]);
  assert.deepStrictEqual([drawn[ids.b].x, drawn[ids.b].text], [500, 'Log in']);
  assert.ok(drawn[ids.go].x > 180 && drawn[ids.go].x + drawn[ids.go].width < 500, 'the arrow runs between the two');
  assert.ok(drawn[ids.go].x + drawn[ids.go].width > 440, 'the arrow followed the moved box');
});

test('one-click connect keeps the other settings of an AI app', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'localboard-home-'));
  Object.assign(process.env, { APPDATA: path.join(home, 'roaming'), LOCALAPPDATA: path.join(home, 'local'), CODEX_HOME: path.join(home, 'codex') });
  const desktop = path.join(home, 'roaming', 'Claude', 'claude_desktop_config.json');
  const codex = path.join(home, 'codex', 'config.toml');
  fs.mkdirSync(path.dirname(desktop), { recursive: true });
  fs.mkdirSync(path.dirname(codex), { recursive: true });
  fs.writeFileSync(desktop, '{"theme":"dark","mcpServers":{"other":{"command":"x"}}}');
  fs.writeFileSync(codex, 'model = "m"\n\n[mcp_servers.localboard]\ncommand = "old"\n\n[mcp_servers.localboard.env]\nA = "1"\n\n[mcp_servers.other]\ncommand = "y"\n');

  const connect = require('../src/connect');
  const server = { command: 'C:\\Program Files\\Localboard\\Localboard.exe', args: ['C:\\app\\mcp.js'], env: { ELECTRON_RUN_AS_NODE: '1' } };
  await connect.connect('claude-desktop', server);
  await connect.connect('codex', server);
  await connect.connect('codex', server); // again: still one entry

  const settings = JSON.parse(fs.readFileSync(desktop, 'utf8'));
  assert.deepStrictEqual([settings.theme, settings.mcpServers.other.command, settings.mcpServers.localboard], ['dark', 'x', server]);
  const toml = fs.readFileSync(codex, 'utf8');
  assert.strictEqual(toml.split('[mcp_servers.localboard]').length, 2);
  assert.ok(!toml.includes('"old"') && !toml.includes('A = "1"') && toml.includes('model = "m"') && toml.includes('[mcp_servers.other]'));
  const status = Object.fromEntries(connect.status(server).map((c) => [c.id, c.connected]));
  assert.deepStrictEqual([status['claude-desktop'], status.codex], [true, true]);

  fs.writeFileSync(desktop, 'not json'); // a damaged file is left as it is
  await assert.rejects(async () => connect.connect('claude-desktop', server));
  assert.strictEqual(fs.readFileSync(desktop, 'utf8'), 'not json');
});

test('a pasted AI reply keeps only known, sane fields', () => {
  const { parseReply } = require('../src/ai');
  const [box, arrow] = parseReply('Sure:\n```json\n[{"type":"rectangle","x":1,"y":2,"text":"Hi","link":"javascript:alert(1)","backgroundColor":"url(x)"},{"type":"arrow","x":0,"y":0,"points":[[0,0],["a",1]]},{"type":"iframe","x":0,"y":0}]\n```');
  assert.deepStrictEqual(box, { type: 'rectangle', x: 1, y: 2, label: { text: 'Hi' } });
  assert.deepStrictEqual(arrow.points, [[0, 0], [100, 0]]);
  assert.throws(() => parseReply('no json here'));
});
