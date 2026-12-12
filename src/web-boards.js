// The browser's version of `window.boards`: boards live in this browser (IndexedDB), and sharing
// connects other devices straight to this one. The host's copy is the real one.
import { Peer } from 'peerjs';
import { apply } from './merge';

const PREFIX = 'localboard-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((n) => ALPHABET[n % 32]).join('');
const cleanCode = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const pretty = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;

const listeners = new Set();
const notify = (name) => listeners.forEach((fn) => fn(name));
const onChanged = (fn) => (listeners.add(fn), () => listeners.delete(fn));

function guest(code) {
  const doc = { elements: [], files: {} };
  let status = 'Connecting…';
  let conn;
  let ready;
  const first = new Promise((resolve) => (ready = resolve));
  const listening = new Set();
  const say = (text) => ((status = text), listening.forEach((fn) => fn({ text })));

  const peer = new Peer();
  peer.on('open', () => {
    conn = peer.connect(PREFIX + code, { reliable: true });
    conn.on('open', () => say('Waiting for the host to let you in…'));
    conn.on('data', (data) => {
      const changed = apply(doc, data);
      say('Connected');
      ready();
      if (changed) notify('shared');
    });
    conn.on('close', () => say('Disconnected. The host closed the board or went offline. Reload to retry.'));
  });
  peer.on('error', (e) => say(e.type === 'peer-unavailable' ? 'The host is offline or the code is wrong. Reload to retry.' : `Connection problem: ${e.type}`));

  return {
    guest: true,
    list: async () => ['shared'],
    read: () => first.then(() => structuredClone(doc)),
    save: async (_name, data) => {
      const changed = apply(doc, data);
      if (changed && conn?.open) conn.send(changed);
    },
    onChanged,
    onStatus: (fn) => (listening.add(fn), fn({ text: status }), () => listening.delete(fn)),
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
  // One in-memory copy per board, so local and guest edits are applied one after the other.
  const docs = new Map();
  const load = (name) => {
    if (!docs.has(name)) docs.set(name, request('readonly', (s) => s.get(name)).then((d) => d || { elements: [], files: {} }));
    return docs.get(name);
  };

  let share = null; // { peer, board, code, conns }
  const listening = new Set();
  const status = () =>
    share ? { text: `Code ${pretty(share.code)} · ${share.conns.size} joined · “${share.board}”`, sharing: true } : { text: '', sharing: false };
  const announce = () => listening.forEach((fn) => fn(status()));

  async function update(name, data, from) {
    const doc = await load(name);
    const changed = apply(doc, data);
    if (!changed) return;
    if (share?.board === name) for (const conn of share.conns) if (conn !== from) conn.send(changed);
    if (from) notify(name);
    await request('readwrite', (s) => s.put(doc, name));
  }

  function accept(conn) {
    conn.on('open', async () => {
      // Anyone who has the code still needs a yes from the host.
      if (!confirm('Someone wants to join your shared board and edit it. Allow?')) return conn.close();
      share.conns.add(conn);
      conn.on('data', (data) => share?.conns.has(conn) && update(share.board, data, conn));
      conn.on('close', () => (share?.conns.delete(conn), announce()));
      conn.send(await load(share.board));
      announce();
    });
  }

  return {
    list: () => request('readonly', (s) => s.getAllKeys()),
    read: async (name) => structuredClone(await load(name)),
    save: (name, data) => update(name, data),
    onChanged,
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
    link: () => `${location.origin}${location.pathname}#join=${share.code}`,
    stop: () => {
      share?.peer.destroy();
      share = null;
      announce();
    },
  };
}

const joining = cleanCode(new URLSearchParams(location.hash.slice(1)).get('join') || '');
window.boards = joining ? guest(joining) : host();
window.boards.join = (code) => {
  location.hash = `join=${cleanCode(code)}`;
  location.reload();
};

// Keep the app on this device so it opens again without downloading (and offline).
navigator.serviceWorker?.register('sw.js');
// Ask the browser not to delete the boards when space runs low.
navigator.storage?.persist?.();
