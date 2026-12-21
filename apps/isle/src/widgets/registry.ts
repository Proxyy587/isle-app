import type { PageCtx } from "../pages/types";

export type WidgetSize = "small" | "wide";
export interface Widget {
  id: string;
  name: string;
  /** Card tint on the Widgets page; own palette, tuned for white text. */
  tint: string;
  size?: WidgetSize;
  /** A small outline icon (inline SVG) for the customise rail. */
  icon?: string;
  mount(el: HTMLElement, ctx: PageCtx): () => void;
}

const reg = new Map<string, Widget>();
export const register = (w: Widget) => { reg.set(w.id, w); };
export const widget = (id: string) => reg.get(id);
export const allWidgets = () => [...reg.values()];
export const HOME_DEFAULT = [["system"], ["tasks", "notes"], ["time", "agents"]];
export const TOOLS_DEFAULT = [["thismac"], ["audio", "camera"], ["awake", "colour"], ["notifications", "agents"]];
