import type { PageCtx } from "../pages/types";
import { CATALOG, entry, type CatalogEntry, type Size } from "./catalog";

/** What draws a widget. Its name, icon, group and sizes live in catalog.ts under the same id. */
export interface Widget { id: string; mount(el: HTMLElement, ctx: PageCtx, size: Size): () => void }

const reg = new Map<string, Widget>();
export const register = (w: Widget) => { reg.set(w.id, w); };
export const widget = (id: string): (Widget & { entry: CatalogEntry }) | undefined => { const w = reg.get(id), e = entry(id); return w && e ? { ...w, entry: e } : undefined; };
export const allWidgets = (): CatalogEntry[] => CATALOG.filter((c) => reg.has(c.id));
