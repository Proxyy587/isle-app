// The bridge for the window with Isle's own cursor: what the native side tells it.
export interface HandLook { colours: string[]; mac: boolean; text?: string; still?: boolean }
export type HandEvent = { t: "show"; look: HandLook } | { t: "rest" } | { t: "say"; text: string } | { t: "go"; x: number; y: number; ms: number; how: string } | { t: "press" | "down" | "up" | "type" | "keys" | "scroll"; text: string };

/** Listens first, then says that it is ready and gets the look it should have. */
export async function listenHand(cb: (e: HandEvent) => void): Promise<HandLook | null> {
  if (!("__TAURI_INTERNALS__" in window)) return null;
  const [{ listen }, { invoke }] = await Promise.all([import("@tauri-apps/api/event"), import("@tauri-apps/api/core")]);
  await listen<HandEvent>("isle://hand", (e) => cb(e.payload));
  return invoke<HandLook | null>("hand_ready");
}
