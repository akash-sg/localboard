import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CaptureUpdateAction, Excalidraw, MainMenu, convertToExcalidrawElements, restoreElements } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import './style.css';
import { Button } from './icons.jsx';
import { beats } from './merge';
import { NOTE_COLORS, StylePanel } from './style-panel.jsx';
import { LOCKABLE, lockOnSecondClick, lockOnShortcut, oneStroke, toolbarSlot } from './tools';
import { parseReply, question } from './ai';
import { AskAiPopup, BoardNamePopup, ConfirmPopup, ConnectAiPopup, FeedbackPopup, GetAppPopup, HelpPopup, JoinPopup, RequestPopup, SharePopup, WelcomePopup } from './popups.jsx';

const { boards } = window;

// Elements an AI added have no version yet; turn them into real Excalidraw elements.
function hydrate(elements) {
  const raw = elements.filter((el) => !el.version);
  const drawn = convertToExcalidrawElements(raw, { regenerateIds: false });
  return restoreElements([...elements.filter((el) => el.version), ...drawn], null, { refreshDimensions: true });
}

const SHAPES = ['rectangle', 'ellipse', 'diamond', 'line', 'arrow', 'freedraw'];

// A changed copy that Excalidraw and the other devices recognise as newer.
const bump = (el, changes) => ({ ...el, ...changes, version: el.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() });

// A coloured square with text in it; double-click to type.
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
      backgroundColor: localStorage.sticky || NOTE_COLORS.Yellow,
      customData: { sticky: true },
      strokeColor: 'transparent',
      fillStyle: 'solid',
      roughness: 0,
      label: { text: 'Note', strokeColor: '#1e1e1e', fontFamily: 6 },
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

function Board({ name, autoSave, viewOnly, follow, onToggleAutoSave, onOpen, onBackup }) {
  const [asking, setAsking] = useState(false);
  // What the side panel shows as current: colours, thickness, note colour.
  const [style, setStyle] = useState({});
  const restyle = (matches, changes, appState) => {
    const all = api.current.getSceneElementsIncludingDeleted();
    const selected = api.current.getAppState().selectedElementIds;
    api.current.updateScene({
      elements: all.map((el) => (selected[el.id] && matches(el) ? bump(el, changes) : el)),
      appState,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
  const isNote = (el) => !!el.customData?.sticky;
  const setThickness = (width) => restyle((el) => SHAPES.includes(el.type) && !isNote(el), { strokeWidth: width }, { currentItemStrokeWidth: width });
  const setStroke = (color) => restyle((el) => !isNote(el), { strokeColor: color }, { currentItemStrokeColor: color });
  const setFill = (color) => restyle((el) => el.type !== 'text' && !isNote(el), { backgroundColor: color }, { currentItemBackgroundColor: color });
  const setNoteColor = (color) => {
    localStorage.sticky = color;
    restyle(isNote, { backgroundColor: color });
  };
  const updateStyle = (elements, state) => {
    const selected = elements.filter((el) => state.selectedElementIds[el.id] && !el.isDeleted);
    const plain = selected.filter((el) => !isNote(el));
    const next = {
      stroke: plain[0]?.strokeColor ?? state.currentItemStrokeColor,
      fill: plain[0]?.backgroundColor ?? state.currentItemBackgroundColor,
      width: plain.find((el) => SHAPES.includes(el.type))?.strokeWidth ?? state.currentItemStrokeWidth,
      note: selected.find(isNote)?.backgroundColor ?? null,
    };
    setStyle((old) => (Object.keys(next).every((key) => old[key] === next[key]) ? old : next));
  };

  // A lock belongs to the tool it was put on: picking another one (by key, say) starts unlocked.
  const tool = useRef('selection');
  const [locked, setLocked] = useState(false);
  const updateLock = ({ activeTool }) => {
    tool.current = activeTool.type;
    const on = activeTool.locked && LOCKABLE.includes(activeTool.type);
    document.documentElement.toggleAttribute('data-locked', on);
    setLocked(on);
  };
  useEffect(() => lockOnSecondClick(api), []);
  useEffect(() => lockOnShortcut(api), []);

  // While following, show what the presenter shows, whatever the size of this screen.
  const view = useRef(null);
  const following = useRef(follow);
  following.current = follow;
  const showView = () => {
    const v = view.current;
    if (!v || !following.current || !api.current) return;
    const { width, height } = api.current.getAppState();
    const zoom = Math.min(3, Math.max(0.1, Math.min(width / v.w, height / v.h)));
    api.current.updateScene({ appState: { zoom: { value: zoom }, scrollX: width / 2 / zoom - v.x, scrollY: height / 2 / zoom - v.y } });
  };
  useEffect(() => boards.onView?.((next) => ((view.current = next), showView())), []);
  useEffect(showView, [follow]);
  const lastView = useRef('');
  const sendView = ({ width, height, scrollX, scrollY, zoom }) => {
    if (!boards.sendView) return;
    const w = width / zoom.value;
    const h = height / zoom.value;
    const next = { x: w / 2 - scrollX, y: h / 2 - scrollY, w, h };
    const key = Object.values(next).map(Math.round).join();
    if (key === lastView.current) return;
    lastView.current = key;
    boards.sendView(name, next);
  };

  const addFromAi = (reply) => {
    const added = convertToExcalidrawElements(parseReply(reply));
    api.current.updateScene({ elements: [...api.current.getSceneElementsIncludingDeleted(), ...added], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    api.current.scrollToContent(added, { fitToContent: true });
  };
  // The pen as it was before highlighting; set while the highlighter is on.
  const [before, setBefore] = useState(null);
  const [slot, setSlot] = useState(null);
  useEffect(() => toolbarSlot(setSlot), []);
  useEffect(() => void document.documentElement.toggleAttribute('data-highlighting', !!before), [before]);
  const highlight = () => {
    api.current.setActiveTool({ type: 'freedraw', locked: false });
    const state = api.current.getAppState();
    setBefore(Object.fromEntries(PEN.map((key) => [key, state[key]])));
    api.current.updateScene({ appState: { currentItemStrokeColor: '#ffd43b', currentItemStrokeWidth: 4, currentItemOpacity: 40 } });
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
    // text an AI reworded needs measuring again
    api.current.updateScene({ elements: restoreElements([...mine.values()], null, { refreshDimensions: true, repairBindings: true }) });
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
  return (
    <>
    {!viewOnly && slot && createPortal(
      <>
        <Button icon="sticky" label="Sticky note" className="tool" onClick={() => addSticky(api.current)} />
        <Button
          icon="highlighter"
          label="Highlighter"
          className="tool"
          aria-pressed={!!before}
          data-locked={(!!before && locked) || undefined}
          onClick={() => {
            if (!before) return highlight();
            api.current.setActiveTool(locked ? { type: 'selection', locked: false } : { type: 'freedraw', locked: true });
          }}
        />
      </>,
      slot,
    )}
    <Excalidraw
      onPointerUpdate={({ pointer, button }) => boards.sendCursor?.(name, pointer, button)}
      excalidrawAPI={(value) => {
        api.current = value;
        oneStroke(value);
      }}
      // clean lines and a plain font to start with; both can be changed in the side panel
      initialData={{ ...initial, appState: { currentItemRoughness: 0, currentItemFontFamily: 6 } }}
      viewModeEnabled={viewOnly}
      UIOptions={{ canvasActions: { loadScene: false } }}
      onChange={(elements, state, files) => {
        document.documentElement.dataset.theme = state.theme; // the top bar follows the canvas
        if (!ready.current) {
          ready.current = true; // onChange only fires once the board has loaded
          pull().then(showView);
        }
        // Picking any other tool puts the pen back the way it was.
        if (before && state.activeTool.type !== 'freedraw') {
          setBefore(null);
          api.current.updateScene({ appState: before });
        }
        updateStyle(elements, state);
        // Excalidraw carries a lock over to the next tool; we do not.
        const switched = tool.current !== state.activeTool.type;
        if (switched && state.activeTool.locked) api.current.setActiveTool({ type: state.activeTool.type, locked: false });
        updateLock(state);
        sendView(state);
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
        {!viewOnly && <MainMenu.DefaultItems.ClearCanvas />}
        <MainMenu.DefaultItems.ToggleTheme />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        {!boards.guest && <MainMenu.Item onSelect={() => onOpen('rename')}>Rename board</MainMenu.Item>}
        {!boards.guest && <MainMenu.Item onSelect={onToggleAutoSave}>Auto save: {autoSave ? 'on' : 'off'}</MainMenu.Item>}
        {!boards.guest && <MainMenu.Item onSelect={() => onOpen('delete')}>Delete board</MainMenu.Item>}
        {!boards.guest && <MainMenu.Item onSelect={onBackup}>Back up all boards</MainMenu.Item>}
        {!viewOnly && <MainMenu.Item onSelect={() => setAsking(true)}>Ask an AI</MainMenu.Item>}
        <MainMenu.Item onSelect={() => onOpen('help')}>Help</MainMenu.Item>
        <MainMenu.Item onSelect={() => onOpen('feedback')}>Send feedback</MainMenu.Item>
        {boards.folder && <MainMenu.Item onSelect={boards.folder}>Open boards folder</MainMenu.Item>}
        {boards.ai && <MainMenu.Item onSelect={() => onOpen('ai')}>Connect an AI</MainMenu.Item>}
      </MainMenu>
    </Excalidraw>
    {!viewOnly && <StylePanel value={style} onStroke={setStroke} onFill={setFill} onWidth={setThickness} onNote={setNoteColor} />}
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

  // Adds a board from a file under a free name, never over an existing one.
  const importBoard = async (title, data, taken) => {
    const base = String(title).replace(/[^\p{L}\p{N} _-]/gu, ' ').trim().slice(0, 70) || 'Opened board';
    let next = base;
    for (let n = 2; taken.some((t) => t.toLowerCase() === next.toLowerCase()); n++) next = `${base} ${n}`;
    await boards.save(next, { elements: data.elements, files: data.files || {} });
    taken.push(next);
    return next;
  };

  const openFile = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const taken = await boards.list();
      const entries = data.type === 'localboard-backup' ? Object.entries(data.boards) : [[file.name.replace(/\.[^.]*$/, ''), data]];
      const added = [];
      for (const [title, board] of entries) {
        if (Array.isArray(board?.elements)) added.push(await importBoard(title, board, taken));
      }
      if (!added.length) throw new Error('not a board');
      setNames((all) => [...all, ...added]);
      setName(added[0]);
    } catch {
      alert('That file is not a board (.excalidraw) or a Localboard backup.');
    }
  };

  const backup = async () => {
    window.dispatchEvent(new Event('beforeunload')); // hand over the last strokes first
    const all = {};
    for (const n of await boards.list()) all[n] = await boards.read(n);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ type: 'localboard-backup', version: 1, boards: all })], { type: 'application/json' }));
    link.download = `localboard-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };

  const [popup, setPopup] = useState(location.hash === '#feedback' ? 'feedback' : null);
  const [epoch, setEpoch] = useState(0); // remounts the canvas after a delete
  const [follow, setFollow] = useState(true);
  const [updateReady, setUpdateReady] = useState(!!boards.updateReady);
  useEffect(() => {
    const show = () => setUpdateReady(true);
    addEventListener('boards-update', show);
    return () => removeEventListener('boards-update', show);
  }, []); // 'new' | 'rename' | 'delete' | 'share' | 'join' | 'get' | 'help' | 'feedback'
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
  const remove = async () => {
    closePopup();
    window.dispatchEvent(new Event('beforeunload'));
    try {
      await boards.remove(name);
      const rest = (await boards.list()).filter((n) => n !== name);
      setNames(rest);
      setName(rest[0] || 'My board');
      setEpoch((n) => n + 1);
    } catch {
      alert('The board could not be deleted.');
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
              <input ref={fileInput} type="file" accept=".excalidraw,.json,application/json" onChange={openFile} hidden />
            </div>
          </>
        )}
        <span role="status">{status.text}</span>
        {status.presenting && boards.guest && (
          <button type="button" className="bar-button soft keep-text" aria-pressed={follow} onClick={() => setFollow((on) => !on)}>
            {follow ? 'Following host' : 'Follow host'}
          </button>
        )}
        <span className="spacer" />
        {boards.leave && (
          <button type="button" className="bar-button soft keep-text" onClick={boards.leave}>
            Leave board
          </button>
        )}
        {!boards.guest && !autoSave && (
          <Button icon="save" label={dirty ? 'Save' : 'Saved'} className="soft" disabled={!dirty} onClick={() => boards.saveNow()} />
        )}
        {boards.ai && <Button icon="spark" label="Connect AI" className="soft" onClick={() => setPopup('ai')} />}
        <Button icon="help" label="Help" className="wide-only" onClick={() => setPopup('help')} />
        {!boards.desktop && (boards.share || boards.guest) && <Button icon="download" label="Get app" onClick={() => setPopup('get')} />}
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
        <Board
          key={`${name}:${epoch}`}
          name={name}
          autoSave={autoSave}
          viewOnly={!!status.viewOnly}
          follow={follow}
          onToggleAutoSave={() => setAutoSave((on) => !on)}
          onOpen={setPopup}
          onBackup={backup}
        />
        {updateReady && (
          <div className="update" role="alert">
            A new version is ready.
            <button type="button" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        )}
      </main>
      {!boards.desktop && (boards.share || boards.guest) && <GetAppPopup open={popup === 'get'} onClose={closePopup} />}
      <BoardNamePopup open={popup === 'new'} onClose={closePopup} title="New board" action="Create" suggestion={`Board ${number}`} onSubmit={create} />
      <BoardNamePopup open={popup === 'rename'} onClose={closePopup} title="Rename board" action="Rename" suggestion={name} onSubmit={rename} />
      {boards.ai && <ConnectAiPopup open={popup === 'ai'} onClose={closePopup} />}
      <HelpPopup open={popup === 'help'} onClose={closePopup} onFeedback={() => setPopup('feedback')} />
      <FeedbackPopup open={popup === 'feedback'} onClose={closePopup} />
      <ConfirmPopup
        open={popup === 'delete'}
        onClose={closePopup}
        title={`Delete “${name}”?`}
        text={boards.folder ? 'The board file goes to the Recycle Bin.' : 'This cannot be undone. Use Back up all boards first if you may need it.'}
        action="Delete"
        onConfirm={remove}
      />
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
