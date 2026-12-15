import type { PageCtx } from "../pages/types";

export type WidgetSize = "small" | "wide";
export interface Widget {
  id: string;
  name: string;
  /** Card tint on the Widgets page; own palette, tuned for white text. */
  tint: string;
  size: WidgetSize;
  mount(el: HTMLElement, ctx: PageCtx): () => void;
}

const reg = new Map<string, Widget>();
export const register = (w: Widget) => { reg.set(w.id, w); };
export const widget = (id: string) => reg.get(id);
export const allWidgets = () => [...reg.values()];
export const DEFAULT_LAYOUT = ["tasks", "notes", "clock", "agents"];
