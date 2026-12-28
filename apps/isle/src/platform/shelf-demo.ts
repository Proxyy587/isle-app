// The shelf in a plain browser: files dropped on the page are kept in memory, and work on them is only shown.
import type { ShelfLink } from "./bridge";

const files = new Map<string, Blob>(), urls = new Map<string, string>(), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export function shelfDemo(): ShelfLink {
  addEventListener("drop", (e: DragEvent) => { for (const f of e.dataTransfer?.files ?? []) files.set(f.name, f); }, true);
  let back: Parameters<ShelfLink["onFlick"]>[0] = () => {}, round = 0;
  return {
    look: async (l) => l.map((path) => ({ path, folder: false, bytes: files.get(path)?.size ?? 240_000, gone: false })),
    async thumb(path) { const b = files.get(path); if (!b || !/\.(?:png|jpe?g|gif|webp|bmp|svg)$/i.test(path)) return null; if (!urls.has(path)) urls.set(path, URL.createObjectURL(b)); return { url: urls.get(path)!, shows: true }; },
    async carry() {}, onCarried() {}, async selected() { return []; },
    async make(what, paths) { await wait(700); const ext = what === "small" || what === "unzip" ? "" : `.${what}`; return ["pdf", "zip"].includes(what) ? [paths[0]!.replace(/\.\w+$/, "") + ext] : paths.map((p) => p.replace(/(\.\w+)$/, (e) => ext || ` small${e}`)); },
    flickHere: async () => !/[?&]noflick\b/.test(location.search),
    async flickSend(action, paths) { if (!(await this.flickHere())) return null; const id = ++round; if (action !== "wheel") setTimeout(() => { back({ id, paths: [paths[0]!.replace(/(\.\w+)$/, "-flick$1")], over: false }); back({ id, paths: [], over: true }); }, 3500); return id; },
    flickStop() {}, onFlick(cb) { back = cb; },
  };
}
