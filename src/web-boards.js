// The browser's version of `window.boards`: boards live in this browser (IndexedDB).
import { guest, join, joining, onChanged, sharing } from './share';

function host() {
  const db = new Promise((resolve, reject) => {
    const open = indexedDB.open('localboard', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('boards');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const request = async (mode, run) => {
    const store = (await db).transaction('boards', mode).objectStore('boards');
    return new Promise((resolve, reject) => {
      const r = run(store);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  };
  // With auto save off, changed boards stay in memory until the person saves them.
  let autoSave = true;
  const dirty = new Set();
  const dirtyListeners = new Set();
  const tellDirty = () => dirtyListeners.forEach((fn) => fn(dirty.size > 0));
  const saveNow = async () => {
    for (const name of dirty) {
      const doc = await load(name);
      await request('readwrite', (s) => s.put(doc, name));
    }
    dirty.clear();
    tellDirty();
  };
  addEventListener('beforeunload', (event) => {
    if (dirty.size) event.preventDefault(); // the browser asks before closing
  });

  // One in-memory copy per board, so local and guest edits are applied one after the other.
  const docs = new Map();
  const load = (name) => {
    if (!docs.has(name)) docs.set(name, request('readonly', (s) => s.get(name)).then((d) => d || { elements: [], files: {} }));
    return docs.get(name);
  };

  async function persist(name, doc) {
    if (autoSave) return request('readwrite', (s) => s.put(doc, name));
    dirty.add(name);
    tellDirty();
  }
  const share = sharing({ load, persist, base: `${location.origin}${location.pathname}` });

  return {
    ...share.api,
    list: async () => [...new Set([...(await request('readonly', (s) => s.getAllKeys())), ...dirty])].sort(),
    setAutoSave: (on) => {
      autoSave = on;
      if (on) saveNow();
    },
    saveNow,
    remove: async (name) => {
      await load(name); // lets a save that is already on its way finish first
      if (share.board() === name) share.api.stop();
      docs.delete(name);
      if (dirty.delete(name)) tellDirty();
      await request('readwrite', (s) => s.delete(name));
    },
    onDirty: (fn) => (dirtyListeners.add(fn), fn(dirty.size > 0), () => dirtyListeners.delete(fn)),
    rename: async (from, to) => {
      if (await request('readonly', (s) => s.count(to))) throw new Error('A board with that name exists.');
      const doc = await load(from);
      const stored = await request('readonly', (s) => s.get(from));
      if (stored) {
        await request('readwrite', (s) => s.put(stored, to));
        await request('readwrite', (s) => s.delete(from));
      }
      docs.set(to, Promise.resolve(doc));
      docs.delete(from);
      if (dirty.delete(from)) dirty.add(to);
      share.renamed(from, to);
    },
    read: async (name) => structuredClone(await load(name)),
    save: (name, data) => share.update(name, data),
    onChanged,
  };
}

window.boards = joining() ? guest(joining()) : host();
window.boards.join = join;

addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  window.boards.installPrompt = event;
});

// Counts a visit to the public website (GoatCounter, no cookies). The path is fixed on purpose:
// the page address can hold a share code. Copies of this app hosted elsewhere are not counted.
if (location.hostname === 'akash-sg.github.io') {
  new Image().src = `https://akash-sg.goatcounter.com/count?p=/localboard/&t=Localboard&rnd=${Math.random().toString(36).slice(2)}`;
}

// The offline copy noticed a newer version: the app offers to reload.
navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data !== 'updated') return;
  window.boards.updateReady = true;
  dispatchEvent(new Event('boards-update'));
});

navigator.serviceWorker?.ready.then((registration) => registration.active.postMessage('check'));

// Keep the app on this device so it opens again without downloading (and offline).
navigator.serviceWorker?.register('sw.js');
// Ask the browser not to delete the boards when space runs low.
navigator.storage?.persist?.();
