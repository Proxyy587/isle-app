/** Isle's landscape, behind every island on the site, drawn in dots: scripts/island.html, then scripts/pixels.py. A dot is a whole number of pixels, so it stays sharp. */
export type Light = "day" | "dusk" | "night" | /** day on the light page, night on the dark one */ "now";
export function Land({ light = "day", small = false, x }: { light?: Light; /** for a card */ small?: boolean; /** which part is seen: 0% is open sea, 100% is right of the lighthouse */ x?: string }) {
  return <div className={`land ${light}${small ? " small" : ""}`} aria-hidden="true" style={x ? ({ "--x": x } as React.CSSProperties) : undefined} />;
}
