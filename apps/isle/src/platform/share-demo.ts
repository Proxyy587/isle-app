// Stands in for the real thing in a browser: a phone that connects after a moment and sends a film, so that every part of
// the Share widget can be seen and tried. `demo` off: nothing happens, only the picture of a code is there.
import type { ShareLink, SharePeer, ShareView, Transfer } from "./bridge";
import { SAMPLE } from "../widgets/share/model";

export function shareDemo(demo: boolean): ShareLink {
  const v: ShareView = { name: "This computer", folder: "~/Downloads/Isle", ask: false, peers: demo ? [{ id: "pc", name: "Studio PC", phone: false, online: true, kept: true, hold: false, wakes: false, seen: 0 }, { id: "pixel", name: "Pixel 9", phone: true, online: false, kept: true, hold: false, wakes: true, seen: 0 }] : [], transfers: [], invite: 0 };
  const subs: ((v: ShareView) => void)[] = [], tell = () => subs.forEach((s) => s(structuredClone(v)));
  let begun = false, n = 0; const phone: SharePeer = { id: "phone", name: "iPhone", phone: true, online: true, kept: true, hold: false, wakes: false, seen: 0 };
  const run = (t: Transfer) => {
    t.state = "active"; t.bps = 1.1e8; tell();
    const id = setInterval(() => { if (t.state !== "active") { clearInterval(id); return; } t.done = Math.min(t.total, t.done + 1.6e7); if (t.done >= t.total) { t.state = "done"; t.bps = 0; } tell(); }, 150);
  };
  const add = (peer: SharePeer, incoming: boolean, title: string, files: number, total: number): Transfer => { const t: Transfer = { id: `t${++n}`, peer: peer.id, from: peer.name, phone: peer.phone, incoming, title, files, done: 0, total, bps: 0, state: "wait", why: "", paths: incoming ? [`${v.folder}/${title}`] : [], at: Date.now(), text: null, paused: false }; v.transfers.unshift(t); return t; };
  const find = (id: string) => v.transfers.find((t) => t.id === id);
  return {
    view: async () => structuredClone(v), onGiven() {}, onView(cb) { subs.push(cb); },
    async invite(own) {
      if (demo && !begun) { begun = true; setTimeout(() => { if (!v.peers.includes(phone)) v.peers.unshift(phone); tell(); setTimeout(() => { const t = add(phone, true, "Goa trip.mov", 1, 4.8e8); if (v.ask) { t.state = "ask"; tell(); } else run(t); }, 1500); }, 4000); }
      return { url: "https://www.isleapp.site/s/#demo", qr: SAMPLE, code: "482 913", addr: "192.168.1.20", own };
    },
    close() {}, async enter(text) { if (text.replace(/\D/g, "").length !== 6) throw "A code has six digits."; const p = { id: `c${++n}`, name: "Other computer", phone: false, online: true, kept: true, hold: false, wakes: false, seen: 0 }; v.peers.push(p); tell(); return { peer: p.id, choose: [] }; },
    async send(peer, paths) { const p = v.peers.find((x) => x.id === peer); if (!p) return; const t = add(p, false, paths[0]!.split(/[\\/]/).pop()!, paths.length, 3.2e8 * paths.length); if (p.online) run(t); else tell(); },
    async text(peer, text) { const p = v.peers.find((x) => x.id === peer); if (!p) return; const t = add(p, false, text.split("\n")[0]!, 0, 0); t.text = text; if (p.online) t.state = "done"; tell(); },
    answer(id, yes) { const t = find(id); if (!t) return; if (yes) run(t); else { t.state = "stopped"; tell(); } }, stop(id) { const t = find(id); if (t) { t.state = "stopped"; tell(); } },
    clear() { v.transfers = v.transfers.filter((t) => t.state === "active" || t.state === "wait" || t.state === "ask"); tell(); }, forget(id) { v.peers = v.peers.filter((p) => p.id !== id); tell(); }, ask(on) { v.ask = on; tell(); },
  };
}
