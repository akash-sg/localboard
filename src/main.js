const { app, BrowserWindow, dialog, ipcMain, session, clipboard, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const boards = require('./boards');
const connect = require('./connect');
const checkForUpdates = require('./updates');
const { apply } = require('./merge');

// How an AI app starts our MCP server: this same program, run as plain Node.
const mcpServer = () => ({
  command: process.execPath,
  args: [path.join(app.getAppPath(), 'out', 'mcp.js')],
  env: { ELECTRON_RUN_AS_NODE: '1' },
});

app.whenReady().then(() => {
  // Nothing leaves the computer: every web request from the window is refused. Only while the person
  // is sharing or has joined a board, the service that introduces the two devices is let through.
  let online = false;
  ipcMain.handle('online', (_e, on) => void (online = !!on));
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, done) =>
    done({ cancel: !(online && /^(https|wss):\/\/0\.peerjs\.com[:/]/.test(d.url)) }),
  );
  boards.list();

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), spellcheck: false },
  });
  // Only this project's own pages may be opened, and in the person's browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(github\.com\/akash-sg\/localboard|akash-sg\.github\.io\/localboard)(\/|#|$)/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Reloading our own page is how a board is joined and left; going anywhere else is not allowed.
  win.webContents.on('will-navigate', (e) => {
    if (e.url.split('#')[0] !== win.webContents.getURL().split('#')[0]) e.preventDefault();
  });

  // With auto save off, changes wait here until the person saves them.
  let autoSave = true;
  const unsaved = new Map();
  const tellDirty = () => win.webContents.send('dirty', unsaved.size > 0);
  const saveAll = () => {
    for (const [name, data] of unsaved) boards.save(name, data);
    unsaved.clear();
    tellDirty();
  };
  const read = (name) => {
    const doc = boards.read(name);
    if (unsaved.has(name)) apply(doc, unsaved.get(name));
    return doc;
  };
  ipcMain.handle('list', () => [...new Set([...boards.list(), ...unsaved.keys()])].sort());
  ipcMain.handle('read', (_e, name) => read(name));
  ipcMain.handle('save', (_e, name, data) => {
    if (autoSave) return void boards.save(name, data);
    if (!apply(read(name), data)) return;
    const waiting = unsaved.get(name) || { elements: [], files: {} };
    apply(waiting, data);
    unsaved.set(name, waiting);
    tellDirty();
  });
  ipcMain.handle('rename', (_e, from, to) => {
    boards.rename(from, to);
    if (unsaved.has(from)) {
      unsaved.set(to, unsaved.get(from));
      unsaved.delete(from);
    }
  });
  ipcMain.handle('remove', async (_e, name) => {
    unsaved.delete(name);
    tellDirty();
    // To the Recycle Bin, so a mistake can be undone.
    if (fs.existsSync(boards.file(name))) await shell.trashItem(boards.file(name));
  });
  ipcMain.handle('auto-save', (_e, on) => {
    autoSave = !!on;
    if (autoSave) saveAll();
  });
  ipcMain.handle('save-now', () => saveAll());
  win.on('close', (event) => {
    if (!unsaved.size) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      message: 'Save your changes before closing?',
      buttons: ['Save', "Don't save", 'Cancel'],
      defaultId: 0,
      cancelId: 2,
    });
    if (choice === 2) return event.preventDefault();
    if (choice === 1) return unsaved.clear();
    try {
      saveAll();
    } catch (e) {
      event.preventDefault(); // never close over work that could not be written
      dialog.showErrorBox('Could not save', e.message);
    }
  });
  ipcMain.handle('folder', () => shell.openPath(boards.DIR));
  ipcMain.handle('ai-status', () => connect.status(mcpServer()));
  ipcMain.handle('ai-connect', async (_e, id) => {
    await connect.connect(id, mcpServer());
    return connect.status(mcpServer());
  });
  // for any other app that reads the usual MCP settings
  ipcMain.handle('ai-copy', () => clipboard.writeText(JSON.stringify({ mcpServers: { localboard: mcpServer() } }, null, 2)));

  // Tell the window when a board changes on disk (an AI drawing on it).
  let timer;
  const changed = new Set();
  fs.watch(boards.DIR, (_event, filename) => {
    if (!filename?.endsWith('.excalidraw')) return;
    changed.add(filename.slice(0, -11));
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const name of changed) if (!win.isDestroyed()) win.webContents.send('changed', name);
      changed.clear();
    }, 100);
  });

  win.loadFile(path.join(__dirname, 'index.html'));
  checkForUpdates(win);
});

app.on('window-all-closed', () => app.quit());
