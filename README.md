# Localboard

A whiteboard that stays on your computer, and that Claude and Codex can draw on.

- **Local only.** Boards are plain `.excalidraw` files in `Localboard` in your home folder. The app refuses all web requests. No account, no server.
- **AI sessions.** A bundled MCP server lets a local AI client list, read, draw on and erase from boards. An open board updates live.
- **Windows** today. macOS is planned.

The canvas is [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT).

## Install

Build the installer (Node 22+):

```sh
npm install
npm run dist
```

Run `release/Localboard Setup <version>.exe`. It is not code-signed, so Windows SmartScreen may warn you.

## Connect an AI

In the app, open the menu and choose **Connect Claude or Codex**. Paste the line for your client into a terminal:

- `claude mcp add ...` for Claude Code
- `codex mcp add ...` for OpenAI Codex

Then ask, for example, "draw our login flow on the board called Design".

Only clients that run on your computer can connect; ChatGPT and Claude in a web browser cannot. Your files stay local, but **whatever the AI reads from a board is sent to that AI's provider**.

## Develop

```sh
npm start   # build and run
npm test    # board merge rules and the MCP server
```

## License

[MIT](LICENSE)
