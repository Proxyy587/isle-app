// The bridge for the window with Isle's own cursor: what the native side tells it.
import type { PointerId } from "../hand/pointers";
/** `size`: how much bigger than usual the person has their own pointer (the native side knows). `say`: a few words beside it. */
export interface HandLook { pointer: PointerId; fill: string; mac: boolean; size?: number; say?: boolean; text?: string; /** A helper's name, always beside its pointer. */ name?: string; still?: boolean; brisk?: boolean }
/** `id`: whose pointer. 0 is Isle's own, helpers have the others. */
export type HandEvent = { id?: number } & HandAct;
type HandAct = { t: "show"; look: HandLook } | { t: "rest" } | { t: "say"; text: string; stay?: boolean } | { t: "go"; x: number; y: number; ms: number; how: string } | { t: "aim"; x: number; y: number; w: number; h: number } | { t: "press" | "down" | "up" | "type" | "keys" | "scroll"; text: string };

/** Listens first, then says that it is ready and gets the pointers that are out. */
export async function listenHand(cb: (e: HandEvent) => void): Promise<{ id: number; look: HandLook }[]> {
  if (!("__TAURI_INTERNALS__" in window)) return [];
  const [{ listen }, { invoke }] = await Promise.all([import("@tauri-apps/api/event"), import("@tauri-apps/api/core")]);
  await listen<HandEvent>("isle://hand", (e) => cb(e.payload));
  return invoke<{ id: number; look: HandLook }[]>("hand_ready");
}
