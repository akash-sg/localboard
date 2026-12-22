# Localboard: a free, open-source online whiteboard

Draw, plan and brainstorm together. No account, no sign-up, and your boards stay on your device. A simple alternative to Microsoft Whiteboard that works on Windows, Mac, Linux, Android, iPhone and iPad through the browser.

**[Open Localboard in your browser](https://akash-sg.github.io/localboard/)** · **[Download for Windows](https://github.com/akash-sg/localboard/releases/latest/download/Localboard-Setup.exe)**

![Localboard whiteboard with sticky notes, shapes and a live cursor](docs/board.png)

## Features

- Pen, shapes, arrows, text, images, eraser, laser pointer (under **More tools**)
- Sticky notes and highlighter
- Real-time collaboration with named cursors: share by link or code, and you approve each person
- Works offline and installs as a web app
- Dark mode
- Rename and delete boards, back them all up; auto save on or off, with a prompt before closing unsaved work
- Fill colour with its own opacity, more colours and a thickness slider in the side panel; click a tool once to use it once, twice (or use its shortcut) to keep it on
- Share to edit or view only, remove people, or make everyone follow your view
- Use any AI chat by copy and paste, and a built-in Help guide
- Save and open `.excalidraw` files; export PNG or SVG
- Windows app that Claude Code and OpenAI Codex can draw on

## How to use

### Draw

Open [the site](https://akash-sg.github.io/localboard/) and start. Pick a tool in the toolbar, including **Sticky note** and **Highlighter**. **New board** makes another board; the list beside it switches between them, and **Menu → Rename board** renames one. **Help** explains the rest.

### Ask an AI

**Menu → Ask an AI** works with ChatGPT, Claude or any AI chat, in the browser too: copy the board, paste it into the chat with your request, then paste the reply back. The AI sees the text on that board.

### Share a board

1. Press **Share**.
2. Send the link, or read out the code.
3. When someone asks to join, choose **Allow editing** or **View only**. In the Share window you can change that, remove someone, or turn on **Everyone follows my view**.

![Share popup with a join code](docs/share.png)

To join with a code, press **Join** and type it. The Windows app shares and joins the same way, and its links open in any browser. **Keep your tab or the app open**: your device holds the board, so sharing stops when you leave.

### On a phone or tablet

Open the same link. The top bar shows icons only.

<img src="docs/phone.png" alt="Localboard on a phone" width="300">

### Keep it safe

Boards save by themselves. Turn **Auto save** off in the menu to save only when you press **Save**. Boards are saved in your browser. For anything important, use **Menu > Save to...** to write a file, because clearing browser data deletes saved boards. **Open file** brings it back.

## Install

Press **Get app** on the website and choose:

![Get app popup with Windows download and web app install](docs/get-app.png)

- **Web app:** any device. It gets an icon and opens offline. If no install window appears, use your browser menu ("Install app" or "Add to Home screen").
- **Windows app:** [download the installer](https://github.com/akash-sg/localboard/releases/latest/download/Localboard-Setup.exe). It is not code-signed, so Windows SmartScreen may warn you: choose **More info > Run anyway** if you trust this project.

The Windows app keeps each board as a file in the `Localboard` folder in your home folder. It stays off the internet until you press **Share** or **Join**, and goes offline again when you stop sharing or leave. It checks GitHub for new versions and asks before downloading.

## Connect an AI (Windows app)

Press **Connect AI** and then **Connect** beside Claude Code, Claude Desktop or Codex. Close that app, open it again, and ask, for example, "draw our login flow on my Localboard board called Design". The AI can add shapes, sticky notes and arrows that join them, and move, reword or erase what is there. An open board updates live. **Other app: copy settings** gives the MCP settings for any other client.

Only clients running on your computer can connect; ChatGPT and Claude in a web browser cannot. **Whatever the AI reads from a board is sent to that AI's provider.**

## Privacy

- No accounts or ads, and no server that stores your boards.
- The public website counts visits with [GoatCounter](https://www.goatcounter.com) (no cookies). It is sent a fixed page name, never your boards, names or share codes. The Windows app is not counted.
- While you share or have joined a board, the Windows app uses the same connection services as the website, below.
- Shared edits travel directly between devices (WebRTC). The public [PeerJS](https://peerjs.com) service introduces them, and relays encrypted traffic on networks that block direct connections.
- The website is served by GitHub Pages.
- **Send feedback**, when offered, goes through [Web3Forms](https://web3forms.com) and contains only what you type.

## Contributing

Ideas, bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Develop

Needs Node 22 or later.

```sh
npm install
npm start      # desktop app
npm run web    # website, built into out-web/
npm test       # board merge rules and the MCP server
npm run dist   # Windows installer, in release/
```

To release: raise `version` in `package.json`, commit, and push a matching tag such as `v0.3.0`. GitHub Actions publishes the installer, and installed apps are offered the update.

Built on [Excalidraw](https://github.com/excalidraw/excalidraw). [MIT license](LICENSE). Licenses of the bundled software: [notices](https://akash-sg.github.io/localboard/notices.txt).
