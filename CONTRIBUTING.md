# Helping to improve Localboard

Bug reports, ideas and pull requests are all welcome.

## Report or suggest

Open an [issue](https://github.com/akash-sg/localboard/issues). Say what you did, what you expected and what happened, plus your browser or Windows version. Please do not attach boards that hold private information.

## Change the code

Needs Node 22 or later.

```sh
npm install
npm start      # desktop app
npm run web    # website on http://localhost:5173
npm test       # builds, then runs the tests
```

1. Fork the project and make a branch.
2. Keep the change small and focused. Prefer what the browser or Excalidraw already does over a new dependency.
3. Add a test to `test/` when you change merging, file handling or reading of outside data.
4. Run `npm test`, then open a pull request that says what changed and how you checked it.

## Where things are

| File | What it does |
|---|---|
| `src/app.jsx`, `src/popups.jsx`, `src/style.css` | The interface |
| `src/web-boards.js`, `src/transfer.js`, `src/sw.js` | Browser storage, sharing and offline use |
| `src/main.js`, `src/preload.js`, `src/boards.js` | Windows app and board files |
| `src/merge.js` | How two people's changes are combined |
| `src/mcp.js`, `src/ai.js` | Use from AI tools |

## Rules that must hold

- Boards never go to a server of ours. Sharing is device to device.
- What another device, a file or an AI sends is untrusted: check it before using it.
- The host decides who joins and who may edit, and the host's side enforces it.
