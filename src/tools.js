// One click on a tool is one use; clicking it again (or double-clicking) keeps it on until another is picked.
// A tool picked by its keyboard shortcut is kept on straight away.
export const LOCKABLE = ['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'eraser'];

export function lockOnSecondClick(api) {
  let last = {};
  const click = (e) => {
    const type = e.target.dataset?.testid?.replace('toolbar-', '');
    if (!LOCKABLE.includes(type)) return;
    const { activeTool } = api.current.getAppState(); // still the tool from before this click
    const double = last.type === type && e.timeStamp - last.time < 500;
    last = { type, time: e.timeStamp };
    const locked = double || (activeTool.type === type && !activeTool.locked);
    setTimeout(() => api.current.setActiveTool({ type, locked }));
  };
  document.addEventListener('click', click, true);
  return () => document.removeEventListener('click', click, true);
}

const KEYS = { r: 'rectangle', 2: 'rectangle', d: 'diamond', 3: 'diamond', o: 'ellipse', 4: 'ellipse', a: 'arrow', 5: 'arrow', l: 'line', 6: 'line', p: 'freedraw', x: 'freedraw', 7: 'freedraw', t: 'text', 8: 'text', e: 'eraser', 0: 'eraser' };

export function lockOnShortcut(api) {
  const press = (e) => {
    const type = KEYS[e.key.toLowerCase()];
    if (!type || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.target.closest?.('input, textarea, select, dialog, [contenteditable]:not([contenteditable="false"])')) return;
    // after Excalidraw has switched; if the key did not reach it, the tool differs and nothing happens
    setTimeout(() => api.current.getAppState().activeTool.type === type && api.current.setActiveTool({ type, locked: true }));
  };
  document.addEventListener('keydown', press, true);
  return () => document.removeEventListener('keydown', press, true);
}

// Makes a place for our own tools inside Excalidraw's toolbar, before its "More tools" button. The
// toolbar is redrawn now and then, so the place is put back whenever that happens.
export function toolbarSlot(set) {
  const slot = document.createElement('div');
  slot.className = 'lb-tools';
  const place = () => {
    const bar = document.querySelector('.excalidraw .App-toolbar-container .App-toolbar > .Stack_horizontal');
    if (bar && slot.parentElement !== bar) bar.insertBefore(slot, [...bar.querySelectorAll(':scope > .App-toolbar__divider')].pop() ?? null);
    set(bar ? slot : null);
  };
  const observer = new MutationObserver(place);
  observer.observe(document.querySelector('main'), { childList: true, subtree: true });
  place();
  return () => {
    observer.disconnect();
    slot.remove();
  };
}

// Excalidraw keeps the pencil and eraser on by themselves; make them one use too.
export const oneStroke = (api) =>
  api.onPointerUp((tool) => {
    if (!tool.locked && (tool.type === 'freedraw' || tool.type === 'eraser')) setTimeout(() => api.setActiveTool({ type: 'selection' }));
  });
