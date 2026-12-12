// Using a board with any AI chat by copy and paste: what to send it, and reading its reply.
const PROMPT = `You are helping with a whiteboard. Reply with ONLY a JSON array of the new elements to add, no other text.
Each element: {"type": "rectangle" | "ellipse" | "diamond" | "text" | "arrow" | "line", "x": number, "y": number, "width": number, "height": number, "text": string, "points": [[0, 0], [dx, dy]] (arrow and line only), "backgroundColor": "#rrggbb"}
Units are pixels and y grows downward.`;

const question = (elements) =>
  `${PROMPT}\n\nOn the board now:\n${JSON.stringify(
    elements
      .filter((el) => !el.isDeleted)
      .map((el) => ({ type: el.type, x: Math.round(el.x), y: Math.round(el.y), width: Math.round(el.width), height: Math.round(el.height), text: el.text })),
  )}\n\nWhat I want: `;

const TYPES = ['rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'line'];
const color = (c) => typeof c === 'string' && /^(#[0-9a-f]{3,8}|transparent)$/i.test(c);
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

// The reply is pasted text from somewhere else: keep only known fields with sane values.
function parseReply(reply) {
  const list = JSON.parse(reply.slice(reply.indexOf('['), reply.lastIndexOf(']') + 1));
  const elements = list
    .slice(0, 300)
    .filter((el) => TYPES.includes(el?.type) && Number.isFinite(el.x) && Number.isFinite(el.y))
    .map((el) => {
      const out = { type: el.type, x: el.x, y: el.y };
      for (const key of ['width', 'height']) if (Number.isFinite(el[key])) out[key] = el[key];
      for (const key of ['strokeColor', 'backgroundColor']) if (color(el[key])) out[key] = el[key];
      const text = typeof el.text === 'string' ? el.text.slice(0, 2000) : '';
      if (el.type === 'text') out.text = text || ' ';
      else if (text) out.label = { text };
      if (el.type === 'arrow' || el.type === 'line') {
        const ok = Array.isArray(el.points) && el.points.length > 1 && el.points.length <= 100 && el.points.every(point);
        out.points = ok ? el.points : [[0, 0], [out.width ?? 100, out.height ?? 0]];
      }
      return out;
    });
  if (!elements.length) throw new Error('nothing to add');
  return elements;
}

module.exports = { question, parseReply };
