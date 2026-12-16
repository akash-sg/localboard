import React from 'react';

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  spark: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8zM19 4v4M21 6h-4',
  save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
  help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01',
  download: 'M12 3v12M8 11l4 4 4-4M4 19h16',
  open: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  sticky: 'M5 4h14v10l-6 6H5zM13 20v-6h6',
  highlighter: 'm9 11-5 5v3h7l2-2M14 6l4 4M12 8l4-4 4 4-8 8-4-4z',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  join: 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l4 4-4 4M14 12H3',
};

export const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

// On narrow screens only the icon shows; the label stays for screen readers and as a tooltip.
export const Button = ({ icon, label, className = '', ...rest }) => (
  <button type="button" className={`bar-button ${className}`} aria-label={label} title={label} {...rest}>
    <Icon name={icon} />
    <span>{label}</span>
  </button>
);
