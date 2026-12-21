// The three arrangements of the same content. Island: the dock floats under the open island. Command: the dock sits above
// the page with a search field beside it. Desk: a wider sheet with the tabs in a rail on the left. Pure, so it is tested.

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
export const DOCK_H = 42, DOCK_GAP = 8, RAIL_W = 52;
export function layoutMetrics(mode: LayoutMode): LayoutMetrics {
  if (mode === "command") return { dock: "row", below: 0, rail: 0, search: true };
  if (mode === "desk") return { dock: "rail", below: 0, rail: RAIL_W + 8, search: false };
  return { dock: "float", below: DOCK_H + DOCK_GAP, rail: 0, search: false };
}
