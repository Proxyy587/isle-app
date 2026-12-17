import type { ReactNode } from "react";
const P = ({ children, ...p }: { children: ReactNode } & React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...p}>{children}</svg>
);
export const icons = {
  clip: <P><rect x="5.2" y="4.8" width="13.6" height="16" rx="2.6" /><rect x="8.8" y="2.8" width="6.4" height="4" rx="1.4" /><path d="M8.6 12h6.8M8.6 15.6h4.4" /></P>,
  timer: <P><circle cx="12" cy="13.2" r="7.2" /><path d="M12 9.2v4.3l2.8 1.7M9.6 3h4.8" /></P>,
  agent: <P><rect x="4.4" y="8" width="15.2" height="11" rx="3.4" /><path d="M12 8V4.8" /><circle cx="12" cy="4" r=".9" /><path d="M9.2 13.4v1.2M14.8 13.4v1.2" /></P>,
  drop: <P><path d="M12 15.5V4M7.6 8.2 12 3.8l4.4 4.4" /><path d="M4.2 14.5v3.3a2.2 2.2 0 0 0 2.2 2.2h11.2a2.2 2.2 0 0 0 2.2-2.2v-3.3" /></P>,
  mac: <P><rect x="4" y="5" width="16" height="11" rx="2" /><path d="M2.5 19h19" /></P>,
  win: <P><rect x="4" y="4" width="7" height="7" rx="1" /><rect x="13" y="4" width="7" height="7" rx="1" /><rect x="4" y="13" width="7" height="7" rx="1" /><rect x="13" y="13" width="7" height="7" rx="1" /></P>,
  lin: <P><path d="m5 7 5 5-5 5M12 18h7" /></P>,
  code: <P><path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14" /></P>,
  coffee: <P><path d="M5 9h11v5.5A4.5 4.5 0 0 1 11.5 19h-2A4.5 4.5 0 0 1 5 14.5Z" /><path d="M16 10h1.6a2.4 2.4 0 0 1 0 4.8H15.6M8.2 3.8c-.8.9.8 1.7 0 2.6M12 3.8c-.8.9.8 1.7 0 2.6" /></P>,
  x: <P><path d="M7 7l10 10M17 7L7 17" /></P>,
  chev: <P><path d="m6.5 9.5 5.5 5.5 5.5-5.5" /></P>,
  check: <P><path d="m5 12.5 4.5 4.5L19 7.5" /></P>,
  github: <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" stroke="none"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>,
};
export type IconName = keyof typeof icons;
