/** Isle's landscape in dots (scripts/island.html, scripts/pixels.py). A dot is always a whole number of pixels, so it stays sharp.
    `auto` is day, or night for people whose computer is dark. With `shore`, the beach lies along the bottom for the islanders to stand on. */
export type Light = "day" | "dusk" | "night" | "auto" | "late";
export function Land({ light = "day", px, x, shore }: { light?: Light; /** how large a dot is */ px?: number; /** which part is seen: 0% is open sea, 72% the lighthouse */ x?: string; shore?: boolean }) {
  return <div className={`land ${light}${shore ? " shore" : ""}`} aria-hidden="true" style={{ ...(px && { "--u": `${px}px` }), ...(x && { "--x": x }) } as React.CSSProperties} />;
}
