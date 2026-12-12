const { app, BrowserWindow, ipcMain, session, clipboard, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const boards = require('./boards');
const checkForUpdates = require('./updates');

function connectCommands() {
  const script = path.join(app.getAppPath(), 'out', 'mcp.js');
  const run = `localboard --env ELECTRON_RUN_AS_NODE=1 -- "${process.execPath}" "${script}"`;
  return `claude mcp add ${run}\ncodex mcp add ${run}\n`;
}

app.whenReady().then(() => {
  // Nothing leaves the computer: every web request from the window is refused.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, done) =>
    done({ cancel: true }),
  );
  boards.list();

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  ipcMain.handle('list', () => boards.list());
  ipcMain.handle('read', (_e, name) => boards.read(name));
  ipcMain.handle('save', (_e, name, data) => void boards.save(name, data));
  ipcMain.handle('folder', () => shell.openPath(boards.DIR));
  ipcMain.handle('copy-connect', () => clipboard.writeText(connectCommands()));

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
