// The share, join and "someone wants in" popups, built on the browser's own <dialog>.
import React, { useEffect, useRef, useState } from 'react';

const { boards } = window;

function Popup({ open, onClose, title, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (open && !ref.current.open) ref.current.showModal();
    if (!open && ref.current.open) ref.current.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      {open && children}
    </dialog>
  );
}

const NameField = () => (
  <label>
    Your name
    <input name="yourName" placeholder="Shown next to your cursor" maxLength={30} defaultValue={localStorage.name} onChange={(e) => (localStorage.name = e.target.value)} />
  </label>
);

function CopyButton({ text, children, primary }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(text()).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  return (
    <button className={primary ? 'primary' : ''} onClick={copy}>
      {copied ? 'Copied ✓' : children}
    </button>
  );
}

const INSTALLER = 'https://github.com/akash-sg/localboard/releases/latest/download/Localboard-Setup.exe';

export function GetAppPopup({ open, onClose }) {
  const [help, setHelp] = useState(false);
  const installed = matchMedia('(display-mode: standalone)').matches;
  // Chrome, Edge and Android can install directly; Safari and Firefox need the person to do it.
  const install = () => {
    if (boards.installPrompt) boards.installPrompt.prompt().then(onClose);
    else setHelp(true);
  };
  return (
    <Popup open={open} onClose={onClose} title="Get Localboard">
      <h3>Windows app</h3>
      <p className="note">Boards are files on your PC, and Claude Code or Codex can draw on them. Windows may warn you, because the installer is not code-signed.</p>
      <a className="download" href={INSTALLER}>
        Download for Windows (.exe)
      </a>
      <h3>Web app</h3>
      <p className="note">Works on phones, tablets and any computer, opens offline, and can share boards.</p>
      {installed ? <p>Already installed ✓</p> : <button onClick={install}>Install as web app</button>}
      {help && <p className="note">Open your browser menu and choose “Install app” or “Add to Home screen”. On iPhone and iPad, use Safari’s Share button.</p>}
      <div className="row end">
        <button onClick={onClose}>Close</button>
      </div>
    </Popup>
  );
}

// Used for a new board and for renaming one; the suggested name can simply be kept.
export function BoardNamePopup({ open, onClose, title, action, suggestion, onSubmit }) {
  const submit = (event) => {
    event.preventDefault();
    const name = event.target.elements.board.value.trim();
    if (name) onSubmit(name);
  };
  return (
    <Popup open={open} onClose={onClose} title={title}>
      <form onSubmit={submit}>
        <label>
          Name
          <input name="board" defaultValue={suggestion} onFocus={(e) => e.target.select()} pattern="[\p{L}\p{N} _\-]{1,80}" title="Letters, numbers, spaces, - and _" autoComplete="off" autoFocus required />
        </label>
        <div className="row end">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary">{action}</button>
        </div>
      </form>
    </Popup>
  );
}

// Works with ChatGPT, Claude or any other chat: nothing is sent anywhere by the app itself.
export function AskAiPopup({ open, onClose, question, onReply }) {
  const submit = (event) => {
    event.preventDefault();
    try {
      onReply(event.target.elements.reply.value);
      onClose();
    } catch {
      alert('That reply has no drawing in it. Ask the AI to reply with only the JSON array.');
    }
  };
  return (
    <Popup open={open} onClose={onClose} title="Ask an AI">
      <p className="note">1. Copy the board, paste it into ChatGPT, Claude or any AI chat, and finish the sentence “What I want:”. The AI will see the text on this board.</p>
      <CopyButton primary text={question}>Copy board for AI</CopyButton>
      <form onSubmit={submit}>
        <label>
          2. Paste the AI’s reply here
          <textarea name="reply" rows={5} placeholder='[{"type": "rectangle", ...}]' required />
        </label>
        <div className="row end">
          <button type="button" onClick={onClose}>
            Close
          </button>
          <button className="primary">Add to board</button>
        </div>
      </form>
    </Popup>
  );
}

export function HelpPopup({ open, onClose }) {
  return (
    <Popup open={open} onClose={onClose} title="Help">
      <h3>Draw</h3>
      <p className="note">Pick a tool in the middle bar. Sticky note and Highlighter are at the top; the laser pointer is under More tools. Double-click a note to type in it. Press ? for keyboard shortcuts.</p>
      {!boards.guest && (
        <>
          <h3>Boards</h3>
          <p className="note">New board adds one, the list switches between them, and Rename board is in the menu (☰). Open file brings in a saved .excalidraw file.</p>
          <h3>Saving</h3>
          <p className="note">
            Boards save by themselves. Turn Auto save off in the menu to save only when you press Save; you are asked before closing with unsaved changes. {boards.folder ? 'Boards are files in the Localboard folder in your home folder.' : 'Boards live in this browser. Use Menu → Save to... to keep a file copy.'}
          </p>
        </>
      )}
      {boards.share && (
        <>
          <h3>Share</h3>
          <p className="note">Press Share, send the link or code, and Allow each person. Keep this tab open. To join, press Join and type the code.</p>
        </>
      )}
      <h3>AI</h3>
      <p className="note">
        Menu → Ask an AI works with any AI chat by copy and paste. {boards.copyConnect ? 'Menu → Connect Claude or Codex lets them draw directly.' : 'The Windows app also lets Claude Code and Codex draw directly.'}
      </p>
      <p className="note">
        <a href="https://github.com/akash-sg/localboard/issues" target="_blank" rel="noreferrer">
          Report a problem
        </a>
      </p>
      <div className="row end">
        <button onClick={onClose}>Close</button>
      </div>
    </Popup>
  );
}

export function SharePopup({ open, onClose, status }) {
  return (
    <Popup open={open && !!status.sharing} onClose={onClose} title={`Share “${status.board}”`}>
      <p>Send the link, or read out this code:</p>
      <p className="code">{status.code}</p>
      <div className="row">
        <CopyButton primary text={boards.link}>Copy link</CopyButton>
        <CopyButton text={() => status.code}>Copy code</CopyButton>
      </div>
      <NameField />
      <p className="note">
        {status.count ? `${status.count} joined.` : 'Nobody has joined yet.'} You approve each person. Keep this tab open while sharing.
      </p>
      <div className="row end">
        <button
          onClick={() => {
            boards.stop();
            onClose();
          }}
        >
          Stop sharing
        </button>
        <button onClick={onClose}>Done</button>
      </div>
    </Popup>
  );
}

export function JoinPopup({ open, onClose }) {
  const submit = (event) => {
    event.preventDefault();
    const code = event.target.elements.code.value;
    if (code.replace(/[^a-z0-9]/gi, '').length === 8) boards.join(code);
    else alert('A code has 8 letters and numbers.');
  };
  return (
    <Popup open={open} onClose={onClose} title="Join a board">
      <form onSubmit={submit}>
        <label>
          Code from the host
          <input name="code" className="code" placeholder="ABCD-EFGH" maxLength={12} autoComplete="off" autoCapitalize="characters" autoFocus required />
        </label>
        <NameField />
        <div className="row end">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary">Join</button>
        </div>
      </form>
    </Popup>
  );
}

// Shown to someone who opened a share link, before anything connects.
export function WelcomePopup({ status }) {
  return (
    <Popup open={!!status.waiting} onClose={boards.connect} title="Join this board">
      <p>
        Code <strong>{status.code}</strong>. The host has to let you in.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          boards.connect();
        }}
      >
        <NameField />
        <div className="row end">
          <button className="primary">Join</button>
        </div>
      </form>
    </Popup>
  );
}

export function RequestPopup({ requests = [] }) {
  return (
    <Popup open={requests.length > 0} onClose={() => requests.forEach((r) => boards.answer(r.id, false))} title="Someone wants to join">
      {requests.map((r) => (
        <div className="row" key={r.id}>
          <strong className="grow">{r.name}</strong>
          <button onClick={() => boards.answer(r.id, false)}>Decline</button>
          <button className="primary" onClick={() => boards.answer(r.id, true)}>
            Allow
          </button>
        </div>
      ))}
      <p className="note">They will be able to see and edit this board.</p>
    </Popup>
  );
}
