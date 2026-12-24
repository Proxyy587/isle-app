// Makes src/assets/harbour-digits.ttf: the numbers of the weather picture as a font, so every number in the Harbour theme
// looks the same. Run it after changing the strokes: `bun scripts/digits.ts`. Our own shapes, no other font is read.
import { letters, STROKES } from "../src/widgets/weather/scene";
const EM = 1200, P = 60; // one dot is 60 units: 16 dots tall is 960 of 1200
const extra: Record<string, number[][]> = { ":": [[2.5, 6, 2.5, 6.6], [2.5, 12, 2.5, 12.6]], ".": [[2.2, 14.4, 2.2, 14.8]], ",": [[2.4, 14, 1.6, 17]], "%": [[1.6, 2, 3, 2, 3, 4.6, 1.6, 4.6, 1.6, 2], [9.5, 1, 2, 15], [8.6, 11.6, 10, 11.6, 10, 14.2, 8.6, 14.2, 8.6, 11.6]], "+": [[1, 8.5, 8, 8.5], [4.5, 5, 4.5, 12]] };
Object.assign(STROKES, extra);
const ADV: Record<string, number> = { ":": 5.5, ".": 5, ",": 5, "%": 13, "+": 10, "-": 8, "°": 7, F: 10, C: 11 };
type G = { ch: number; adv: number; rects: [number, number, number, number][] };
const glyphs: G[] = [{ ch: 0, adv: 600, rects: [] }, { ch: 32, adv: 5 * P, rects: [] }];
for (const c of "0123456789:.,-+%°FC") {
  const m = letters(c, 1), pad = 3, rects: G["rects"] = []; // letters() pads by ceil(1.6)+1 = 3 dots
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.on[y * m.w + x]) { let e = x; while (e < m.w && m.on[y * m.w + e]) e++; rects.push([(x - pad + 1) * P, (15 - (y - pad)) * P, (e - pad + 1) * P, (16 - (y - pad)) * P]); x = e; }
  glyphs.push({ ch: c.codePointAt(0)!, adv: (ADV[c] ?? 12) * P, rects });
}
glyphs.sort((a, b) => a.ch - b.ch);
const u16 = (...v: number[]) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16BE(x & 0xffff, i * 2)); return b; }, u32 = (...v: number[]) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
const box = (g: G) => g.rects.length ? [Math.min(...g.rects.map((r) => r[0])), Math.min(...g.rects.map((r) => r[1])), Math.max(...g.rects.map((r) => r[2])), Math.max(...g.rects.map((r) => r[3]))] : [0, 0, 0, 0];
const loca = [0], parts: Buffer[] = []; let at = 0, pts = 0, cont = 0;
for (const g of glyphs) {
  if (g.rects.length) {
    const p = g.rects.flatMap(([a, b, c, d]) => [[a, b], [a, d], [c, d], [c, b]]); pts = Math.max(pts, p.length); cont = Math.max(cont, g.rects.length); let x = 0, y = 0;
    const dx = p.map((q) => { const v = q[0]! - x; x = q[0]!; return v; }), dy = p.map((q) => { const v = q[1]! - y; y = q[1]!; return v; });
    let b = Buffer.concat([u16(g.rects.length, ...box(g)), u16(...g.rects.map((_, i) => i * 4 + 3)), u16(0), Buffer.alloc(p.length, 1), u16(...dx), u16(...dy)]); if (b.length % 4) b = Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]); parts.push(b); at += b.length;
  }
  loca.push(at);
}
const n = glyphs.length, all = glyphs.filter((g) => g.rects.length).map(box), bb = [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...all.map((b) => b[i]!))), seg = glyphs.filter((g) => g.ch), k = seg.length + 1, sr = 2 ** Math.floor(Math.log2(k)) * 2, name = "Harbour Digits";
const names = [[1, name], [2, "Regular"], [3, name + " 1"], [4, name], [5, "Version 1.0"], [6, "HarbourDigits"]] as [number, string][], strs = names.map(([, s]) => Buffer.from(s, "utf16le").swap16()); let so = 0;
const T: Record<string, Buffer> = {
  "OS/2": Buffer.concat([u16(4, 720, 400, 5, 0, 600, 600, 0, 0, 600, 600, 0, 0, 60, 480, 0), Buffer.alloc(10), u32(1, 0, 0, 0), Buffer.from("ISLE"), u16(0x40, 32, 176, 960, -240, 0, 960, 240), u32(1, 0), u16(600, 960, 0, 32, 1)]),
  cmap: Buffer.concat([u16(0, 1, 3, 1), u32(12), u16(4, 16 + k * 8, 0, k * 2, sr, Math.log2(sr / 2), k * 2 - sr), u16(...seg.map((g) => g.ch), 0xffff), u16(0), u16(...seg.map((g) => g.ch), 0xffff), u16(...seg.map((g) => glyphs.indexOf(g) - g.ch), 1), u16(...Array(k).fill(0))]),
  glyf: Buffer.concat(parts), head: Buffer.concat([u32(0x10000, 0x10000, 0, 0x5f0f3cf5), u16(3, EM), Buffer.alloc(16), u16(...bb, 0, 8, 2, 1, 0)]),
  hhea: Buffer.concat([u32(0x10000), u16(960, -240, 0, Math.max(...glyphs.map((g) => g.adv)), 0, 0, bb[2]!, 1, 0, 0, 0, 0, 0, 0, 0, n)]), hmtx: u16(...glyphs.flatMap((g) => [g.adv, box(g)[0]!])),
  loca: u32(...loca), maxp: Buffer.concat([u32(0x10000), u16(n, pts, cont, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)]),
  name: Buffer.concat([u16(0, names.length, 6 + names.length * 12), ...names.map(([id], i) => { const b = u16(3, 1, 0x409, id, strs[i]!.length, so); so += strs[i]!.length; return b; }), ...strs]), post: u32(0x30000, 0, 0, 1, 0, 0, 0, 0),
};
const tags = Object.keys(T).sort(), sum = (b: Buffer) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i]! << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };
let off = 12 + tags.length * 16; const dir: Buffer[] = [], body: Buffer[] = [];
for (const t of tags) { const b = T[t]!, pad = Buffer.alloc((4 - (b.length % 4)) % 4); dir.push(Buffer.from(t), u32(sum(b), off, b.length)); body.push(b, pad); if (t === "head") T.at = u32(off); off += b.length + pad.length; }
const r2 = 2 ** Math.floor(Math.log2(tags.length)) * 16, out = Buffer.concat([u32(0x10000), u16(tags.length, r2, Math.log2(r2 / 16), tags.length * 16 - r2), ...dir, ...body]);
out.writeUInt32BE((0xb1b0afba - sum(out)) >>> 0, T.at!.readUInt32BE(0) + 8);
await Bun.write(new URL("../src/assets/harbour-digits.ttf", import.meta.url).pathname, out); console.log(out.length, "bytes", n, "glyphs");
