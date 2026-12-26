// In the Harbour theme every widget card gets a picture of its own (art.ts) and a strip of sea at its foot, drawn in the
// colours of the sky. One small canvas behind the card's content: drawn when the colours or the size change, and for the
// drawings that move, about twice a second while the island is open. In every other theme nothing is there at all.
import type { PageCtx } from "../../pages/types";
import { colours, onWear } from "../../shell/harbour";
import { hash } from "../weather/scene";
import { isDay, type Colour } from "../weather/sky";
import { weather } from "../weather/today";
import { ART, SKY } from "./art";
import "./harbour.css";

const rgb = (c: Colour) => `rgb(${c.map(Math.round).join(" ")})`;
const DOT = 2;
/** One dial for the Clock widget: hours as dots, hands as steps. */
function dial(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, ink: string[]) {
  const dot = (x: number, y: number, c: string, s = 1) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), s, s); };
  for (let y = -r - 2; y <= r + 2; y++) for (let x = -r - 2; x <= r + 2; x++) { const d = Math.hypot(x, y); if (d <= r + 1.4) dot(cx + x, cy + y, d > r - 0.6 ? ink[3]! : ink[0]!); }
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, k = r - 4; dot(cx + Math.sin(a) * k - (i % 3 ? 0 : 0.5), cy - Math.cos(a) * k - (i % 3 ? 0 : 0.5), i % 3 ? ink[1]! : ink[3]!, i % 3 ? 1 : 2); }
  const n = new Date(), s = n.getSeconds(), m = n.getMinutes() + s / 60, h = (n.getHours() % 12) + m / 60;
  const hand = (turn: number, len: number, c: string, w: number) => { const a = turn * Math.PI * 2; for (let i = 0; i <= len; i += 0.5) dot(cx + Math.sin(a) * i, cy - Math.cos(a) * i, c, w); };
  hand(s / 60, r - 5, ink[1]!, 1); hand(h / 12, r * 0.5, ink[3]!, 2); hand(m / 60, r * 0.74, ink[3]!, 2); dot(cx - 0.5, cy - 0.5, ink[2]!, 3);
}

export function dress(el: HTMLElement, id: string, size: string, ctx: PageCtx): () => void {
  const mine = id !== "weather" && el.classList.contains("bslot"); if (!mine) return () => {};
  let cv: HTMLCanvasElement | null = null, frame = 0, timer = 0, was = "";
  const live = id === "clock" || !!ART[id]?.[1] || id === "time", still = () => ctx.settings.reduceMotion === "on" || (ctx.settings.reduceMotion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const draw = () => {
    const p = colours(), W = Math.round(el.clientWidth / DOT), H = Math.round(el.clientHeight / DOT);
    if (!p) { cv?.remove(); cv = null; was = ""; return; } if (W < 20 || H < 20) return;
    const key = `${W}/${H}/${frame}/${p.join()}${id === "clock" ? new Date().getSeconds() : ""}`; if (key === was && cv?.isConnected) return; was = key;
    if (!cv) { cv = document.createElement("canvas"); cv.className = "hb"; cv.setAttribute("aria-hidden", "true"); } if (cv.parentElement !== el) el.append(cv);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext("2d", { willReadFrequently: true }); if (!g) return; g.clearRect(0, 0, W, H); const ink = p.map(rgb);
    // The sea: a line where it begins, then waves that grow denser towards the foot of the card.
    const sea = Math.min(22, Math.round(H * 0.24)), t = ctx.preview ? 0 : frame;
    for (let y = 0; y < sea; y++) for (let x = 0; x < W; ) { const near = y / sea, len = 2 + Math.floor(hash(x, y * 7) * (3 + near * 9)); if (hash(x + (y % 3), y * 13 + 1) < 0.1 + near * 0.42) { g.fillStyle = near > 0.45 && hash(x, y) > 0.86 ? ink[1]! : ink[4]!; g.fillRect((x + t * (y % 2 ? 1 : -1) + W) % W, H - sea + y, len, 1); } x += len + 2; }
    if (id === "clock") { dial(g, Math.round(W / 2), Math.round(H * 0.45), Math.min(24, Math.round(H * 0.32)), ink); return; }
    if ((id === "lyrics" && W < 110) || (id === "share" && size === "s")) return; // in one column the words, or the code, need the whole width
    const d = weather.day(), pic = id === "time" ? SKY[isDay(d, weather.now()) ? "sun" : "moon"] : (ART[id]?.[still() ? 0 : frame % 2] ?? ART[id]?.[0]); if (!pic) return;
    const tile = !!el.querySelector(":scope > .wico"), z = tile ? 2 : 1, w = Math.max(...pic.map((r) => r.length)) * z, x0 = tile ? 8 : W - w - 6, y0 = tile ? 8 : 6;
    el.style.setProperty("--pic", `${w * DOT + 8}px`); // what else stands in that corner moves over
    pic.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const c = r[x]!; if (c === "." || c === " ") continue; g.fillStyle = c === "#" ? ink[0]! : ink[Number(c)]!; g.fillRect(x0 + x * z, y0 + y * z, z, z); } });
  };
  const beat = () => { if (!live || still() || ctx.preview) return; timer = window.setInterval(() => { if (!cv || !ctx.isOpen()) return; if (id !== "clock") frame++; draw(); }, id === "clock" ? 1000 : id === "metronome" ? 700 : 900); };
  const ro = new ResizeObserver(draw); ro.observe(el); const off = onWear(draw); draw(); beat();
  return () => { ro.disconnect(); off(); clearInterval(timer); cv?.remove(); };
}

const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** A picture (a record cover) in the four colours of the sky, dotted. Follows the sky until it leaves the page. */
export function printed(img: HTMLImageElement): void {
  const N = 40, small = document.createElement("canvas"), src = img.src; small.width = small.height = N; const g = small.getContext("2d", { willReadFrequently: true }); if (!g) return;
  const tone = new Float32Array(N * N); let own = src;
  try { g.drawImage(img, 0, 0, N, N); const d = g.getImageData(0, 0, N, N).data; let lo = 1, hi = 0; for (let i = 0; i < tone.length; i++) { const v = (d[i * 4]! * 0.3 + d[i * 4 + 1]! * 0.59 + d[i * 4 + 2]! * 0.11) / 255; tone[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < tone.length; i++) tone[i] = ((tone[i]! - lo) / Math.max(0.2, hi - lo)) * 3; } catch { return; }
  const show = (url: string) => { if (own !== url) { own = url; img.src = url; } };
  const off = onWear(() => { if (img.isConnected || own === src) draw(); if (!img.isConnected) off(); });
  const draw = () => {
    const p = colours(); if (!p) { show(src); return; } const o = g.createImageData(N, N);
    for (let i = 0; i < tone.length; i++) { const v = tone[i]!, f = Math.min(3, Math.floor(v)), k = Math.min(3, f + ((v - f) > (B[((i / N) & 3) * 4 + (i % N & 3)]! + 0.5) / 16 ? 1 : 0)), c = p[k as 0]; o.data.set([c[0], c[1], c[2], 255], i * 4); }
    g.putImageData(o, 0, 0); show(small.toDataURL());
  };
  draw();
}
