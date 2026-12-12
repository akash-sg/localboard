// Sends a change so that the drawing arrives at once and pictures follow in small pieces: the
// other side shows a placeholder meanwhile, and cursors and edits are not stuck behind the upload.
const PIECE = 16000; // characters of a data URL per message
const MAX_PIECES = 1000; // ~16 MB; Excalidraw shrinks images well below this

const busy = (conn) => conn.bufferSize > 0 || conn.dataChannel?.bufferedAmount > 64000;
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

async function sendFile(conn, id, { dataURL, ...meta }) {
  const n = Math.ceil(dataURL.length / PIECE);
  for (let i = 0; i < n; i++) {
    while (conn.open && busy(conn)) await pause();
    if (!conn.open) return;
    conn.send({ part: { id, i, n, meta, data: dataURL.slice(i * PIECE, (i + 1) * PIECE) } });
  }
}

export function send(conn, { elements, files }) {
  conn.send({ elements, files: {} });
  for (const [id, file] of Object.entries(files)) sendFile(conn, id, file);
}

// One per connection. Turns incoming messages back into changes; null until a picture is whole.
export function receiver() {
  const waiting = new Map();
  return (message) => {
    if (!message.part) return message;
    const { id, i, n, meta, data } = message.part;
    if (typeof id !== 'string' || typeof data !== 'string' || !(n > 0 && n <= MAX_PIECES && i >= 0 && i < n)) return null;
    const file = waiting.get(id) || { pieces: new Array(n), got: 0 };
    waiting.set(id, file);
    if (file.pieces[i] === undefined) file.got++;
    file.pieces[i] = data;
    if (file.got < file.pieces.length) return null;
    waiting.delete(id);
    return { elements: [], files: { [id]: { ...meta, id, dataURL: file.pieces.join('') } } };
  };
}
