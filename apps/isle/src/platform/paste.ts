// The part of the bridge for smart paste (src-tauri/src/assist.rs, "paste_…"): the field the cursor is in, and pasting into it.
export interface PasteField {
  app: string; title: string; site: string; role: string; name: string;
  /** What else the app calls it, such as the grey words inside it. */
  also: string;
  /** What is written before the cursor already. */
  before: string; secure: boolean;
  /** The things around it in reading order. The field itself has the role "here". */
  near: { role: string; name: string; value?: string }[];
  /** The text on the clipboard now. */
  clip: string;
}
/** The two shortcuts, and the keys for the list while it is open. */
export type PasteKey = "text" | "image" | "1" | "2" | "3" | "4" | "5" | "6" | "enter" | "up" | "down" | "left" | "right" | "escape";
export interface PasteLink {
  field(): Promise<PasteField>;
  /** Into the field that `field` looked at: a text, a picture (PNG, base64), or with neither the picture on the clipboard. */
  put(what: { text?: string; png?: string }): Promise<void>;
  /** `on`: the shortcuts work. `pick`: the keys for the list work too, wherever the cursor is. */
  keys(on: boolean, pick: boolean): void;
  onKey(cb: (k: PasteKey) => void): void;
}
type Call = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
export const nativePaste = (call: Call): PasteLink => ({
  field: () => call("paste_field"),
  put: (w) => call("paste_put", { text: w.text ?? null, png: w.png ?? null }),
  keys: (on, pick) => { void call("paste_keys", { on, pick }).catch(() => {}); },
  onKey: (cb) => { void import("@tauri-apps/api/event").then(({ listen }) => { void listen<PasteKey>("isle://paste", (e) => cb(e.payload)); void listen<string>("isle://voice", (e) => { if (e.payload === "escape") cb("escape"); }); }); },
});
/** The browser stand-in: a form with a billing email, and a list of what was pasted. */
export const demoPaste = (): PasteLink & { did: string[]; at: PasteField; fail: string } => {
  const link = {
    did: [] as string[], fail: "",
    at: { app: "Safari", title: "Acme billing", site: "https://acme.test/billing", role: "field", name: "Billing contact", also: "", before: "", secure: false, near: [{ role: "text", name: "Send invoices to" }, { role: "here", name: "Billing contact" }], clip: "" } as PasteField,
    field: async () => { if (link.fail) throw link.fail; return link.at; }, put: async (w: { text?: string; png?: string }) => { link.did.push(w.text ?? (w.png ? "older picture" : "picture")); }, keys: () => {},
    onKey: (cb: (k: PasteKey) => void) => window.addEventListener("keydown", (e) => { if (e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat && e.code === "KeyV") { e.preventDefault(); cb(e.shiftKey ? "image" : "text"); } }),
  };
  return link;
};
