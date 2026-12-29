/** A short notice in the closed notch: a picture or icon on the left, a bar or a few words on the right. */
export interface Glance {
  /** A new one with the same id takes the place of the old one without starting over. */
  id: string;
  icon: import("../shell/glyphs").GlyphName;
  /** Shown in place of the icon. */
  image?: string;
  /** Beside the camera on the right: a number or a word or two ("62%", "in 5 min"). */
  value?: string;
  /** Words stand in a line below the camera, never beside it: `label` first, `sub` (or `value`) across from it. */
  label?: string;
  sub?: string;
  /** The whole thing in words, for the header of the open island. */
  text?: string;
  tone?: "ok" | "warn";
  /** How long it stays; 1600 when left out. */
  ms?: number;
  /** Stays until it is pressed, the island is opened by hand, or endGlance; `ms` is then only for the header. Others may cover it for a moment. */
  stay?: boolean;
  /** Answers, as buttons under the words. While there are any, the pointer does not open the island. */
  acts?: { label: string; run: () => void }[];
  /** Pressing it does this instead of opening the island. */
  press?: () => void;
  /** Also say it in the header while the island is open. */
  loud?: boolean;
}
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
  glance?(g: Glance): void;
  endGlance?(id: string): void;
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
