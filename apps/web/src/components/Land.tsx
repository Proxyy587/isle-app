/** Isle's world, behind every island on the site, drawn in dots by scripts/world.ts. A dot is a whole number of pixels, so it stays sharp. "deep" is the sea floor, and "open-sky" a day with room for words. */
export type Light = "day" | "dusk" | "night" | "deep" | "open-sky";
export function Land({ light = "day", small = false, x }: { light?: Light; /** for a card */ small?: boolean; /** which part is seen: 0% is open sea, 100% is right of the lighthouse */ x?: string }) {
  return <div className={`land ${light}${small ? " small" : ""}`} aria-hidden="true" style={x ? ({ "--x": x } as React.CSSProperties) : undefined} />;
}
