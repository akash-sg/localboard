import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Excalidraw, MainMenu, convertToExcalidrawElements, restoreElements } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';

const { boards } = window;

// Elements an AI added have no version yet; turn them into real Excalidraw elements.
function hydrate(elements) {
  const raw = elements.filter((el) => !el.version);
  const drawn = convertToExcalidrawElements(raw, { regenerateIds: false });
  return restoreElements([...elements.filter((el) => el.version), ...drawn], null);
}

function Board({ name }) {
  const [initial, setInitial] = useState(null);
  const api = useRef(null);
  const pending = useRef(null);
  const timer = useRef(null);
  const last = useRef('');

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (pending.current) boards.save(name, pending.current);
    pending.current = null;
  }, [name]);

  useEffect(() => {
    boards.read(name).then((data) => setInitial({ elements: hydrate(data.elements), files: data.files, scrollToContent: true }));
    const stop = boards.onChanged(async (changed) => {
      if (changed !== name || !api.current) return;
      const data = await boards.read(name);
      const mine = new Map(api.current.getSceneElementsIncludingDeleted().map((el) => [el.id, el]));
      const newer = data.elements.filter((el) => !mine.has(el.id) || (el.version || 0) > mine.get(el.id).version);
      if (!newer.length) return;
      for (const el of hydrate(newer)) mine.set(el.id, el);
      api.current.addFiles(Object.values(data.files));
      api.current.updateScene({ elements: restoreElements([...mine.values()], null) });
    });
    window.addEventListener('beforeunload', flush);
    return () => {
      stop();
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [name, flush]);

  if (!initial) return null;
  return (
    <Excalidraw
      excalidrawAPI={(value) => (api.current = value)}
      initialData={initial}
      onChange={(elements, _state, files) => {
        // onChange also fires for pointer moves; save only when something on the board changed.
        const all = api.current?.getSceneElementsIncludingDeleted() ?? elements;
        const stamp = all.map((el) => `${el.id}:${el.version}`).join();
        if (stamp === last.current) return;
        last.current = stamp;
        pending.current = { elements: [...all], files };
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, 500);
      }}
    >
      <MainMenu>
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.DefaultItems.ToggleTheme />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        <MainMenu.Item onSelect={boards.folder}>Open boards folder</MainMenu.Item>
        <MainMenu.Item onSelect={() => boards.copyConnect().then(() => api.current.setToast({ message: 'Copied. Run one line in a terminal.' }))}>
          Connect Claude or Codex
        </MainMenu.Item>
      </MainMenu>
    </Excalidraw>
  );
}

function App() {
  const [names, setNames] = useState([]);
  const [name, setName] = useState(localStorage.board || 'My board');

  useEffect(() => {
    const refresh = () => boards.list().then(setNames);
    refresh();
    return boards.onChanged(refresh);
  }, []);
  useEffect(() => void (localStorage.board = name), [name]);

  const create = (event) => {
    event.preventDefault();
    const next = event.target.elements.board.value.trim();
    if (!next) return;
    setNames((all) => [...new Set([...all, next])]);
    setName(next);
    event.target.reset();
  };

  return (
    <>
      <header>
        <select aria-label="Board" value={name} onChange={(e) => setName(e.target.value)}>
          {[...new Set([name, ...names])].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <form onSubmit={create}>
          <input name="board" aria-label="New board name" placeholder="New board name" pattern="[\p{L}\p{N} _\-]{1,80}" />
          <button>Create</button>
        </form>
      </header>
      <main>
        <Board key={name} name={name} />
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
