// The shelf in a plain browser: files dropped on the page are kept in memory, and work on them is only shown.
import type { ShelfLink } from "./bridge";

const files = new Map<string, Blob>(), urls = new Map<string, string>(), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export function shelfDemo(): ShelfLink {
  addEventListener("drop", (e: DragEvent) => { for (const f of e.dataTransfer?.files ?? []) files.set(f.name, f); }, true);
  let back: Parameters<ShelfLink["onFlick"]>[0] = () => {}, round = 0;
  return {
    look: async (l) => l.map((path) => ({ path, folder: false, bytes: files.get(path)?.size ?? 240_000, gone: false })),
    async thumb(path) { const b = files.get(path); if (!b || !/\.(?:png|jpe?g|gif|webp|bmp|svg)$/i.test(path)) return null; if (!urls.has(path)) urls.set(path, URL.createObjectURL(b)); return { url: urls.get(path)!, shows: true }; },
    async picture(path) {
      const b = files.get(path); if (b) return b.arrayBuffer();
      const c = document.createElement("canvas"); c.width = 1200; c.height = 760; const g = c.getContext("2d")!; g.fillStyle = "#f7f5f1"; g.fillRect(0, 0, 1200, 760); g.fillStyle = "#e9e5dd"; g.fillRect(0, 0, 1200, 64); ["#ff6159", "#ffbd2e", "#28c941"].forEach((x, i) => { g.fillStyle = x; g.beginPath(); g.arc(38 + i * 34, 32, 10, 0, 7); g.fill(); });
      g.fillStyle = "#1c1b19"; g.font = "700 74px system-ui"; g.fillText("Rent plan", 90, 220); g.font = "400 30px system-ui"; g.fillStyle = "#6f6a61"; ["January to June, five people, one flat", "Paid on the first of the month", "Account 4417 2290 0031"].forEach((t, i) => g.fillText(t, 92, 300 + i * 52)); g.fillStyle = "#e2632f"; g.fillRect(92, 520, 260, 72);
      return (await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/png"))).arrayBuffer();
    },
    async keep(name, data) { files.set(name, new Blob([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], { type: "image/png" })); return name; },
    async carry() {}, onCarried() {}, async selected() { return []; },
    async make(what, paths) { await wait(700); const ext = what === "small" || what === "unzip" ? "" : `.${what}`; return ["pdf", "zip"].includes(what) ? [paths[0]!.replace(/\.\w+$/, "") + ext] : paths.map((p) => p.replace(/(\.\w+)$/, (e) => ext || ` small${e}`)); },
    async flickSend(action, paths) { if (/[?&]noflick\b/.test(location.search)) return null; const id = ++round; if (action !== "wheel") setTimeout(() => { back({ id, paths: [paths[0]!.replace(/(\.\w+)$/, "-flick$1")], over: false }); back({ id, paths: [], over: true }); }, 3500); return id; },
    flickWeb: async () => "demo", flickStop() {}, onFlick(cb) { back = cb; },
  };
}
