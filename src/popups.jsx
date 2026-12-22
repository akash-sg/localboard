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

// The Windows app sets up AI apps on this computer to draw on its boards.
export function ConnectAiPopup({ open, onClose }) {
  return (
    <Popup open={open} onClose={onClose} title="Connect an AI">
      <AiList onClose={onClose} />
    </Popup>
  );
}

function AiList({ onClose }) {
  const [clients, setClients] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => void boards.ai.status().then(setClients), []);

  const connect = async ({ id, label }) => {
    setBusy(id);
    setMessage('');
    try {
      setClients(await boards.ai.connect(id));
      setMessage(`Done. Close ${label} completely, open it again, then ask: “Draw a login flow on my Localboard board called Design”.`);
    } catch (e) {
      setMessage(`Could not connect ${label}: ${e.message}`);
    }
    setBusy('');
  };

  return (
    <>
      <p className="note">Let an AI on this computer draw on your boards. What it reads from a board is sent to that AI’s provider.</p>
      {clients?.map((client) => (
        <div className="row" key={client.id}>
          <span className="grow">
            <strong>{client.label}</strong>
            <br />
            <span className="note">{client.connected ? 'Connected' : client.installed ? 'Not connected' : 'Not found on this computer'}</span>
          </span>
          <button className={client.connected ? undefined : 'primary'} disabled={!client.installed || !!busy} onClick={() => connect(client)}>
            {busy === client.id ? 'Connecting…' : client.connected ? 'Reconnect' : 'Connect'}
          </button>
        </div>
      ))}
      {message && <p role="alert">{message}</p>}
      <p className="note">ChatGPT and Claude in a web browser cannot connect. Use Menu → Ask an AI for those.</p>
      <div className="row end">
        <button onClick={() => boards.ai.copy().then(() => setMessage('Copied. Paste it into your AI app’s MCP settings.'))}>Other app: copy settings</button>
        <button onClick={onClose}>Done</button>
      </div>
    </>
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

export function ConfirmPopup({ open, onClose, title, text, action, onConfirm }) {
  return (
    <Popup open={open} onClose={onClose} title={title}>
      <p>{text}</p>
      <div className="row end">
        <button autoFocus onClick={onClose}>
          Cancel
        </button>
        <button className="danger" onClick={onConfirm}>
          {action}
        </button>
      </div>
    </Popup>
  );
}

// Feedback is forwarded to the maintainer's email by Web3Forms. The key only allows sending to that
// address, so it can be public. While it is empty, people are pointed to GitHub instead.
const FEEDBACK_KEY = '';
const ISSUES = 'https://github.com/akash-sg/localboard/issues';

function FeedbackForm() {
  const [state, setState] = useState(''); // '' | 'sending' | 'sent' | 'failed'
  const submit = async (event) => {
    event.preventDefault();
    const { message, email, botcheck } = event.target.elements;
    setState('sending');
    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ access_key: FEEDBACK_KEY, subject: 'Localboard feedback', message: message.value, email: email.value || undefined, botcheck: botcheck.checked }),
      });
      setState((await res.json()).success ? 'sent' : 'failed');
    } catch {
      setState('failed');
    }
  };
  if (state === 'sent') return <p>Thank you, your feedback was sent.</p>;
  return (
    <form onSubmit={submit}>
      <label>
        What should be better?
        <textarea name="message" rows={5} maxLength={4000} required />
      </label>
      <label>
        Your email, only if you want a reply
        <input name="email" type="email" />
      </label>
      <input name="botcheck" type="checkbox" tabIndex={-1} hidden />
      {state === 'failed' && <p className="note">It could not be sent. Please try again, or use GitHub.</p>}
      <p className="note">This is sent through the Web3Forms service. Your boards are not included.</p>
      <div className="row end">
        <button className="primary" disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
      </div>
    </form>
  );
}

export function FeedbackPopup({ open, onClose }) {
  return (
    <Popup open={open} onClose={onClose} title="Send feedback">
      {FEEDBACK_KEY &&
        (boards.folder ? (
          <p>
            <a href="https://akash-sg.github.io/localboard/#feedback" target="_blank" rel="noreferrer">
              Open the feedback form in your browser
            </a>
          </p>
        ) : (
          <FeedbackForm />
        ))}
      <p>
        <a href={ISSUES} target="_blank" rel="noreferrer">
          Report a bug or suggest a feature on GitHub
        </a>
      </p>
      <div className="row end">
        <button onClick={onClose}>Close</button>
      </div>
    </Popup>
  );
}

export function HelpPopup({ open, onClose, onFeedback }) {
  return (
    <Popup open={open} onClose={onClose} title="Help">
      <h3>Draw</h3>
      <p className="note">Pick a tool in the bottom bar: one click uses it once, a second click or its keyboard shortcut keeps it on. The pencil (P) draws freehand. Colours, fill opacity and thickness are in the panel on the left. Sticky note and Highlighter are in the same bar; the laser pointer is under More tools. Double-click a note to type in it. Press ? for keyboard shortcuts.</p>
      {!boards.guest && (
        <>
          <h3>Boards</h3>
          <p className="note">New board adds one and the list switches between them. Rename, delete and Back up all boards are in the menu (☰). Open file brings in a saved board or a backup.</p>
          <h3>Saving</h3>
          <p className="note">
            Boards save by themselves. Turn Auto save off in the menu to save only when you press Save; you are asked before closing with unsaved changes. {boards.folder ? 'Boards are files in the Localboard folder in your home folder.' : 'Boards live in this browser. Use Menu → Save to... to keep a file copy.'}
          </p>
        </>
      )}
      {boards.share && (
        <>
          <h3>Share</h3>
          <p className="note">Press Share, send the link or code, and let each person in, to edit or only to view. In the Share window you can change that, remove someone, or make everyone follow your view. Keep Localboard open while sharing. To join, press Join and type the code.</p>
        </>
      )}
      <h3>AI</h3>
      <p className="note">
        Menu → Ask an AI works with any AI chat by copy and paste. {boards.ai ? 'The Connect AI button lets Claude and Codex draw directly.' : 'The Windows app also lets Claude Code and Codex draw directly.'}
      </p>
      <p>
        <button onClick={onFeedback}>Send feedback</button>
      </p>
      <p className="note">
        Built on Excalidraw.{' '}
        <a href={boards.desktop ? 'https://akash-sg.github.io/localboard/notices.txt' : 'notices.txt'} target="_blank" rel="noreferrer">
          Open-source licenses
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
      {status.people?.map((p) => (
        <div className="row" key={p.id}>
          <strong className="grow">{p.name}</strong>
          <select aria-label={`Access for ${p.name}`} value={p.canEdit ? 'edit' : 'view'} onChange={(e) => boards.setAccess(p.id, e.target.value === 'edit')}>
            <option value="edit">Can edit</option>
            <option value="view">View only</option>
          </select>
          <button onClick={() => boards.removePerson(p.id)}>Remove</button>
        </div>
      ))}
      <label className="check">
        <input type="checkbox" checked={!!status.presenting} onChange={(e) => boards.present(e.target.checked)} />
        Everyone follows my view (presenting)
      </label>
      <p className="note">
        {status.count ? `${status.count} joined.` : 'Nobody has joined yet.'} You approve each person. Keep Localboard open while sharing.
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
          <button onClick={() => boards.answer(r.id, 'view')}>View only</button>
          <button className="primary" onClick={() => boards.answer(r.id, 'edit')}>
            Allow editing
          </button>
        </div>
      ))}
      <p className="note">They will see this board. You can change what they may do in the Share window.</p>
    </Popup>
  );
}
