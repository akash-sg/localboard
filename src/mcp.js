// MCP server over stdio: lets Claude Code, Claude Desktop, Codex and other local clients use boards.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');
const boards = require('./boards');
const draw = require('./draw');

const server = new McpServer(
  { name: 'localboard', version: require('../package.json').version },
  {
    instructions:
      "Localboard is a whiteboard on this computer. Read a board before adding to it, so that new things do not cover what is there. For diagrams, give each shape a short id and join them with arrows using from and to. Leave at least 80 pixels between shapes. The person sees changes at once on the board they have open, so tell them the board's name.",
  },
);
const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const board = z.string().describe('Board name: letters, numbers, spaces, - and _');
const color = z.string().optional().describe('CSS hex colour, such as #a5d8ff');

server.registerTool('list_boards', { description: 'List the whiteboards on this computer.' }, () => text(boards.list()));

server.registerTool(
  'read_board',
  { description: 'Read what is on a whiteboard: shapes, sticky notes, text, arrows and what they connect.', inputSchema: { board } },
  ({ board }) => text(draw.describe(boards.read(board).elements)),
);

const element = z.object({
  id: z.string().max(40).optional().describe('A short name of your choice, so arrows in this call can point to it'),
  type: z.enum(['rectangle', 'ellipse', 'diamond', 'sticky', 'text', 'arrow', 'line']),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional().describe('Chosen from the text when left out'),
  height: z.number().optional(),
  text: z.string().max(4000).optional().describe('The words of a text or sticky note, or a label inside a shape or on an arrow'),
  from: z.string().optional().describe('arrow/line only: id of the element it starts at (x, y and points are then not needed)'),
  to: z.string().optional().describe('arrow/line only: id of the element it ends at'),
  points: z.array(z.tuple([z.number(), z.number()])).optional().describe('arrow/line only, relative to x,y'),
  strokeColor: color,
  backgroundColor: color,
});

server.registerTool(
  'add_elements',
  {
    description: 'Draw on a whiteboard (created if it does not exist). Canvas units are pixels, y grows downward. Returns the new ids.',
    inputSchema: { board, elements: z.array(element).min(1).max(200) },
  },
  ({ board, elements }) => {
    const { added, ids } = draw.build(elements, boards.read(board).elements);
    boards.save(board, { elements: added });
    return text({ added: added.map((el) => el.id), ids });
  },
);

server.registerTool(
  'update_elements',
  {
    description: 'Move, recolour or reword things already on a whiteboard, by the ids from read_board.',
    inputSchema: {
      board,
      changes: z
        .array(z.object({ id: z.string(), x: z.number().optional(), y: z.number().optional(), text: z.string().max(4000).optional(), strokeColor: color, backgroundColor: color }))
        .min(1)
        .max(200),
    },
  },
  ({ board, changes }) => {
    let updated = 0;
    boards.edit(board, (elements) => {
      const out = draw.change(elements, changes);
      updated = out.updated;
      return out.elements;
    });
    return text({ updated });
  },
);

server.registerTool(
  'delete_elements',
  { description: 'Erase elements from a whiteboard by id.', inputSchema: { board, ids: z.array(z.string()).min(1) } },
  ({ board, ids }) => {
    const gone = boards.read(board).elements.filter((el) => !el.isDeleted && (ids.includes(el.id) || ids.includes(el.containerId)));
    boards.save(board, { elements: gone.map((el) => ({ ...el, isDeleted: true, version: (el.version || 0) + 1 })) });
    return text({ deleted: gone.length });
  },
);

server.connect(new StdioServerTransport());
