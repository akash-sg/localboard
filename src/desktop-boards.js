// The Windows app's `window.boards`: boards are files (window.disk, from the preload script), with
// the same sharing as the website. The app stays off the internet until Share or Join is used.
import { guest, join, joining, notify, onChanged, sharing } from './share';

const disk = window.disk;
const online = disk.online;
disk.onChanged(notify);

function host() {
  const docs = new Map(); // the shared board only
  const load = (name) => {
    if (!docs.has(name)) docs.set(name, disk.read(name));
    return docs.get(name);
  };
  const share = sharing({
    load,
    // Our own edits are saved already; a guest's still have to reach the disk.
    persist: (name, _doc, changed, from) => from && disk.save(name, changed),
    base: 'https://akash-sg.github.io/localboard/',
  });
  // An AI draws straight into the file: pass that on to the guests.
  disk.onChanged(async (name) => share.board() === name && share.update(name, await disk.read(name)));
  const stop = () => {
    share.api.stop();
    // once the goodbyes have left
    setTimeout(() => share.board() || online(false), 500);
  };
  return {
    ...disk,
    ...share.api,
    onChanged,
    share: async (board) => {
      docs.clear();
      await online(true);
      try {
        await share.api.share(board);
      } catch (e) {
        await online(false);
        throw e;
      }
    },
    stop,
    save: async (name, data) => {
      await disk.save(name, data);
      if (share.board() === name) await share.update(name, data);
    },
    rename: async (from, to) => {
      await disk.rename(from, to);
      docs.delete(from);
      docs.delete(to);
      share.renamed(from, to);
    },
    remove: async (name) => {
      if (share.board() === name) stop();
      await disk.remove(name);
    },
  };
}

// Back to this computer's own boards, offline again.
async function leave() {
  await online(false);
  history.replaceState(null, '', location.pathname);
  location.reload();
}

if (joining()) window.boards = { ...guest(joining()), leave };
else {
  window.boards = host();
  online(false);
}
window.boards.desktop = true;
window.boards.join = async (code) => {
  await online(true);
  join(code);
};
