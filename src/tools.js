// One click on a tool is one use; clicking it again (or double-clicking) keeps it on until another is picked.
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

// Excalidraw keeps the pencil and eraser on by themselves; make them one use too.
export const oneStroke = (api) =>
  api.onPointerUp((tool) => {
    if (!tool.locked && (tool.type === 'freedraw' || tool.type === 'eraser')) setTimeout(() => api.setActiveTool({ type: 'selection' }));
  });
