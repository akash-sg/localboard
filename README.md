# Localboard

A whiteboard that stays on your computer, and that Claude and Codex can draw on.

- **In the browser:** <https://akash-sg.github.io/localboard/>. Phones and tablets too.
- **Desktop app, local only.** Boards are plain `.excalidraw` files in `Localboard` in your home folder. The app refuses all web requests.
- **AI sessions.** A bundled MCP server lets a local AI client list, read, draw on and erase from boards. An open board updates live.
- **Windows** today. macOS is planned.

The canvas is [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT).

## In the browser

Open the site and draw. It is saved in that browser, works offline after the first visit, and can be installed from the browser menu ("Install app" or "Add to Home screen").

- **Sticky note** and **Highlighter** are in the top bar. While sharing, you see each other's cursors with names.
- **Share** gives a link and a code. Others open the link, or press **Join** and type the code. A popup shows the code, and you approve each person by name.
- Edits travel directly between devices (WebRTC). Your browser holds the board, so **keep the tab open**: when you leave, sharing stops.
- **Menu > Save to...** writes an `.excalidraw` file; **Open file** brings one back as a new board. Do this for anything important, because clearing browser data deletes saved boards.
- The public [PeerJS](https://peerjs.com) service introduces the devices to each other (and relays encrypted traffic on networks that block direct connections). The site itself is served by GitHub Pages.
- AI sessions connect to the desktop app, not the website.

## Install the desktop app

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
