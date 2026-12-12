// MCP server over stdio: lets Claude Code, Claude Desktop, Codex and other local clients use boards.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const boards = require('./boards');

const server = new McpServer({ name: 'localboard', version: '0.1.0' });
const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const live = (name) => boards.read(name).elements.filter((el) => !el.isDeleted);

server.registerTool('list_boards', { description: 'List the local whiteboards.' }, () => text(boards.list()));

server.registerTool(
  'read_board',
  { description: 'Read what is on a whiteboard.', inputSchema: { board: z.string() } },
  ({ board }) =>
    text(
      live(board).map((el) => ({
        id: el.id,
        type: el.type,
        x: Math.round(el.x),
        y: Math.round(el.y),
        width: Math.round(el.width || 0),
        height: Math.round(el.height || 0),
        text: el.text || el.label?.text,
        inside: el.containerId || undefined,
      })),
    ),
);

const element = z.object({
  type: z.enum(['rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'line']),
  x: z.number(),
  y: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  text: z.string().optional().describe('The words of a text element, or a label inside a shape or on an arrow'),
  points: z.array(z.tuple([z.number(), z.number()])).optional().describe('arrow/line only, relative to x,y'),
  strokeColor: z.string().optional(),
  backgroundColor: z.string().optional(),
});

server.registerTool(
  'add_elements',
  {
    description: 'Draw on a whiteboard (created if it does not exist). Canvas units are pixels, y grows downward.',
    inputSchema: { board: z.string(), elements: z.array(element).min(1).max(200) },
  },
  ({ board, elements }) => {
    const added = elements.map(({ text: words, ...el }) => {
      const out = { ...el, id: randomUUID() };
      if (el.type === 'text') out.text = words || '';
      else if (words) out.label = { text: words };
      if ((el.type === 'arrow' || el.type === 'line') && !el.points) out.points = [[0, 0], [el.width ?? 100, el.height ?? 0]];
      return out;
    });
    boards.save(board, { elements: added });
    return text({ added: added.map((el) => el.id) });
  },
);

server.registerTool(
  'delete_elements',
  { description: 'Erase elements from a whiteboard by id.', inputSchema: { board: z.string(), ids: z.array(z.string()).min(1) } },
  ({ board, ids }) => {
    const gone = live(board).filter((el) => ids.includes(el.id) || ids.includes(el.containerId));
    boards.save(board, { elements: gone.map((el) => ({ ...el, isDeleted: true, version: (el.version || 0) + 1 })) });
    return text({ deleted: gone.length });
  },
);

server.connect(new StdioServerTransport());
