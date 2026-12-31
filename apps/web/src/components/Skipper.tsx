/** Skipper, the puffin in a captain's cap who listens for Isle. Drawn in scripts/crew.ts: 22 by 26 dots, eyes open and shut. */
export function Skipper({ px, className = "" }: { /** how large a dot is */ px?: number; className?: string }) {
  return <i className={`skipper ${className}`} aria-hidden="true" style={px ? ({ "--u": `${px}px` } as React.CSSProperties) : undefined} />;
}
