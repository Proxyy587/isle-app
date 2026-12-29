// How a picture is dressed up: what is behind it, the room around it, its corners and shadow. Pure, so it is tested;
// draw.ts paints it and page.ts is the page.
export interface Look { back: string; pad: number; round: number; shadow: number; shape: string }
export const PLAIN: Look = { back: "auto", pad: 8, round: 35, shadow: 45, shape: "auto" };
/** What is behind it: one colour, or a few that flow into each other from the top left. */
export const BACKS: { id: string; name: string; c: string[] }[] = [
  { id: "none", name: "Nothing", c: [] }, { id: "auto", name: "Its own colours", c: [] },
  { id: "dawn", name: "Dawn", c: ["#ffd9b8", "#f59bb0", "#9c8cf0"] }, { id: "sea", name: "Sea", c: ["#b9e6ee", "#4f9fd8", "#2b4a9c"] },
  { id: "leaf", name: "Leaf", c: ["#e3f1b6", "#6fc08a", "#1f6f6b"] }, { id: "ember", name: "Ember", c: ["#ffcf7a", "#f3714f", "#a5245d"] },
  { id: "grape", name: "Grape", c: ["#c9a7ff", "#7a5cf0", "#2c1f7d"] }, { id: "night", name: "Night", c: ["#4a5678", "#1f2438", "#0d0f1a"] },
  { id: "peach", name: "Peach", c: ["#fff0de", "#ffc09a"] }, { id: "mist", name: "Mist", c: ["#f1f4f8", "#c0cadb"] },
  { id: "sky", name: "Sky", c: ["#7fb4f5"] }, { id: "sun", name: "Sun", c: ["#ffcc4d"] }, { id: "paper", name: "Paper", c: ["#f4f2ee"] }, { id: "ink", name: "Ink", c: ["#16171a"] },
];
export const SHAPES: [string, string][] = [["auto", "Auto"], ["1:1", "1:1"], ["4:3", "4:3"], ["16:9", "16:9"], ["9:16", "9:16"]];
const between = (n: unknown, top: number, or: number) => (typeof n === "number" && n >= 0 && n <= top ? n : or);
/** A kept look may be older than this version. */
export const sound = (l: Partial<Look> | null): Look => ({
  back: BACKS.some((b) => b.id === l?.back) ? l!.back! : PLAIN.back, shape: SHAPES.some(([s]) => s === l?.shape) ? l!.shape! : PLAIN.shape,
  pad: between(l?.pad, 25, PLAIN.pad), round: between(l?.round, 100, PLAIN.round), shadow: between(l?.shadow, 100, PLAIN.shadow),
});

export interface Frame { W: number; H: number; x: number; y: number; r: number; blur: number; drop: number; dark: number }
/** Everything follows the size of the picture, so a small and a large one get the same look. */
export function frame(w: number, h: number, l: Look): Frame {
  const long = Math.max(w, h), p = (long * l.pad) / 100, s = l.shadow / 100; let W = w + 2 * p, H = h + 2 * p;
  if (l.shape !== "auto") { const [a, b] = l.shape.split(":").map(Number) as [number, number], r = a / b; if (W / H < r) W = H * r; else H = W / r; }
  W = Math.round(W); H = Math.round(H);
  return { W, H, x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), r: (Math.min(w, h) * 0.12 * l.round) / 100, blur: long * 0.08 * s, drop: long * 0.022 * s, dark: s ? 0.14 + 0.4 * s : 0 };
}

function hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255; const a = Math.max(r, g, b), i = Math.min(r, g, b), l = (a + i) / 2, d = a - i; if (!d) return [0, 0, l];
  const h = a === r ? ((g - b) / d) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}
/** Three colours that go with a picture, from a few of its dots (RGBA): its strongest hue, or a calm grey for one without colour. */
export function ownColours(px: ArrayLike<number>): string[] {
  const bins = Array<number>(24).fill(0); let light = 0, n = 0;
  for (let i = 0; i + 3 < px.length; i += 4) { if (px[i + 3]! < 128) continue; const [h, s, l] = hsl(px[i]!, px[i + 1]!, px[i + 2]!); light += l; n++; const force = s * (1 - Math.abs(2 * l - 1)); if (force > 0.12) bins[Math.floor(h / 15) % 24]! += force; }
  const top = Math.max(...bins); if (!n || top < n * 0.004) return light / Math.max(1, n) > 0.5 ? ["#dfe5ee", "#a9b6cb", "#7586a3"] : ["#5a647c", "#333a4d", "#1b1f2b"];
  // Warm colours lean to red and the others to blue; the other way round they turn to mud.
  const h = bins.indexOf(top) * 15 + 7, way = h < 75 ? -1 : 1, hue = (d: number) => (h + way * d + 360) % 360; return [`hsl(${hue(0)} 82% 82%)`, `hsl(${hue(16)} 68% 64%)`, `hsl(${hue(38)} 50% 42%)`];
}

export type Tool = "arrow" | "box" | "pen" | "text" | "hide";
/** Something drawn on the picture. Places are parts of its width and height, so they fit at any size. */
export interface Mark { t: Tool; c: string; p: [number, number][]; s?: string }
/** Too small to have been meant. */
export const meant = (m: Mark) => (m.t === "text" ? !!m.s?.trim() : m.p.length > 1 && Math.max(...m.p.map((a) => Math.hypot(a[0] - m.p[0]![0], a[1] - m.p[0]![1]))) > 0.012);
/** "Screenshot 2026-12-28 at 9.41.png" becomes "Screenshot 2026-12-28 at 9.41 styled.png". */
export const styledName = (name: string) => `${(name.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/ styled(?: \d+)?$/, "") || "Picture").slice(0, 120)} styled.png`;
