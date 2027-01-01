// Isle's world in large flat dots, drawn here and nowhere else: one stretch of sea with a small island, by day, at dusk and at night, and the sea floor below it.
// `bun scripts/world.ts` writes public/assets/land/{day,dusk,night,open,deep}.png (320 x 180 dots, joining up left and right) edge.png and the things in the three steps. With a folder it writes the empty evening and night skies for share.mjs there.
// The lighthouse stands at 210 across and 134 down; the grass beside it, where Skipper waits, is at 137. Land.tsx shows a dot as 2 x --u.
import { deflateSync } from "node:zlib"; import { mkdirSync, writeFileSync } from "node:fs";
const W = 320, H = 180, HZ = 118; let OUT = "public/assets/land";

/* paper and pencil */
let P: string[][] = []; const wrap = (x: number) => ((Math.round(x) % W) + W) % W;
const clear = (c: string) => { P = Array.from({ length: H }, () => Array<string>(W).fill(c)); };
const dot = (x: number, y: number, c: string) => { y = Math.round(y); if (y >= 0 && y < H) P[y]![wrap(x)] = c; };
const at = (x: number, y: number) => P[Math.min(H - 1, Math.max(0, Math.round(y)))]![wrap(x)]!;
const row = (x: number, y: number, n: number, c: string) => { for (let i = 0; i < n; i++) dot(x + i, y, c); };
let seed = 1; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, pick = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const art = (x: number, y: number, s: string, ink: Record<string, string>, flip = false) => s.trim().split("\n").forEach((r, j) => [...r.trim()].forEach((ch, i, all) => { if (ch !== ".") dot(x + (flip ? all.length - 1 - i : i), y + j, ink[ch]!); }));
/** Flat bands, each running into the next in a few ragged dashes. */
function bands(y0: number, y1: number, cs: string[], rag = 3) {
  const h = (y1 - y0) / cs.length;
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) dot(x, y, cs[Math.min(cs.length - 1, Math.floor((y - y0) / h))]!);
  cs.slice(1).forEach((c, i) => { const e = Math.round(y0 + h * (i + 1)); for (let k = 1; k <= rag; k++) { for (let x = 0; x < W;) { const n = pick(5, 16); if (rnd() < .62 - k * .15) { row(x, e - k, n, c); } if (rnd() < .5 - k * .13) row(x + pick(2, 9), e + k - 1, n, cs[i]!); x += n; } } });
}

interface Light { sky: string[]; cloud: [string, string, string]; far: [string, string]; sea: string[]; glint: string; foam: string; grass: [string, string, string, string]; back: [string, string, string]; sand: [string, string]; wood: string; red: [string, string]; white: [string, string]; lit: string; dark: string; sun: [string, string]; bush: [string, string]; flower: [string, string] }
const LIGHT: Record<"day" | "dusk" | "night", Light> = {
  day: { sky: ["#0a84ff", "#1f97ff", "#45b0ff", "#7accff", "#b4e5ff", "#dff5ff"], cloud: ["#ffffff", "#ffeed9", "#ffd2c4"], far: ["#8fc3f5", "#74aeea"], sea: ["#5fdcf0", "#33c4ec", "#16a8e8", "#0b8ee0", "#0a78cf"], glint: "#aef3fa", foam: "#ffffff", grass: ["#c9ee4a", "#8fdb3c", "#55c13f", "#2fa24a"], back: ["#5fcf7a", "#37b573", "#219a6b"], sand: ["#ffe7a3", "#f5cb74"], wood: "#a8633a", red: ["#ff4a3d", "#d22c35"], white: ["#ffffff", "#d3e2f5"], lit: "#ffe36b", dark: "#27335c", sun: ["#ffd93b", "#fff0a0"], bush: ["#2fae5a", "#1d8c52"], flower: ["#ff8fc0", "#ffffff"] },
  dusk: { sky: ["#4a46c6", "#7a53d0", "#b262cf", "#ee78b4", "#ff9f92", "#ffcf8a"], cloud: ["#ffd9b8", "#ffab9f", "#e47fb0"], far: ["#b766b4", "#9a55ae"], sea: ["#ffb98a", "#f58aa2", "#c56bbb", "#8f58c0", "#6449b4"], glint: "#ffe0a8", foam: "#ffe6cf", grass: ["#f2c85a", "#b9ab4a", "#7c8b4c", "#566c50"], back: ["#8a8a5c", "#6a7059", "#525c57"], sand: ["#ffc98f", "#e39a78"], wood: "#6d3a4a", red: ["#f0433f", "#b62a48"], white: ["#ffe9d6", "#e2aab4"], lit: "#fff3a6", dark: "#3b2456", sun: ["#fff0a0", "#ffd571"], bush: ["#5c7350", "#45584f"], flower: ["#ff9fb4", "#ffe6cf"] },
  night: { sky: ["#0b1150", "#111a68", "#182682", "#22369b", "#3049b2", "#4562c6"], cloud: ["#5b74d2", "#4358b8", "#32449e"], far: ["#26378f", "#1f2d7c"], sea: ["#2a50b4", "#1f3f9e", "#183288", "#122670", "#0e1d5c"], glint: "#86a8f0", foam: "#a8c2fa", grass: ["#3f8f8a", "#28706f", "#1b555f", "#144150"], back: ["#1f5a68", "#184858", "#12384a"], sand: ["#7f8fc8", "#5d6cae"], wood: "#2b2a58", red: ["#c23a5c", "#8c2a55"], white: ["#cfdaff", "#8c9de0"], lit: "#ffe680", dark: "#0c1038", sun: ["#fff6d6", "#e2e3ee"], bush: ["#1b5b60", "#134652"], flower: ["#9fb4f5", "#cfdaff"] },
};

const LAMP = `
.....d.....
....rrr....
...rrrrR...
..rrrrrRR..
...yyyyy...
...yyyyy...
...yyyyy...
.ddddddddd.
..d.d.d.d..
..wwwwwvv..
...wwwwv...
...wwwwv...
...rrrrR...
...rrrrR...
...rrrrR...
...rrrrR...
...wwwwv...
...wwdwv...
...wwdwv...
..wwwwwvv..
..rrrrrRR..
..rrrrrRR..
..rrrrrRR..
..wwwwwvv..
..wwddwvv..
..wwddwvv..`;
const HOME = `
...........ww..
...........wv..
..rrrrrrrrrrR..
.rrrrrrrrrrrRR.
rrrrrrrrrrrrRRR
.wwwwwwwwwwwvv.
.wyywwwddwyyvv.
.wyywwwddwyyvv.
.wwwwwwddwwwvv.`;
const PALM = `
...ggg...ggg...
.gggggg.gggGGg.
gGG..ggggG..GGg
g...ggGtGggg..G
...gGg.tt.gGg..
..gG...t...Gg..
..G....t....G..
.......tt......
........t......
........t......
.......tt......
.......tt......`;
const BOAT = `
..........d..........
..........dy.........
..........dyyy.......
..........dy.........
.....wwwwwdv.........
.....wllwldv.........
.....wllwldv......rr.
rrrrrrrrrrrrrrrrrrrr.
.rrrrrrrrrrrrrrrrrr..
..RRRRRRRRRRRRRRRR...
...wwwwwwwwwwwwww....`;
const GULL = `
ww...ww
..w.w..
...w...`;

/** A cloud is a few balls on a flat floor, lit from above. */
function cloud(x: number, y: number, s: number, c: readonly string[]) {
  const balls = [[-19, -4, 5.5], [-10, -8, 8], [0, -14, 8.5], [4, -6, 9], [13, -9, 7.5], [21, -4, 5]].map(([a, b, r]) => [a! * s, b! * s, r! * s] as const), far = Math.ceil(28 * s);
  const inside = (i: number, j: number, k: number) => balls.some(([a, b, r]) => Math.hypot(i - a, j - b) < r * k);
  for (let j = -far; j <= 0; j++) for (let i = -far; i <= far; i++) if (inside(i, j, 1)) dot(x + i, y + j, j > -2 * s ? c[2]! : inside(i + 1.2 * s, j + 2.2 * s, .84) ? c[0]! : j > -7 * s || inside(i - 1.5 * s, j - 2 * s, .8) ? c[1]! : c[0]!);
  row(x - 14 * s, y + 1, Math.round(26 * s), c[2]!);
}
/** The height of a hill between the points it is given. */
const through = (pts: [number, number][]) => (x: number) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i]![0]) { const [a, h] = pts[i - 1]!, [b, k] = pts[i]!, t = (x - a) / (b - a), e = t * t * (3 - 2 * t); return h + (k - h) * e; } return 999; };
function hill(from: number, to: number, top: (x: number) => number, base: number, [light, mid, low, dark]: readonly string[], tufts: number) {
  for (let x = from; x <= to; x++) { const t = Math.round(top(x)), deep = base - t; for (let y = t; y <= base; y++) { const k = y - t + Math.sin(x * .21) * 1.3 + Math.sin(x * .07 + 2) * 1.6; dot(x, y, y - t < 2 ? light! : k < deep * .42 + 1 ? mid! : k < deep * .78 + 2 ? low! : dark ?? low!); } }
  for (let i = 0; i < tufts; i++) { const x = pick(from + 6, to - 6), t = top(x), y = pick(t + 3, base - 2); if (y < base - 1) row(x, y, pick(2, 4), rnd() < .5 ? light! : low!); }
}
const bush = (x: number, y: number, r: number, [a, b]: readonly string[]) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) < r + .3) dot(x + i, y - r + j, Math.hypot(i + r * .35, j + r * .4) < r * .78 ? a! : b!); };

/** `open` leaves the middle of the sky deep and empty, for words. */
function world(name: "day" | "dusk" | "night", open = false) {
  const sky = open && name === "day" ? ["#0872e6", "#1686f5", ...LIGHT.day.sky.slice(2)] : LIGHT[name].sky, L = { ...LIGHT[name], sky }, night = name === "night"; seed = 77; clear(sky[0]!); bands(open ? 58 : 18, HZ, sky);
  if (night) { for (let i = 0; i < 110; i++) { const x = pick(0, W - 1), y = pick(0, 92), big = rnd() < .14; dot(x, y, big ? "#ffffff" : "#8ea6f2"); if (big) { dot(x - 1, y, "#8ea6f2"); dot(x + 1, y, "#8ea6f2"); dot(x, y - 1, "#8ea6f2"); dot(x, y + 1, "#8ea6f2"); } } }
  // the sun, which is the moon at night
  const sx = 82, sy = name === "day" ? 74 : name === "dusk" ? 110 : 72, sr = name === "dusk" ? 15 : 10;
  for (let j = -sr - 3; j <= sr + 3; j++) for (let i = -sr - 3; i <= sr + 3; i++) { const d = Math.hypot(i, j); if (sy + j >= HZ) continue; if (d < sr + .2) dot(sx + i, sy + j, name === "night" && [[-3, -3, 2.6], [4, 2, 2], [-1, 5, 1.6]].some(([a, b, r]) => Math.hypot(i - a!, j - b!) < r!) ? L.sun[1] : L.sun[0]); else if (name === "day" && d < sr + 2.6 && Math.abs(Math.round(Math.atan2(j, i) * 8 / Math.PI)) % 2 === 0) dot(sx + i, sy + j, L.sun[1]); }
  // hills far away
  for (let x = 0; x < W; x++) { const a = 5.5 + 4 * Math.sin(x * Math.PI * 2 / 160 + 1) + 2.6 * Math.sin(x * Math.PI * 2 / 64), b = 2 + 3 * Math.sin(x * Math.PI * 2 / 106 + 3); for (let y = 0; y < a; y++) dot(x, HZ - 1 - y, L.far[0]); for (let y = 0; y < b; y++) dot(x, HZ - 1 - y, L.far[1]); }
  for (const [x, y, s] of [[20, 54, .8], [122, 94, .66], [156, 70, 1.15], [206, 40, .6], [252, 86, 1], [298, 58, .85], [52, 100, .5], [104, 36, .7]] as const) if (!open || x < 60 || x > 240) cloud(x, y + (open && x > 240 ? 6 : 0), s, L.cloud);
  for (const [x, y] of night || open ? [] : [[104, 70], [112, 75], [262, 46], [42, 78]]) art(x!, y!, GULL, { w: name === "day" ? "#2c5f9e" : "#6a3a86" });
  // the sea
  bands(HZ, H, L.sea, 2);
  for (let y = HZ + 2; y < H; y += 2) { const near = (y - HZ) / (H - HZ); for (let i = 0; i < 7; i++) { const n = Math.round(2 + near * 9 + rnd() * 4); row(pick(0, W), y + pick(0, 1), n, rnd() < .55 ? L.glint : L.sea[Math.min(4, Math.floor(near * 5) + 1)]!); } }
  if (name !== "day") for (let y = HZ; y < 162; y += 1) { const n = Math.round((name === "dusk" ? 20 : 13) * (1 - (y - HZ) / 60) * (.5 + rnd() * .7)); if (y % 2 || rnd() < .4) row(sx - n / 2 + pick(-3, 3), y, n, name === "dusk" ? L.glint : "#dfe6ff"); }
  // a small islet with palms
  const isle = through([[56, 133], [64, 130], [76, 127], [88, 128], [100, 131], [108, 133]]); row(53, 134, 58, L.sand[1]); row(56, 133, 52, L.sand[0]); hill(60, 104, isle, 132, L.grass.slice(0, 3), 8); art(66, 117, PALM, { g: L.bush[0], G: L.bush[1], t: L.wood }); art(80, 119, PALM, { g: L.back[1], G: L.bush[1], t: L.wood }, true); row(51, 135, 62, L.foam); row(58, 136, 24, L.sea[0]!);
  // the boat
  art(114, 133, BOAT, { r: L.red[0], R: L.red[1], w: L.white[0], v: L.white[1], l: night || name === "dusk" ? L.lit : "#4f97d8", d: L.dark, y: L.lit }); row(112, 144, 24, L.foam); row(116, 146, 15, L.sea[0]!);
  // the island: a dark hill behind, the green one in front, a beach around it
  const back = through([[214, 150], [228, 134], [246, 123], [262, 120], [278, 126], [294, 140], [304, 150]]); hill(216, 302, back, 150, L.back, 26);
  for (const [x, r] of [[238, 3], [245, 4], [253, 3], [271, 4], [279, 3]] as const) { const y = back(x) + 1; dot(x, y, L.wood); bush(x, y, r, L.bush); }
  const top = through([[140, 152], [152, 147], [166, 141], [180, 137.4], [193, 136.6], [210, 134], [226, 134], [242, 137], [258, 141], [276, 146], [298, 152]]);
  for (let x = 131; x <= 307; x++) { const e = Math.round(151 + 1.6 * Math.sin(x * .12) + 1.1 * Math.sin(x * .31)); for (let y = 148; y <= e + 1; y++) if (y > top(x) || x < 150 || x > 290) if (y >= 150 - (x < 144 ? (x - 131) * .2 : x > 296 ? (307 - x) * .18 : 2)) dot(x, y, y > e - 1 ? L.sand[1] : L.sand[0]); dot(x, e + 2, L.foam); if (Math.sin(x * .5) > -.2) dot(x, e + 3, L.foam); if (rnd() < .6) row(x, e + 5, 3, L.sea[1]!); }
  hill(146, 292, (x) => Math.max(top(x), 0), 149, L.grass, 74);
  for (let x = 146; x <= 292; x++) if (top(x) < 148 && rnd() < .5) dot(x, 150, L.grass[3]);
  for (let i = 0; i < 34; i++) { const x = pick(158, 276), y = pick(top(x) + 4, 147); dot(x, y, L.flower[i % 2]!); }
  // a path from the beach up to the door
  for (let k = 0; k <= 15; k++) row(196 + k * .95 + Math.sin(k * .7) * 1.6, 150 - k, 3, L.sand[0]);
  const ink = { r: L.red[0], R: L.red[1], w: L.white[0], v: L.white[1], y: name === "day" ? "#fff2a8" : L.lit, d: L.dark };
  if (night) for (let x = 0; x < 92; x++) for (let j = -1 - Math.floor(x * .11); j <= 1 + x * .11; j++) { const X = 204 - x, Y = 114 + j - Math.floor(x * .16), i = L.sky.indexOf(at(X, Y)); if (i >= 0) dot(X, Y, L.sky[Math.min(5, i + 1)]!); }
  art(226, 127, HOME, { ...ink, y: name === "day" ? "#7cc8ff" : L.lit }); bush(222, 136, 2, L.bush); bush(246, 138, 3, L.bush); bush(252, 140, 2, L.bush);
  art(205, 110, LAMP, ink);
  for (let x = 146; x < 158; x += 1) dot(x, 147, L.wood);
  // the jetty
  for (let x = 128; x < 151; x++) { dot(x, 148, L.wood); dot(x, 149, x % 3 ? L.wood : L.dark); } for (const x of [129, 135, 141]) for (let y = 150; y < 154; y++) dot(x, y, L.dark);
}

const SIDE = `
...oooo....
o.oowwooo..
oooowwooeo.
o.oowwooo..
...oooo....`;
const TURTLE = `
.....GGGGGG......
...GGgGGgGGGG.ll.
..GgGGggGGgGGlleo
.GGGgGGGGgGGGllll
lllllllllllllll..
..ll......ll.....
.ll......ll......`;
const STAR = `
..s..
.sss.
sssss
.sss.
.s.s.`;
/** Under the sheet of small things: small things. */
function deep() {
  seed = 5; clear("#5fe0ee"); bands(20, H, ["#5fe0ee", "#35cbe9", "#1cb2e4", "#1298da", "#0f7fc9", "#0d69b4"], 4);
  for (const [x, w] of [[30, 12], [70, 7], [120, 14], [186, 8], [228, 13], [284, 9]] as const) for (let y = 0; y < 150; y++) for (let i = 0; i < w * (1 - y / 190); i++) { const X = x + i + y * .34, c = at(X, y), n: Record<string, string> = { "#5fe0ee": "#8aeef5", "#35cbe9": "#54d8ee", "#1cb2e4": "#38c0ea", "#1298da": "#2aa6e1", "#0f7fc9": "#208dd2", "#0d69b4": "#1b76bf" }; if (n[c]) dot(X, y, n[c]!); }
  const floor = (x: number) => 168 + 2.4 * Math.sin(x * Math.PI * 2 / 160) + 1.4 * Math.sin(x * Math.PI * 2 / 64 + 1);
  for (let x = 0; x < W; x++) { for (let y = Math.round(floor(x) - 9 - 3 * Math.sin(x * Math.PI * 2 / 80)); y < H; y++) dot(x, y, "#0e5aa0"); }
  for (let x = 0; x < W; x++) { const f = Math.round(floor(x)); for (let y = f; y < H; y++) dot(x, y, y - f < 2 ? "#ffe9ae" : y - f < 7 ? "#fbd58a" : "#efbd6c"); }
  for (let i = 0; i < 60; i++) { const x = pick(0, W); row(x, pick(floor(x) + 4, H - 1), pick(2, 5), rnd() < .5 ? "#ffe9ae" : "#e3a95b"); }
  const weed = (x: number, h: number, a: string, b: string) => { const f = floor(x) + 1; for (let k = 0; k < h; k++) { const s = Math.sin(k * .34 + x) * 1.7; dot(x + s, f - k, a); dot(x + s + 1, f - k, b); if (k % 4 === 1 && k > 2) { const d = k % 8 === 1 ? -1 : 1; for (let i = 1; i < 4; i++) dot(x + s + (d > 0 ? i + 1 : -i), f - k - i * .6, d > 0 ? b : a); } } };
  const coral = (x: number, y: number, h: number, lean: number, c: string, d: string): void => { for (let k = 0; k < h; k++) { dot(x + lean * k, y - k, c); dot(x + 1 + lean * k, y - k, d); } if (h > 4) for (const s of [-.75, .7]) coral(x + lean * h * .6, y - h * .6, h * .58, lean + s, c, d); dot(x + lean * h, y - h, "#ffffff"); };
  for (const [x, h] of [[8, 26], [13, 18], [64, 30], [70, 20], [76, 26], [134, 16], [139, 22], [206, 24], [212, 32], [218, 17], [262, 28], [268, 20], [306, 22]] as const) weed(x, h, x % 2 ? "#2fc07a" : "#56d66a", x % 2 ? "#1b9a6c" : "#2fb35e");
  for (const [x, h, c, d] of [[38, 13, "#ff6f91", "#e04a78"], [98, 15, "#ffa03c", "#ef7a2a"], [176, 14, "#ff6f91", "#e04a78"], [238, 12, "#b48cff", "#8f63ea"], [290, 15, "#ffa03c", "#ef7a2a"]] as const) { coral(x, floor(x) + 1, h, 0, c, d); coral(x + 4, floor(x) + 1, h * .7, .3, c, d); }
  for (const [x, r] of [[50, 5], [122, 6], [192, 4], [250, 6], [318, 5]] as const) for (let j = 0; j <= r; j++) for (let i = -r - 1; i <= r + 1; i++) if (Math.hypot(i * .85, j) < r) dot(x + i, floor(x) + 2 - j, i < 0 && j > r * .3 ? "#7f9bd6" : "#5d78ba");
  for (const [x, y, c] of [[110, 2, "#ff5f5f"], [226, 3, "#ff8fc0"], [20, 2, "#ff5f5f"]] as const) art(x, floor(x) + y, STAR, { s: c });
  const fish = (x: number, y: number, o: string, f = false) => art(x, y, SIDE, { o, w: "#ffffff", e: "#10131f" }, f);
  fish(84, 146, "#ff8a1f"); fish(97, 139, "#ff8a1f"); fish(104, 150, "#ff8a1f"); fish(226, 143, "#ffd23f", true); fish(240, 149, "#ffd23f", true); fish(150, 155, "#ff6fa5", true); fish(12, 120, "#ffd23f"); fish(296, 104, "#ff8a1f", true); fish(68, 96, "#ff6fa5"); fish(244, 82, "#ff8a1f", true);
  art(160, 139, TURTLE, { G: "#2f9e57", g: "#8fdb5c", l: "#c6ea6a", e: "#10131f", o: "#c6ea6a" });
  for (const [x, y] of [[62, 130], [64, 124], [61, 117], [66, 108], [200, 138], [202, 131], [199, 122], [256, 126], [258, 117], [128, 140], [130, 133], [71, 62], [70, 50], [249, 58], [251, 45]] as const) { dot(x, y, "#d8fbff"); dot(x + 1, y, "#d8fbff"); dot(x, y + 1, "#a8f0f8"); dot(x + 1, y + 1, "#a8f0f8"); }
}

/* what the three steps show: a crate from the boat, a screen with a notch, and something said */
const CRATE = `
..tttttttttttttttttt..
.tTTTTTTTTTTTTTTTTTTt.
tttttttttttttttttttttt
taaaaaaaaaaaaaaaaaaaat
tabbbbbbkkkkkkbbbbbbat
taaaaaaakwwwwkaaaaaaat
tabbbbbbkwwwwkbbbbbbat
taaaaaaakkkkkkaaaaaaat
tabbbbbbkkkkkkbbbbbbat
taaaaaaakkkkkkaaaaaaat
tabbbbbbbbbbbbbbbbbbat
taaaaaaaaaaaaaaaaaaaat
tttttttttttttttttttttt
.TT................TT.`;
const SCREEN = `
.dddddddddddddddddddd.
dssssskkkkkkkkkssssssd
dssssskkkkkkkkkssssssd
dsssssskkkkkkksssssssd
dssssssssssssssssssssd
dccssssssspssssssssssd
dccccsssssppsssscccssd
dssssssssspwpsccccccsd
dssssssssspwwpsssssssd
deeesssssspwwwpseeeeed
deeeeeeeeepwwppeeeeeed
deeeeeeeeepppeeeeeeeed
.dddddddddddddddddddd.
.........dddd.........
.......dddddddd.......`;
const WORDS = `
..wwwwwwwwwwwwwwwwww..
.wwwwwwwwwwwwwwwwwwww.
wwwwwwwwwwwwwwwwwwwwww
wwwwwwwwwwkkwwwwwwwwww
wwwwwwkkwwkkwwkkwwwwww
wwkkwwkkwwkkwwkkwwkkww
wwkkwwkkwwkkwwkkwwkkww
wwwwwwkkwwkkwwkkwwwwww
wwwwwwwwwwkkwwwwwwwwww
wwwwwwwwwwwwwwwwwwwwww
.wwwwwwwwwwwwwwwwwwww.
..wwwwwwwwwwwwwwwwww..
....wwww..............
....www...............
....w.................`;
const THING: Record<string, string> = { t: "#a8633a", T: "#8a4c2e", a: "#eeb064", b: "#df9a50", k: "#10131f", w: "#ffffff", d: "#27335c", s: "#45b0ff", c: "#dff5ff", e: "#55c13f", p: "#10131f" };
const thing = (s: string) => s.trim().split("\n").map((r) => [...r.trim().padEnd(22, ".").slice(0, 22)].map((c) => THING[c] ?? null));

/* a picture of few colours, packed tightly */
function save(file: string, px: (string | null)[][]) {
  const seen = new Map<string, number>(); for (const r of px) for (const c of r) { const k = c ?? "none"; if (!seen.has(k)) seen.set(k, seen.size); }
  const h = px.length, w = px[0]!.length, raw = Buffer.alloc(h * (w + 1)); px.forEach((r, y) => r.forEach((c, x) => { raw[y * (w + 1) + 1 + x] = seen.get(c ?? "none")!; }));
  const crc = (b: Buffer) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }, part = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), s = Buffer.alloc(4); n.writeUInt32BE(d.length); s.writeUInt32BE(crc(b)); return Buffer.concat([n, b, s]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 3, 0, 0, 0], 8); const keys = [...seen.keys()];
  const out = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("PLTE", Buffer.from(keys.flatMap((k) => (k === "none" ? [0, 0, 0] : [1, 3, 5].map((i) => parseInt(k.slice(i, i + 2), 16)))))), ...(keys.includes("none") ? [part("tRNS", Buffer.from(keys.map((k) => (k === "none" ? 0 : 255))))] : []), part("IDAT", deflateSync(raw, { level: 9 })), part("IEND", Buffer.alloc(0))]);
  writeFileSync(`${OUT}/${file}.png`, out); console.log(file, `${w}x${h}`, keys.length, "colours", (out.length / 1024).toFixed(1), "KB");
}
mkdirSync(OUT, { recursive: true });
if (process.argv[2]) { OUT = process.argv[2]; for (const n of ["dusk", "night"] as const) { world(n, true); save(`open-${n}`, P); } process.exit(); }
for (const n of ["day", "dusk", "night"] as const) { world(n); save(n, P); }
world("day", true); save("open", P); deep(); save("deep", P);
for (const [n, a] of [["crate", CRATE], ["screen", SCREEN], ["words", WORDS]] as const) save(n, thing(a));
// the page ends in clouds: where this is clear, the last picture is cut away
{ const w = 160, h = 16, px: (string | null)[][] = Array.from({ length: h }, () => Array<string | null>(w).fill("#000000")), balls = [[4, 8], [17, 11], [31, 7], [44, 12], [60, 9], [73, 6], [86, 12], [101, 10], [115, 6], [129, 12], [146, 9]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (balls.some(([b, r]) => [-w, 0, w].some((o) => Math.hypot(x - b! - o, (y + 2) * 1.05) < r! + 2))) px[y]![x] = null; save("edge", px); }
