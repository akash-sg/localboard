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
let lastButton;
const myCursor = (fallback, pointer, button) => {
  // Presses and releases always go out, or a laser trail on the other side never starts or ends.
  if (button === lastButton && Date.now() - lastSent < 50) return null;
  lastButton = button;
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

// Why the host closed the connection. After one of these there is no point trying again.
const BYE = {
  declined: 'The host declined your request.',
  removed: 'The host removed you from the board.',
  stopped: 'The host stopped sharing.',
};
const finite = (v) => v && [v.x, v.y, v.w, v.h].every(Number.isFinite) && v.w > 0 && v.h > 0;

function guest(code) {
  const doc = { elements: [], files: {} };
  let status = { text: '', waiting: true, code: pretty(code) };
  const listening = new Set();
  const update = (changes) => ((status = { ...status, ...changes }), listening.forEach((fn) => fn(status)));
  const say = (text) => update({ text, waiting: false });
  let ready;
  const first = new Promise((resolve) => (ready = resolve));
  const viewers = new Set();
  let view = null;

  // Lets the host recognise this tab after a dropped connection, without asking them again.
  const token = (sessionStorage.token ||= crypto.randomUUID());
  let peer;
  let conn;
  let joined = false; // the host has let us in on the current connection
  let wasJoined = false;
  let over = false;
  let tries = 0;
  let retryTimer;
  let openTimer;

  const give = (text) => {
    over = true;
    clearTimeout(retryTimer);
    clearTimeout(openTimer);
    say(text);
    peer?.destroy();
  };
  // A connection that worked once is retried for a while: phones sleep and networks change.
  const lost = (reason) => {
    if (over || retryTimer) return;
    joined = false;
    people.clear();
    showPeople();
    if (!wasJoined || ++tries > 20) return give(`${reason} Reload to retry.`);
    say('Reconnecting…');
    clearTimeout(openTimer);
    const old = peer;
    peer = conn = null;
    old?.destroy();
    retryTimer = setTimeout(() => ((retryTimer = null), start()), 3000);
  };

  function dial(current) {
    conn = current.connect(PREFIX + code, { reliable: true, metadata: { name: localStorage.name || '', token } });
    const mine = conn;
    const unpack = receiver();
    mine.on('open', () => {
      clearTimeout(openTimer);
      say('Waiting for the host to let you in…');
    });
    mine.on('data', (message) => {
      if (mine !== conn) return;
      if (message.cursor) return addPerson(message.cursor);
      if (message.left) return removePerson(message.left);
      if (message.bye) return give(BYE[message.bye] || 'Disconnected.');
      if (message.access) return update({ viewOnly: message.access !== 'edit' });
      if ('view' in message) {
        view = finite(message.view) ? message.view : null;
        viewers.forEach((fn) => fn(view));
        return update({ presenting: !!view });
      }
      const data = unpack(message);
      if (!data) return;
      // Send back what was drawn while the connection was down.
      const resend = !joined && wasJoined && !status.viewOnly && { elements: [...doc.elements], files: { ...doc.files } };
      joined = wasJoined = true;
      tries = 0;
      const changed = apply(doc, data);
      if (resend) send(mine, resend);
      say('Connected');
      ready();
      if (changed) notify('shared');
    });
    mine.on('close', () => mine === conn && lost('The host went offline.'));
  }

  function start() {
    const current = new Peer();
    peer = current;
    openTimer = setTimeout(() => lost('Could not reach the host. Some office networks block direct connections.'), 20000);
    current.on('open', () => current === peer && dial(current));
    current.on('error', (e) => current === peer && lost(e.type === 'peer-unavailable' ? 'The host is offline or the code is wrong.' : `Connection problem: ${e.type}.`));
  }
  const connect = () => {
    if (peer || over) return;
    say('Connecting…');
    start();
  };
  // Coming from the Join popup, the name has been asked already.
  if (sessionStorage.autoJoin) (delete sessionStorage.autoJoin, setTimeout(connect));

  return {
    guest: true,
    connect,
    list: async () => ['shared'],
    read: () => first.then(() => structuredClone(doc)),
    save: async (_name, data) => {
      if (status.viewOnly) return;
      const changed = apply(doc, data);
      if (changed && joined && conn?.open) send(conn, changed);
    },
    onChanged,
    onView: (fn) => (viewers.add(fn), fn(view), () => viewers.delete(fn)),
    onCursors: (_name, fn) => watch(() => true, fn),
    sendCursor: (_name, pointer, button) => {
      const cursor = joined && conn?.open && myCursor('Guest', pointer, button);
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

  const views = new Map(); // what this screen shows of each board, for presenting
  // { peer, board, code, conns: conn -> {name, canEdit, token}, allowed: token -> canEdit, blocked, presenting }
  let share = null;
  const listening = new Set();
  const requests = new Map(); // id -> { name, conn }
  const status = () => ({
    text: '',
    sharing: !!share,
    ...(share && {
      code: pretty(share.code),
      board: share.board,
      count: share.conns.size,
      presenting: share.presenting,
      people: [...share.conns].map(([conn, p]) => ({ id: conn.peer, name: p.name, canEdit: p.canEdit })),
    }),
    requests: [...requests].map(([id, r]) => ({ id, name: r.name })),
  });
  const announce = () => listening.forEach((fn) => fn(status()));

  async function update(name, data, from) {
    const doc = await load(name);
    const changed = apply(doc, data);
    if (!changed) return;
    if (share?.board === name) for (const conn of share.conns.keys()) if (conn !== from) send(conn, changed);
    if (from) notify(name);
    if (autoSave) return request('readwrite', (s) => s.put(doc, name));
    dirty.add(name);
    tellDirty();
  }

  const broadcast = (message, except) => {
    for (const conn of share?.conns.keys() || []) if (conn !== except) conn.send(message);
  };
  // Say why, give the message a moment to leave, then close.
  const dismiss = (conn, bye) => {
    if (conn.open) conn.send({ bye });
    setTimeout(() => conn.close(), 300);
  };

  function accept(conn) {
    conn.on('open', () => {
      if (!share) return conn.close();
      const token = String(conn.metadata?.token || conn.peer).slice(0, 64);
      const name = String(conn.metadata?.name || 'Someone').slice(0, 30);
      if (share.blocked.has(token)) return dismiss(conn, 'removed');
      // Someone already let in, reconnecting.
      if (share.allowed.has(token)) return admit(conn, { name, token, canEdit: share.allowed.get(token) });
      // Anyone else who has the code still needs a yes from the host.
      requests.set(conn.peer, { name, token, conn });
      announce();
    });
    conn.on('close', () => requests.delete(conn.peer) && announce());
  }

  async function admit(conn, person) {
    for (const [old, p] of share.conns) if (p.token === person.token) (share.conns.delete(old), removePerson(old.peer), old.close());
    share.allowed.set(person.token, person.canEdit);
    share.conns.set(conn, person);
    const unpack = receiver();
    conn.on('data', (data) => {
      const who = share?.conns.get(conn);
      if (!who) return;
      if (data?.cursor) {
        const cursor = cleanCursor(data.cursor, conn.peer);
        if (cursor) (addPerson(cursor), broadcast({ cursor }, conn));
        return;
      }
      const change = data && unpack(data);
      // View only is enforced here: hiding the tools on their side would not be enough.
      if (change && who.canEdit) update(share.board, change, conn);
    });
    conn.on('close', () => {
      removePerson(conn.peer);
      if (!share?.conns.delete(conn)) return;
      broadcast({ left: conn.peer });
      announce();
    });
    conn.send({ access: person.canEdit ? 'edit' : 'view' });
    if (share.presenting && views.has(share.board)) conn.send({ view: views.get(share.board) });
    send(conn, await load(share.board));
    announce();
  }

  // allow: false, 'view' or 'edit'
  function answer(id, allow) {
    const asked = requests.get(id);
    if (!asked) return;
    requests.delete(id);
    announce();
    if (!allow) return dismiss(asked.conn, 'declined');
    admit(asked.conn, { name: asked.name, token: asked.token, canEdit: allow === 'edit' });
  }

  const find = (id) => [...(share?.conns || [])].find(([conn]) => conn.peer === id);

  function setAccess(id, canEdit) {
    const [conn, person] = find(id) || [];
    if (!conn) return;
    person.canEdit = canEdit;
    share.allowed.set(person.token, canEdit);
    conn.send({ access: canEdit ? 'edit' : 'view' });
    announce();
  }

  function remove(id) {
    const [conn, person] = find(id) || [];
    if (!conn) return;
    share.blocked.add(person.token);
    share.allowed.delete(person.token);
    share.conns.delete(conn);
    removePerson(id);
    broadcast({ left: id });
    dismiss(conn, 'removed');
    announce();
  }

  function stop() {
    if (!share) return;
    const { peer, conns } = share;
    share = null;
    for (const conn of [...conns.keys(), ...[...requests.values()].map((r) => r.conn)]) if (conn.open) conn.send({ bye: 'stopped' });
    setTimeout(() => peer.destroy(), 300);
    requests.clear();
    people.clear();
    showPeople();
    announce();
  }

  return {
    list: async () => [...new Set([...(await request('readonly', (s) => s.getAllKeys())), ...dirty])].sort(),
    setAutoSave: (on) => {
      autoSave = on;
      if (on) saveNow();
    },
    saveNow,
    remove: async (name) => {
      await load(name); // lets a save that is already on its way finish first
      if (share?.board === name) stop();
      docs.delete(name);
      if (dirty.delete(name)) tellDirty();
      await request('readwrite', (s) => s.delete(name));
    },
    present: (on) => {
      if (!share) return;
      share.presenting = on;
      broadcast({ view: on ? views.get(share.board) || null : null });
      announce();
    },
    sendView: (board, view) => {
      views.set(board, view);
      if (share?.board === board && share.presenting) broadcast({ view });
    },
    setAccess,
    removePerson: remove,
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
          share = { peer, board, code, conns: new Map(), allowed: new Map(), blocked: new Set(), presenting: false };
          announce();
          resolve();
        });
        peer.on('connection', accept);
        peer.on('disconnected', () => !peer.destroyed && peer.reconnect());
        peer.on('error', reject);
      }),
    answer,
    link: () => `${location.origin}${location.pathname}#join=${share.code}`,
    stop,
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
