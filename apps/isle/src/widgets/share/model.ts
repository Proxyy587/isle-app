// Sharing files, the part without a screen: drawing the QR, and saying in words what is on its way.
import type { SharePeer, ShareView, Transfer } from "../../platform/bridge";

const f = (v: number) => (Math.round(v * 10) / 10).toString();
/** Outline of the code. `soft`: dots that melt into each other and rounded corner marks; otherwise plain squares. */
export function qrPath(rows: string[], soft: boolean): string {
  const n = rows.length, mark = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7), dark = (x: number, y: number) => rows[y]?.[x] === "1" && !mark(x, y);
  let d = "";
  const box = (x: number, y: number, w: number, r: number) => (r ? `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${f(w - 2 * r)}a${r} ${r} 0 0 1-${r} ${r}h-${f(w - 2 * r)}a${r} ${r} 0 0 1-${r}-${r}v-${f(w - 2 * r)}a${r} ${r} 0 0 1 ${r}-${r}z` : `M${x} ${y}h${w}v${w}h-${w}z`);
  for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]] as const) d += box(x, y, 7, soft ? 2.2 : 0) + box(x + 1, y + 1, 5, soft ? 1.4 : 0) + box(x + 2, y + 2, 3, soft ? 1 : 0); // the middle one is a hole (evenodd)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!dark(x, y)) continue;
    if (!soft) { let w = 1; while (dark(x + w, y)) w++; d += `M${x} ${y}h${w}v1h-${w}z`; x += w - 1; continue; }
    const u = dark(x, y - 1), r = dark(x + 1, y), b = dark(x, y + 1), l = dark(x - 1, y), c = (on: boolean, dx: string, sharp: string) => (on ? `a.5.5 0 0 1 ${dx}` : sharp);
    d += `M${x + 0.5} ${y}` + c(!u && !r, ".5.5", "h.5v.5") + c(!r && !b, "-.5.5", "v.5h-.5") + c(!b && !l, "-.5-.5", "h-.5v-.5") + c(!l && !u, ".5-.5", "v-.5h.5") + "z";
  }
  return d;
}
/** The rim is part of the code: a camera needs it to find the edges. */
const RIM = 3;
export const qrSvg = (rows: string[], soft: boolean) => `<svg viewBox="${-RIM} ${-RIM} ${rows.length + 2 * RIM} ${rows.length + 2 * RIM}" ${soft ? "" : 'shape-rendering="crispEdges" '}aria-hidden="true"><path fill-rule="evenodd" d="${qrPath(rows, soft)}"/></svg>`;
/** The code of the website, for the gallery and the demo. */
export const SAMPLE: string[] = "vo9bv g8oq1 nb8it nb3it na9at gbgq1 vqlbv 3so0 no6js p3md2 af3nr kk0t1 4f77n jghda mruvr m5p5h hsvvk 3m8o vo0an gbp8r nbfvk nbt2v nb1od g80tp vq71v".split(" ").map((r) => parseInt(r, 32).toString(2).padStart(25, "0"));

export function bytes(n: number): string {
  if (n < 1000) return `${n} B`; let i = -1; do { n /= 1000; i++; } while (n >= 999.5 && i < 3);
  return `${n < 10 && i > 0 ? n.toFixed(1).replace(/\.0$/, "") : Math.round(n)} ${["KB", "MB", "GB", "TB"][i]}`;
}
export function left(todo: number, bps: number): string {
  if (bps < 1e4) return ""; const s = Math.ceil(todo / bps);
  return s < 60 ? `${s} s left` : s < 3600 ? `${Math.round(s / 60)} min left` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min left`;
}
export const over = (t: Transfer) => t.state === "done" || t.state === "failed" || t.state === "stopped";
/** The line below the name of what is sent. */
export function says(t: Transfer): string {
  const who = t.incoming ? `from ${t.from}` : `to ${t.from}`;
  switch (t.state) {
    case "ask": return `${bytes(t.total)} ${who}`;
    case "wait": return t.paused ? `Paused on ${t.from}${t.done ? ` at ${bytes(t.done)} of ${bytes(t.total)}` : ""}` : !t.incoming && !t.done ? `Goes when ${t.from} is near` : t.done ? `${bytes(t.done)} of ${bytes(t.total)}, waiting for ${t.from}` : `Waiting for ${t.from}`;
    case "active": return [`${bytes(t.done)} of ${bytes(t.total)}`, t.bps ? `${bytes(t.bps)}/s` : "", left(t.total - t.done, t.bps)].filter(Boolean).join(" · ") || who;
    case "done": return t.text != null ? `Message ${who}` : `${bytes(t.total)} ${who}`;
    case "failed": return t.why || "Did not arrive";
    case "stopped": return "Stopped";
  }
}
/** The line below the name of a device. `waiting`: how many things are on their way to it. */
export function status(p: SharePeer, waiting: number): string {
  const n = waiting ? ` · ${waiting} waiting` : "";
  return p.hold ? `Receiving is paused${n}` : p.online ? "Connected" : p.kept ? (waiting ? `Away${n}` : p.wakes ? "Ready, also while closed" : "Not nearby") : "Page closed";
}
/** A message that is nothing but a link is opened, any other is copied. */
export const isLink = (t: string) => /^https?:\/\/\S+$/i.test(t.trim());
/** Who can be sent something: everybody who is here, and everybody who will come back. Who is here comes first. */
export const reachable = (peers: SharePeer[]) => peers.filter((p) => p.online || p.kept).sort((a, b) => Number(b.online) - Number(a.online) || b.seen - a.seen);
/** Everything that is moving, as one number for the closed notch. Null: nothing is. */
export function moving(v: ShareView | null): { percent: number; incoming: boolean } | null {
  const on = v?.transfers.filter((t) => t.state === "active") ?? []; if (!on.length) return null;
  const total = on.reduce((a, t) => a + t.total, 0), done = on.reduce((a, t) => a + t.done, 0);
  return { percent: total ? Math.min(99, Math.floor((done / total) * 100)) : 0, incoming: on[0]!.incoming };
}
/** What changed for the better or worse since the last look, to be told once. What was over from the start is old news. */
export function news(was: ShareView | null, now: ShareView): Transfer[] {
  if (!was) return []; const old = new Map(was.transfers.map((t) => [t.id, t.state]));
  return now.transfers.filter((t) => (t.state === "done" || t.state === "failed" || t.state === "ask") && old.get(t.id) !== t.state);
}
/** Which of these places the pointer means: the one it is in, else the nearest. */
export function nearest(at: [number, number], places: { left: number; top: number; right: number; bottom: number }[]): number {
  let best = -1, dist = Infinity;
  places.forEach((p, i) => { const d = Math.hypot(Math.max(p.left - at[0], 0, at[0] - p.right), Math.max(p.top - at[1], 0, at[1] - p.bottom)); if (d < dist) { dist = d; best = i; } });
  return best;
}
