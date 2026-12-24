// The shapes of Isle's own pointer, drawn in points around the spot they click (0, 0). They are as big as the system's.
export type PointerId = "arrow" | "soft" | "dot" | "ring" | "cross";
export type PointerColour = "black" | "white" | "accent";
export const POINTERS: [PointerId, string][] = [["soft", "Modern"], ["arrow", "Classic"], ["dot", "Dot"], ["ring", "Ring"], ["cross", "Cross"]];

const ARROW = "M0 0V11.7L2.75 9.25 4.6 13.55A1.02 1.02 0 0 0 5.95 14.1L6.2 13.99A1.02 1.02 0 0 0 6.73 12.65L4.95 8.4H8.5Z", SOFT = "M.7 .7 4.1 11.9 6.6 6.6 11.9 4.1Z";
/** Where the label starts, and what a press shrinks towards. */
export const isArrow = (id: PointerId) => id === "arrow" || id === "soft";

const isLight = (fill: string) => { const n = parseInt(fill.slice(1), 16); return fill.length === 7 && (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 215; };
export const pointerEdge = (fill: string) => (isLight(fill) ? "#1d1d1f" : "#fff");
/** `fill`: a colour. The thin edge around it is what keeps it visible on anything. */
export function pointerSvg(id: PointerId, fill: string, size = 1): string {
  const light = isLight(fill), edge = pointerEdge(fill), w = light ? 1.5 : 2.2;
  const line = (d: string) => `<path d="${d}" fill="none" stroke="${edge}" stroke-width="${light ? 3.1 : 3.5}"/><path d="${d}" fill="none" stroke="${fill}" stroke-width="1.6"/>`;
  const body = id === "arrow" ? `<path d="${ARROW}" fill="${fill}" stroke="${edge}" stroke-width="${w}" paint-order="stroke"/>`
    : id === "soft" ? `<path d="${SOFT}" fill="${edge}" stroke="${edge}" stroke-width="${1.8 + w}"/><path d="${SOFT}" fill="${fill}" stroke="${fill}" stroke-width="1.8"/>`
    : id === "dot" ? `<circle r="${5 + w / 2}" fill="${edge}"/><circle r="5" fill="${fill}"/>`
    : id === "ring" ? `${line("M-7 0A7 7 0 1 0 7 0 7 7 0 1 0-7 0Z")}<circle r="2.1" fill="${edge}"/><circle r="1.4" fill="${fill}"/>`
    : line("M-9 0H-3M3 0H9M0-9V-3M0 3V9");
  return `<svg viewBox="-12 -12 32 32" width="${32 * size}" height="${32 * size}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
}
export const pointerFill = (c: PointerColour, accent: string) => (c === "white" ? "#ffffff" : c === "accent" ? accent : "#000000");
