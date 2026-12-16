// One-click set-up of AI apps on this computer: writes the Localboard server into their own settings.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const home = () => os.homedir();
const exists = (file) => fs.existsSync(file);
const readText = (file) => (exists(file) ? fs.readFileSync(file, 'utf8') : '');

// Keeps the previous settings beside the new ones, and never leaves a half-written file.
function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (exists(file)) fs.copyFileSync(file, `${file}.before-localboard`);
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

// The Microsoft Store build of Claude keeps its settings in its own private folder.
function desktopDirs() {
  const roaming = process.env.APPDATA || path.join(home(), 'AppData/Roaming');
  const local = process.env.LOCALAPPDATA || path.join(home(), 'AppData/Local');
  const packages = path.join(local, 'Packages');
  const store = exists(packages) ? fs.readdirSync(packages).filter((name) => name.startsWith('Claude_')) : [];
  return [path.join(roaming, 'Claude'), ...store.map((name) => path.join(packages, name, 'LocalCache/Roaming/Claude'))].filter(exists);
}

function claudeCli() {
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const folders = [...(process.env.PATH || '').split(path.delimiter), path.join(home(), '.local/bin'), path.join(process.env.APPDATA || '', 'npm')];
  for (const folder of folders.filter(Boolean)) for (const name of names) if (exists(path.join(folder, name))) return path.join(folder, name);
  return null;
}

const claudeSettings = () => path.join(process.env.CLAUDE_CONFIG_DIR || home(), '.claude.json');
const codexDir = () => process.env.CODEX_HOME || path.join(home(), '.codex');

const json = (file) => {
  const text = readText(file);
  return text.trim() ? JSON.parse(text) : {}; // a damaged settings file throws, and is left alone
};

// Drops [mcp_servers.localboard] and its sub-tables, keeping everything else as it was.
function withoutCodexEntry(text) {
  let ours = false;
  return text
    .split('\n')
    .filter((line) => {
      if (/^\s*\[/.test(line)) ours = /^\s*\[mcp_servers\.("?)localboard\1[\].]/.test(line);
      return !ours;
    })
    .join('\n')
    .trimEnd();
}

const run = (file, args) =>
  new Promise((resolve, reject) => {
    const done = (error, stdout, stderr) => (error ? reject(new Error((stderr || stdout || error.message).trim())) : resolve(stdout));
    // a .cmd file needs the shell, so every argument is quoted (Windows paths cannot contain quotes)
    if (/\.cmd$/i.test(file)) execFile(`"${file}"`, args.map((a) => `"${a}"`), { shell: true, timeout: 60000 }, done);
    else execFile(file, args, { timeout: 60000 }, done);
  });

// `server` is { command, args, env }: how to start the Localboard MCP server.
const CLIENTS = {
  'claude-code': {
    label: 'Claude Code',
    installed: () => !!claudeCli(),
    connected: (server) => json(claudeSettings()).mcpServers?.localboard?.args?.[0] === server.args[0],
    async connect(server) {
      const cli = claudeCli();
      await run(cli, ['mcp', 'remove', '--scope', 'user', 'localboard']).catch(() => {}); // replace an older one
      const env = Object.entries(server.env).flatMap(([key, value]) => ['--env', `${key}=${value}`]);
      // "user" scope: available in every folder, not only the one a terminal happens to be in
      await run(cli, ['mcp', 'add', '--scope', 'user', 'localboard', ...env, '--', server.command, ...server.args]);
    },
  },
  'claude-desktop': {
    label: 'Claude Desktop',
    installed: () => desktopDirs().length > 0,
    connected: (server) => desktopDirs().every((dir) => json(path.join(dir, 'claude_desktop_config.json')).mcpServers?.localboard?.args?.[0] === server.args[0]),
    connect(server) {
      for (const dir of desktopDirs()) {
        const file = path.join(dir, 'claude_desktop_config.json');
        const settings = json(file);
        write(file, JSON.stringify({ ...settings, mcpServers: { ...settings.mcpServers, localboard: server } }, null, 2));
      }
    },
  },
  codex: {
    label: 'Codex',
    installed: () => exists(codexDir()),
    connected: (server) => readText(path.join(codexDir(), 'config.toml')).includes(JSON.stringify(server.args[0])),
    connect(server) {
      const file = path.join(codexDir(), 'config.toml');
      const env = Object.entries(server.env).map(([key, value]) => `${key} = ${JSON.stringify(value)}`);
      const entry = [
        '[mcp_servers.localboard]',
        `command = ${JSON.stringify(server.command)}`,
        `args = [${server.args.map((a) => JSON.stringify(a)).join(', ')}]`,
        `env = { ${env.join(', ')} }`,
      ].join('\n');
      write(file, `${[withoutCodexEntry(readText(file)), entry].filter(Boolean).join('\n\n')}\n`);
    },
  },
};

function status(server) {
  return Object.entries(CLIENTS).map(([id, client]) => {
    let connected = false;
    try {
      connected = client.installed() && client.connected(server);
    } catch {
      // unreadable settings: shown as not connected, and connecting reports why
    }
    return { id, label: client.label, installed: client.installed(), connected };
  });
}

async function connect(id, server) {
  if (!Object.hasOwn(CLIENTS, id) || !CLIENTS[id].installed()) throw new Error('That app was not found on this computer.');
  await CLIENTS[id].connect(server);
}

module.exports = { status, connect };
