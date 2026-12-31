/** The ones who live on the island, one for each thing it does. Drawn in scripts/crew.ts. */
export const CREW = { whale: [26, 16], rooster: [20, 21], turtle: [28, 15], hermit: [26, 15], parrot: [18, 22], octopus: [20, 19], skipper: [22, 26] } as const;
export type Name = keyof typeof CREW;
export function Islander({ who, px, hop, asleep, className = "" }: { who: Name; /** how large a dot is; without it, --u from around */ px?: number; hop?: boolean; asleep?: boolean; className?: string }) {
  const [w, h] = CREW[who];
  return <i className={`who ${who}${hop ? " hop" : ""}${asleep ? " asleep" : ""} ${className}`} aria-hidden="true" style={{ "--w": w, "--h": h, ...(px && { "--u": `${px}px` }), backgroundImage: `url(/assets/crew/${who}.png)` } as React.CSSProperties} />;
}
