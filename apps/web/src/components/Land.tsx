/** Isle's landscape, behind every island on the site: drawn by scripts/island.html. */
export type Light = "day" | "dusk" | "night";
export function Land({ light = "day", small = false, at, eager = false }: { light?: Light; /** for a card */ small?: boolean; /** which part is seen, as an object-position */ at?: string; eager?: boolean }) {
  const s = `/assets/land/${light}`;
  return <img className="land" src={`${s}${small ? "-s" : ""}.webp`} srcSet={small ? undefined : `${s}-s.webp 1100w, ${s}.webp 2200w`} sizes={small ? undefined : "(max-width:700px) 160vw, 1120px"} width={2200} height={1320} alt="" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" style={at ? { objectPosition: at } : undefined} />;
}
