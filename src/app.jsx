import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CaptureUpdateAction, Excalidraw, MainMenu, convertToExcalidrawElements, restoreElements } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import './style.css';
import { Button } from './icons.jsx';
import { beats } from './merge';
import { parseReply, question } from './ai';
import { AskAiPopup, BoardNamePopup, GetAppPopup, HelpPopup, JoinPopup, RequestPopup, SharePopup, WelcomePopup } from './popups.jsx';

const { boards } = window;

// Elements an AI added have no version yet; turn them into real Excalidraw elements.
function hydrate(elements) {
  const raw = elements.filter((el) => !el.version);
  const drawn = convertToExcalidrawElements(raw, { regenerateIds: false });
  return restoreElements([...elements.filter((el) => el.version), ...drawn], null);
}

// A yellow square with text in it; double-click to type.
function addSticky(api) {
  const { width, height, scrollX, scrollY, zoom, selectedElementIds } = api.getAppState();
  const all = api.getSceneElementsIncludingDeleted();
  const shift = (all.length % 10) * 12; // so that two new notes are not exactly on top of each other
  const [note, ...rest] = convertToExcalidrawElements([
    {
      type: 'rectangle',
      x: width / 2 / zoom.value - scrollX - 90 + shift,
      y: height / 2 / zoom.value - scrollY - 90 + shift,
      width: 180,
      height: 180,
      backgroundColor: '#ffec99',
      strokeColor: 'transparent',
      fillStyle: 'solid',
      roughness: 0,
      label: { text: 'Note', strokeColor: '#1e1e1e' },
    },
  ]);
  api.updateScene({
    elements: [...all, note, ...rest],
    appState: { selectedElementIds: { ...selectedElementIds, [note.id]: true } },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  api.setActiveTool({ type: 'selection' });
}

const PEN = ['currentItemStrokeColor', 'currentItemStrokeWidth', 'currentItemOpacity'];

function Board({ name, autoSave, onToggleAutoSave, onOpen }) {
  const [asking, setAsking] = useState(false);
  const addFromAi = (reply) => {
    const added = convertToExcalidrawElements(parseReply(reply));
    api.current.updateScene({ elements: [...api.current.getSceneElementsIncludingDeleted(), ...added], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    api.current.scrollToContent(added, { fitToContent: true });
  };
  // The pen as it was before highlighting; set while the highlighter is on.
  const [before, setBefore] = useState(null);
  const highlight = () => {
    const state = api.current.getAppState();
    setBefore(Object.fromEntries(PEN.map((key) => [key, state[key]])));
    api.current.updateScene({ appState: { currentItemStrokeColor: '#ffd43b', currentItemStrokeWidth: 4, currentItemOpacity: 40 } });
    api.current.setActiveTool({ type: 'freedraw' });
  };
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

  // Brings in what others changed. Also run once the canvas is ready, because a picture or an edit
  // that arrived while it was still loading had nowhere to go.
  const ready = useRef(false);
  const pull = useCallback(async () => {
    const data = await boards.read(name);
    const mine = new Map(api.current.getSceneElementsIncludingDeleted().map((el) => [el.id, el]));
    const newer = data.elements.filter((el) => beats(el, mine.get(el.id)));
    api.current.addFiles(Object.values(data.files));
    if (!newer.length) return;
    for (const el of hydrate(newer)) mine.set(el.id, el);
    api.current.updateScene({ elements: restoreElements([...mine.values()], null) });
  }, [name]);

  useEffect(() => {
    boards.read(name).then((data) => setInitial({ elements: hydrate(data.elements), files: data.files, scrollToContent: true }));
    const stop = boards.onChanged((changed) => changed === name && ready.current && pull());
    const stopCursors = boards.onCursors?.(name, (people) => {
      const collaborators = new Map(
        [...people].map(([id, p]) => [id, { id, username: p.name, button: p.button, pointer: { x: p.x, y: p.y, tool: p.tool } }]),
      );
      api.current?.updateScene({ collaborators });
    });
    window.addEventListener('beforeunload', flush);
    return () => {
      stop();
      stopCursors?.();
      boards.hideCursor?.(name);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [name, flush, pull]);

  if (!initial) return null;
  const tools = document.getElementById('tools');
  return (
    <>
    {createPortal(
      <>
        <Button icon="sticky" label="Sticky note" onClick={() => addSticky(api.current)} />
        <Button
          icon="highlighter"
          label="Highlighter"
          aria-pressed={!!before}
          onClick={() => (before ? api.current.setActiveTool({ type: 'selection' }) : highlight())}
        />
      </>,
      tools,
    )}
    <Excalidraw
      onPointerUpdate={({ pointer, button }) => boards.sendCursor?.(name, pointer, button)}
      excalidrawAPI={(value) => (api.current = value)}
      initialData={initial}
      UIOptions={{ canvasActions: { loadScene: false } }}
      onChange={(elements, state, files) => {
        document.documentElement.dataset.theme = state.theme; // the top bar follows the canvas
        if (!ready.current) {
          ready.current = true; // onChange only fires once the board has loaded
          pull();
        }
        // Picking any other tool puts the pen back the way it was.
        if (before && state.activeTool.type !== 'freedraw') {
          setBefore(null);
          api.current.updateScene({ appState: before });
        }
        // onChange also fires for pointer moves; save only when something on the board changed.
        const all = api.current?.getSceneElementsIncludingDeleted() ?? elements;
        const stamp = [...all.map((el) => `${el.id}:${el.version}`), ...Object.keys(files)].join();
        if (stamp === last.current) return;
        last.current = stamp;
        pending.current = { elements: [...all], files };
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, autoSave ? 500 : 0);
      }}
    >
      <MainMenu>
        <MainMenu.DefaultItems.Export />
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.DefaultItems.ToggleTheme />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        {!boards.guest && <MainMenu.Item onSelect={() => onOpen('rename')}>Rename board</MainMenu.Item>}
        {!boards.guest && <MainMenu.Item onSelect={onToggleAutoSave}>Auto save: {autoSave ? 'on' : 'off'}</MainMenu.Item>}
        <MainMenu.Item onSelect={() => setAsking(true)}>Ask an AI</MainMenu.Item>
        <MainMenu.Item onSelect={() => onOpen('help')}>Help</MainMenu.Item>
        {boards.folder && <MainMenu.Item onSelect={boards.folder}>Open boards folder</MainMenu.Item>}
        {boards.copyConnect && (
          <MainMenu.Item onSelect={() => boards.copyConnect().then(() => api.current.setToast({ message: 'Copied. Run one line in a terminal.' }))}>
            Connect Claude or Codex
          </MainMenu.Item>
        )}
      </MainMenu>
    </Excalidraw>
    <AskAiPopup open={asking} onClose={() => setAsking(false)} question={() => question(api.current.getSceneElements())} onReply={addFromAi} />
    </>
  );
}

function App() {
  const [names, setNames] = useState([]);
  const [name, setName] = useState(boards.guest ? 'shared' : localStorage.board || 'My board');
  const [status, setStatus] = useState({ text: '' });
  useEffect(() => boards.onStatus?.(setStatus), []);

  useEffect(() => {
    const refresh = () => boards.list().then(setNames);
    refresh();
    return boards.onChanged(refresh);
  }, []);
  useEffect(() => void (boards.guest || (localStorage.board = name)), [name]);

  const openFile = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.elements)) throw new Error('not a board');
      const base = file.name.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N} _-]/gu, ' ').trim().slice(0, 70) || 'Opened board';
      const taken = await boards.list();
      let next = base;
      for (let n = 2; taken.includes(next); n++) next = `${base} ${n}`;
      await boards.save(next, { elements: data.elements, files: data.files || {} });
      setNames((all) => [...all, next]);
      setName(next);
    } catch {
      alert('That file is not a board (.excalidraw).');
    }
  };

  const [popup, setPopup] = useState(null); // 'new' | 'rename' | 'share' | 'join' | 'get' | 'help'
  const [autoSave, setAutoSave] = useState(localStorage.autoSave !== 'off');
  const [dirty, setDirty] = useState(false);
  useEffect(() => boards.onDirty?.(setDirty), []);
  useEffect(() => {
    if (boards.guest) return;
    localStorage.autoSave = autoSave ? 'on' : 'off';
    boards.setAutoSave(autoSave);
  }, [autoSave]);
  const fileInput = useRef(null);
  const closePopup = useCallback(() => setPopup(null), []);
  const share = async () => {
    try {
      if (!status.sharing) await boards.share(name);
      setPopup('share');
    } catch (e) {
      alert(`Could not start sharing: ${e.type || e.message}`);
    }
  };

  const create = (next) => {
    setNames((all) => [...new Set([...all, next])]);
    setName(next);
    closePopup();
  };

  const rename = async (next) => {
    if (next === name) return closePopup();
    window.dispatchEvent(new Event('beforeunload')); // hand over the last strokes first
    try {
      await boards.rename(name, next);
      setNames((all) => [...all.filter((n) => n !== name && n !== next), next]);
      setName(next);
      closePopup();
    } catch {
      alert('A board with that name exists already.');
    }
  };
  let number = 2;
  while (names.includes(`Board ${number}`)) number++;

  return (
    <>
      <header>
        <div className="brand">
          <img src="icon.svg" alt="" />
          <span>Localboard</span>
        </div>
        {!boards.guest && (
          <>
            <div className="group">
              <select aria-label="Board" value={name} onChange={(e) => setName(e.target.value)}>
                {[...new Set([name, ...names])].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
              <Button icon="plus" label="New board" className="soft" onClick={() => setPopup('new')} />
              <Button icon="open" label="Open file" onClick={() => fileInput.current.click()} />
              <input ref={fileInput} type="file" accept=".excalidraw,application/json" onChange={openFile} hidden />
            </div>
          </>
        )}
        <span role="status">{status.text}</span>
        <span className="spacer" />
        {!boards.guest && !autoSave && (
          <Button icon="save" label={dirty ? 'Save' : 'Saved'} className="soft" disabled={!dirty} onClick={() => boards.saveNow()} />
        )}
        <span id="tools" />
        <Button icon="help" label="Help" className="wide-only" onClick={() => setPopup('help')} />
        {(boards.share || boards.guest) && <Button icon="download" label="Get app" onClick={() => setPopup('get')} />}
        {boards.share && (
          <>
            <span className="divider" />
            <div className="group">
              <Button icon="join" label="Join" onClick={() => setPopup('join')} />
              <Button icon="share" label={status.sharing ? `Sharing · ${status.count}` : 'Share'} className="primary" onClick={share} />
            </div>
          </>
        )}
      </header>
      <main>
        <Board key={name} name={name} autoSave={autoSave} onToggleAutoSave={() => setAutoSave((on) => !on)} onOpen={setPopup} />
      </main>
      {(boards.share || boards.guest) && <GetAppPopup open={popup === 'get'} onClose={closePopup} />}
      <BoardNamePopup open={popup === 'new'} onClose={closePopup} title="New board" action="Create" suggestion={`Board ${number}`} onSubmit={create} />
      <BoardNamePopup open={popup === 'rename'} onClose={closePopup} title="Rename board" action="Rename" suggestion={name} onSubmit={rename} />
      <HelpPopup open={popup === 'help'} onClose={closePopup} />
      {boards.share && (
        <>
          <SharePopup open={popup === 'share'} onClose={closePopup} status={status} />
          <JoinPopup open={popup === 'join'} onClose={closePopup} />
          <RequestPopup requests={status.requests} />
        </>
      )}
      {boards.guest && <WelcomePopup status={status} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
