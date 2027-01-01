// The three arrangements of the same content. Island: the dock floats under the open island. Command: the dock sits above
// the page, in its middle, with search beside it (where exactly depends on the screen, see `barPlace`). Desk: a wider sheet with the tabs in a rail on the left. Pure, so it is tested.

export type LayoutMode = "island" | "command" | "desk";
export const LAYOUTS: { id: LayoutMode; name: string; blurb: string }[] = [
  { id: "island", name: "Island", blurb: "Tabs float under the island" },
  { id: "command", name: "Command", blurb: "Tabs above the page, with search" },
  { id: "desk", name: "Desk", blurb: "A wider sheet with a tab rail" },
];
export const DEFAULT_LAYOUT: LayoutMode = "island";

export const normalizeLayout = (v: unknown): LayoutMode => (LAYOUTS.some((l) => l.id === v) ? (v as LayoutMode) : DEFAULT_LAYOUT);

export interface LayoutMetrics {
  /** Where the dock lives. */
  dock: "float" | "row" | "rail";
  /** Room the strip under the island needs (the floating dock and its gap), in px before scale. */
  below: number;
  /** Extra width the sheet needs beside the page (the rail and its gap). */
  rail: number;
  search: boolean;
}
export type Labels = "active" | "all" | "none";
/** How wide the dock is at most, whichever tab is open. From the names, so it is known before anything is drawn. */
export function dockWidth(names: string[], labels: Labels): number {
  const word = (n: string) => 7 + Math.ceil(n.length * 7.4), all = names.map(word);
  return 8 + names.length * 37 + Math.max(0, names.length - 1) * 2 + (labels === "none" || !all.length ? 0 : labels === "all" ? all.reduce((a, b) => a + b, 0) : Math.max(...all));
}
/** Room on each side of the tabs in the header: the date on the left, and search, expand and settings on the right. */
export const BAR_SIDE = 104;
/** The same in a row of their own: a gap, and search as an icon. */
export const ROW_SIDE = 44;
/** Command: with no camera in the way (Windows, Linux, a Mac without a notch) the tabs take the empty middle of the header
 *  and there is one row. The camera, or more tabs than fit, puts them in the middle of a row of their own. `min`: how wide
 *  the inside of the sheet has to be for that. `labels`: every name is shown only if all of them fit. */
export function barPlace(o: { notch: boolean; names: string[]; labels: Labels; room: number }): { at: "head" | "row"; min: number; labels: Labels } {
  const labels = o.labels === "all" && dockWidth(o.names, "all") + 2 * ROW_SIDE > o.room ? "active" : o.labels, dock = dockWidth(o.names, labels);
  if (!o.notch && dock + 2 * BAR_SIDE <= o.room) return { at: "head", min: dock + 2 * BAR_SIDE, labels };
  return { at: "row", min: Math.min(o.room, dock + 2 * ROW_SIDE), labels };
}
export const DOCK_H = 42, DOCK_GAP = 8, RAIL_W = 52;
export function layoutMetrics(mode: LayoutMode): LayoutMetrics {
  if (mode === "command") return { dock: "row", below: 0, rail: 0, search: true };
  if (mode === "desk") return { dock: "rail", below: 0, rail: RAIL_W + 8, search: false };
  return { dock: "float", below: DOCK_H + DOCK_GAP, rail: 0, search: false };
}
