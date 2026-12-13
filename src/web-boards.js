// The browser's version of `window.boards`: boards live in this browser (IndexedDB), and sharing
// connects other devices straight to this one. The host's copy is the real one.
import { Peer } from 'peerjs';
import { apply } from './merge';
import { receiver, send } from './transfer';

const PREFIX = 'localboard-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((n) => ALPHABET[n % 32]).join('');
const cleanCode = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const pretty = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;

const listeners = new Set();
const notify = (name) => listeners.forEach((fn) => fn(name));
const onChanged = (fn) => (listeners.add(fn), () => listeners.delete(fn));

// Where everyone else's mouse or finger is. Never saved.
const people = new Map();
const watchers = new Set();
const showPeople = () => watchers.forEach((fn) => fn());
const watch = (visible, fn) => {
  const run = () => fn(visible() ? people : new Map());
  watchers.add(run);
  run();
  return () => watchers.delete(run);
};
let lastSent = 0;
const myCursor = (fallback, pointer, button) => {
  if (Date.now() - lastSent < 50) return null;
  lastSent = Date.now();
  return { name: localStorage.name || fallback, x: pointer.x, y: pointer.y, button, tool: pointer.tool };
};
// What another device sends is not trusted: keep only the expected fields.
const cleanCursor = (c, id) =>
  Number.isFinite(c?.x) && Number.isFinite(c?.y)
    ? { id, name: String(c.name).slice(0, 30), x: c.x, y: c.y, button: c.button === 'down' ? 'down' : 'up', tool: c.tool === 'laser' ? 'laser' : 'pointer' }
    : null;
const addPerson = (cursor) => (people.set(cursor.id, cursor), showPeople());
const removePerson = (id) => people.delete(id) && showPeople();

function guest(code) {
  const doc = { elements: [], files: {} };
  let status = { text: '', waiting: true, code: pretty(code) };
  let conn;
  let ready;
  const first = new Promise((resolve) => (ready = resolve));
  const listening = new Set();
  const say = (text) => ((status = { text }), listening.forEach((fn) => fn(status)));
  let peer;
  const connect = () => {
    if (peer) return;
    say('Connecting…');
    peer = new Peer();
    peer.on('open', () => {
    conn = peer.connect(PREFIX + code, { reliable: true, metadata: { name: localStorage.name || '' } });
    conn.on('open', () => say('Waiting for the host to let you in…'));
    const unpack = receiver();
    conn.on('data', (message) => {
      if (message.cursor) return addPerson(message.cursor);
      if (message.left) return removePerson(message.left);
      const data = unpack(message);
      if (!data) return;
      const changed = apply(doc, data);
      say('Connected');
      ready();
      if (changed) notify('shared');
    });
    conn.on('close', () => (people.clear(), showPeople()));
    conn.on('close', () => say('Disconnected. The host declined, stopped sharing or went offline. Reload to retry.'));
  });
    peer.on('error', (e) => say(e.type === 'peer-unavailable' ? 'The host is offline or the code is wrong. Reload to retry.' : `Connection problem: ${e.type}`));
  };
  // Coming from the Join popup, the name has been asked already.
  if (sessionStorage.autoJoin) (delete sessionStorage.autoJoin, setTimeout(connect));

  return {
    guest: true,
    connect,
    list: async () => ['shared'],
    read: () => first.then(() => structuredClone(doc)),
    save: async (_name, data) => {
      const changed = apply(doc, data);
      if (changed && conn?.open) send(conn, changed);
    },
    onChanged,
    onCursors: (_name, fn) => watch(() => true, fn),
    sendCursor: (_name, pointer, button) => {
      const cursor = conn?.open && myCursor('Guest', pointer, button);
      if (cursor) conn.send({ cursor });
    },
    onStatus: (fn) => (listening.add(fn), fn(status), () => listening.delete(fn)),
  };
}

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

  let share = null; // { peer, board, code, conns }
  const listening = new Set();
  const requests = new Map(); // id -> { name, conn }
  const status = () => ({
    text: '',
    sharing: !!share,
    ...(share && { code: pretty(share.code), board: share.board, count: share.conns.size }),
    requests: [...requests].map(([id, r]) => ({ id, name: r.name })),
  });
  const announce = () => listening.forEach((fn) => fn(status()));

  async function update(name, data, from) {
    const doc = await load(name);
    const changed = apply(doc, data);
    if (!changed) return;
    if (share?.board === name) for (const conn of share.conns) if (conn !== from) send(conn, changed);
    if (from) notify(name);
    if (autoSave) return request('readwrite', (s) => s.put(doc, name));
    dirty.add(name);
    tellDirty();
  }

  const broadcast = (message, except) => {
    for (const conn of share?.conns || []) if (conn !== except) conn.send(message);
  };

  function accept(conn) {
    // Anyone who has the code still needs a yes from the host.
    conn.on('open', () => {
      requests.set(conn.peer, { name: String(conn.metadata?.name || 'Someone').slice(0, 30), conn });
      announce();
    });
    conn.on('close', () => requests.delete(conn.peer) && announce());
  }

  async function answer(id, allow) {
    const conn = requests.get(id)?.conn;
    if (!conn) return;
    requests.delete(id);
    announce();
    if (!allow) return conn.close();
      share.conns.add(conn);
      const unpack = receiver();
      conn.on('data', (data) => {
        if (!share?.conns.has(conn)) return;
        if (!data?.cursor) {
          const change = data && unpack(data);
          return change && update(share.board, change, conn);
        }
        const cursor = cleanCursor(data.cursor, conn.peer);
        if (cursor) (addPerson(cursor), broadcast({ cursor }, conn));
      });
      conn.on('close', () => {
        share?.conns.delete(conn);
        removePerson(conn.peer);
        broadcast({ left: conn.peer });
        announce();
      });
      send(conn, await load(share.board));
      announce();
  }

  return {
    list: async () => [...new Set([...(await request('readonly', (s) => s.getAllKeys())), ...dirty])].sort(),
    setAutoSave: (on) => {
      autoSave = on;
      if (on) saveNow();
    },
    saveNow,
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
      if (share?.board === from) share.board = to;
      announce();
    },
    read: async (name) => structuredClone(await load(name)),
    save: (name, data) => update(name, data),
    onChanged,
    onCursors: (board, fn) => watch(() => share?.board === board, fn),
    sendCursor: (board, pointer, button) => {
      const cursor = share?.board === board && myCursor('Host', pointer, button);
      if (cursor) broadcast({ cursor: { id: 'host', ...cursor } });
    },
    hideCursor: (board) => share?.board === board && broadcast({ left: 'host' }),
    onStatus: (fn) => (listening.add(fn), fn(status()), () => listening.delete(fn)),
    share: (board) =>
      new Promise((resolve, reject) => {
        const code = newCode();
        const peer = new Peer(PREFIX + code);
        peer.on('open', () => {
          share = { peer, board, code, conns: new Set() };
          announce();
          resolve();
        });
        peer.on('connection', accept);
        peer.on('disconnected', () => !peer.destroyed && peer.reconnect());
        peer.on('error', reject);
      }),
    answer,
    link: () => `${location.origin}${location.pathname}#join=${share.code}`,
    stop: () => {
      share?.peer.destroy();
      share = null;
      requests.clear();
      people.clear();
      showPeople();
      announce();
    },
  };
}

const joining = cleanCode(new URLSearchParams(location.hash.slice(1)).get('join') || '');
window.boards = joining ? guest(joining) : host();
window.boards.join = (code) => {
  location.hash = `join=${cleanCode(code)}`;
  sessionStorage.autoJoin = '1';
  location.reload();
};

addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  window.boards.installPrompt = event;
});

// Counts a visit to the public website (GoatCounter, no cookies). The path is fixed on purpose:
// the page address can hold a share code. Copies of this app hosted elsewhere are not counted.
if (location.hostname === 'akash-sg.github.io') {
  new Image().src = `https://akash-sg.goatcounter.com/count?p=/localboard/&t=Localboard&rnd=${Math.random().toString(36).slice(2)}`;
}

// Keep the app on this device so it opens again without downloading (and offline).
navigator.serviceWorker?.register('sw.js');
// Ask the browser not to delete the boards when space runs low.
navigator.storage?.persist?.();
