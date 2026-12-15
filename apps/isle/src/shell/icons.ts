// Own outline icon set (1.5px stroke, 24 grid). Drawn for Isle; no third-party glyphs.
const p = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const icons = {
  home: p('<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>'),
  timer: p('<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 2M9.5 3h5"/>'),
  widgets: p('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  gear: p('<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>'),
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h2v14H7zM20 5v14L10 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5h2v14h-2zM4 5l10 7L4 19z"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15L19 12z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  reset: p('<path d="M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4"/>'),
  clipboard: p('<rect x="6" y="5" width="12" height="15" rx="2.5"/><path d="M9.5 5V4h5v1M9 11h6M9 15h4"/>'),
  shelf: p('<path d="M4 8l2-3h12l2 3v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z"/><path d="M4 8h16M12 11v5M9.5 13.5L12 16l2.5-2.5"/>'),
  expand: p('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>'),
  collapse: p('<path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7"/>'),
  power: p('<path d="M12 3v8M7.2 6.5a7 7 0 1 0 9.6 0"/>'),
  plus: p('<path d="M12 5v14M5 12h14"/>'),
  minus: p('<path d="M5 12h14"/>'),
  x: p('<path d="M7 7l10 10M17 7L7 17"/>'),
  star: p('<path d="M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2 8 13.7 4 9.8 9.5 9z"/>'),
  search: p('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>'),
  check: p('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  agents: p('<rect x="5" y="8" width="14" height="10" rx="3"/><path d="M12 8V5M9.5 13h.01M14.5 13h.01"/>'),
};
export type IconName = keyof typeof icons;
