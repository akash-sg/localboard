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

export function NewBoardPopup({ open, onClose, onCreate }) {
  const submit = (event) => {
    event.preventDefault();
    const name = event.target.elements.board.value.trim();
    if (name) onCreate(name);
  };
  return (
    <Popup open={open} onClose={onClose} title="New board">
      <form onSubmit={submit}>
        <label>
          Name
          <input name="board" placeholder="For example, Sprint planning" pattern="[\p{L}\p{N} _\-]{1,80}" title="Letters, numbers, spaces, - and _" autoComplete="off" autoFocus required />
        </label>
        <div className="row end">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary">Create</button>
        </div>
      </form>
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
