// Board merging, shared by the desktop app, the MCP server and the web version.

// Higher version wins; on a tie the lower versionNonce (Excalidraw's own rule), so that two people
// editing the same element end up seeing the same thing. AI-added elements have no version yet.
function beats(el, cur) {
  if (!cur) return true;
  const diff = (el.version || 0) - (cur.version || 0);
  return diff > 0 || (diff === 0 && el.versionNonce < cur.versionNonce);
}

// Folds `data` into `doc` and returns only what actually changed, or null. Returning null for
// nothing new is what stops two connected boards from echoing each other forever.
function apply(doc, data) {
  const byId = new Map(doc.elements.map((el) => [el.id, el]));
  const elements = (data.elements || []).filter((el) => typeof el?.id === 'string' && beats(el, byId.get(el.id)));
  const files = Object.fromEntries(Object.entries(data.files || {}).filter(([id]) => !doc.files[id]));
  if (!elements.length && !Object.keys(files).length) return null;
  for (const el of elements) byId.set(el.id, el);
  doc.elements = [...byId.values()];
  Object.assign(doc.files, files);
  return { elements, files };
}

function merge(a, b) {
  const doc = { elements: a, files: {} };
  apply(doc, { elements: b });
  return doc.elements;
}

module.exports = { beats, apply, merge };
