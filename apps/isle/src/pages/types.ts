export interface PageCtx {
  settings: import("../shell/settings").Settings;
  update(patch: Partial<import("../shell/settings").Settings>): void;
  /** Keep the island open while something needs it (typing, dragging). Returns release. */
  hold(): () => void;
  /** True while the island is fully open. Pages slow or pause their work when it is not (idle cost budget). */
  isOpen(): boolean;
  /** Tell the shell a running timer or playing track exists, so the pill can show it. */
  live(source: string, on: boolean, text?: string, art?: string): void;
  /** Trackpad haptic where it exists (and the setting is on). */
  haptic(kind: "tick" | "snap" | "success"): void;
  /** Whether the island is in its extended (larger) view, and a way to hear about changes. */
  expanded(): boolean;
  onExpand(cb: (on: boolean) => void): () => void;
  /** A short confirmation in the header ("Copied"). */
  toast(text: string): void;
  /** Say whether the page has more to show when extended; with nothing more, the expand button hides. */
  expandable(on: boolean): void;
  /** Jump to a screen by id, or to wherever a widget is. */
  goto(id: string): void;
  /** Open the editor on a screen (the one showing, when left out). */
  edit(screen?: string): void;
  /** Settings > Glow: show the light around the open island while it is being changed. */
  glowPreview?(on: boolean): void;
  /** Set for pictures of widgets in the editor: live data, but nothing they do counts. */
  preview?: boolean;
  /** Something needs you now (alarm, timer done): opens the island, toasts, and nudges it. */
  alert(text: string): void;
}
export interface Page {
  id: string;
  name: string;
  icon: import("../shell/glyphs").GlyphName;
  width: number;
  /** Width of the extended view, when the page has one. */
  xl?: number;
  /** Takes the whole island: no dock, search row or rail beside it. */
  alone?: boolean;
  mount(el: HTMLElement, ctx: PageCtx): () => void;
}
