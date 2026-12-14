// Our colour and thickness controls, placed inside Excalidraw's side panel instead of its own.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export const NOTE_COLORS = { Yellow: '#ffec99', Orange: '#ffd8a8', Pink: '#ffc9c9', Purple: '#d0bfff', Blue: '#a5d8ff', Teal: '#96f2d7', Green: '#b2f2bb', Grey: '#dee2e6' };
const STROKE_COLORS = ['#1e1e1e', '#868e96', '#e03131', '#e8590c', '#f08c00', '#2f9e44', '#099268', '#1971c2', '#4263eb', '#9c36b5', '#c2255c'];
const FILL_COLORS = ['transparent', '#e9ecef', '#ffc9c9', '#ffd8a8', '#ffec99', '#b2f2bb', '#96f2d7', '#a5d8ff', '#bac8ff', '#eebefa', '#fcc2d7'];

// The fill's see-through level lives in the colour itself (#rrggbbaa), so the outline stays solid.
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const solid = (color) => (HEX.test(color) ? color.slice(0, 7) : color);
const opacityOf = (color) => (HEX.test(color) && color.length === 9 ? Math.round(parseInt(color.slice(7), 16) / 2.55) : 100);
const withOpacity = (color, percent) =>
  HEX.test(color) && percent < 100 ? solid(color) + Math.round(percent * 2.55).toString(16).padStart(2, '0') : solid(color);

function Colors({ label, colors, value, onPick, custom }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="swatches">
        {colors.map((color) => (
          <button key={color} type="button" className="swatch" style={{ '--color': color }} aria-label={`${label} ${color}`} aria-pressed={value === color} onClick={() => onPick(color)} />
        ))}
        {custom && <input type="color" className="swatch custom" title="Any colour" aria-label={`${label}, any colour`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onPick(e.target.value)} />}
      </div>
    </fieldset>
  );
}

// `value` holds what is current; which controls show follows what Excalidraw's panel would offer.
export function StylePanel({ value, onStroke, onFill, onWidth, onNote }) {
  const [panel, setPanel] = useState({});
  useEffect(() => {
    const look = () => {
      const column = document.querySelector('.excalidraw .panelColumn');
      const next = {
        column,
        stroke: !!column?.querySelector('[aria-label="Stroke"]'),
        fill: !!column?.querySelector('[aria-label="Background"]'),
        width: !!column?.querySelector('[data-testid^="strokeWidth"]'),
      };
      setPanel((old) => (Object.keys(next).every((key) => old[key] === next[key]) ? old : next));
    };
    const observer = new MutationObserver(look);
    observer.observe(document.querySelector('main'), { childList: true, subtree: true });
    look();
    return () => observer.disconnect();
  }, []);
  if (!panel.column) return null;
  return createPortal(
    <div className="lb-style">
      {value.note ? (
        <Colors label="Note colour" colors={Object.values(NOTE_COLORS)} value={value.note} onPick={onNote} />
      ) : (
        <>
          {panel.stroke && <Colors label="Stroke" colors={STROKE_COLORS} value={value.stroke} onPick={onStroke} custom />}
          {panel.fill && <Colors label="Fill colour" colors={FILL_COLORS} value={solid(value.fill)} onPick={(color) => onFill(withOpacity(color, opacityOf(value.fill)))} custom />}
          {panel.fill && HEX.test(value.fill) && (
            <fieldset>
              <legend>Fill opacity</legend>
              <label className="thickness">
                <input type="range" min="10" max="100" step="5" aria-label="Fill opacity" value={opacityOf(value.fill)} onChange={(e) => onFill(withOpacity(value.fill, Number(e.target.value)))} />
                <span>{opacityOf(value.fill)}%</span>
              </label>
            </fieldset>
          )}
          {panel.width && (
            <fieldset>
              <legend>Thickness</legend>
              <label className="thickness">
                <input type="range" min="0.5" max="12" step="0.5" value={value.width} onChange={(e) => onWidth(Number(e.target.value))} />
                <span>{value.width}</span>
              </label>
            </fieldset>
          )}
        </>
      )}
    </div>,
    panel.column,
  );
}
