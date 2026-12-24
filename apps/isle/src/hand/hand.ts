// The see-through window with Isle's own cursor (src-tauri/src/hand.rs). It draws what it is told and decides nothing:
// the native side says where to go and how long it may take, then makes the real click itself.
import { listenHand, type HandEvent, type HandLook } from "../platform/hand";
import { along, caps, side, type P } from "./model";
import "./hand.css";

const root = document.getElementById("stage")!;
root.removeAttribute("style"); root.className = "hand";
document.documentElement.classList.remove("dev");
root.innerHTML = `<div class="hedge"><i></i><i></i><i></i></div><div class="hcur"><div class="hbody"><div class="hglow"></div>
<svg class="harrow" viewBox="0 0 30 32"><path d="M4.1 2.2 25 12.9c1.9 1 1.7 3.7-.3 4.4l-7.6 2.6a2.6 2.6 0 0 0-1.5 1.4l-3.4 7.3c-.9 1.9-3.6 1.7-4.2-.3L1 4.9C.4 2.9 2.3 1.3 4.1 2.2Z" fill="#fff" stroke="#000" stroke-opacity=".78" stroke-width="1.3"/></svg>
<div class="htag think"><span></span><b class="hdots"><s></s><s></s><s></s></b></div><div class="hkeys"></div></div></div>`;
const q = (c: string) => root.querySelector<HTMLElement>(c)!, cur = q(".hcur"), tag = q(".htag"), words = q(".htag span"), keys = q(".hkeys");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

let look: HandLook = { colours: ["#FF3D8B", "#8E5CFF", "#1E9BFF"], mac: true }, at: P = { x: innerWidth / 2, y: 14 }, raf = 0, keysT = 0, trailAt = 0;
const home = (): P => ({ x: innerWidth / 2, y: 14 });
const put = (p: P) => { at = p; cur.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; const s = side(p, innerWidth, innerHeight); cur.classList.toggle("left", s.left); cur.classList.toggle("up", s.up); };
put(at);

function dress(l: HandLook | null) {
  if (l?.colours?.length) look = l; const c = look.colours, s = document.documentElement.style;
  s.setProperty("--hring", `conic-gradient(${[...c, c[0]].join(",")})`); for (const n of [1, 2, 3]) s.setProperty(`--h${n}`, c[(n - 1) % c.length]!);
}
function say(text: string) { words.textContent = text; tag.classList.toggle("think", !text); }
/** Coming out of the island, and going back into it. */
function show(l: HandLook | null) { dress(l); say(l?.text ?? ""); if (!root.classList.contains("on")) { put(home()); requestAnimationFrame(() => { root.classList.add("on"); if (!l?.still) go({ x: innerWidth / 2 + 40, y: Math.min(innerHeight * 0.3, 260) }, 420, true); }); } }
function rest() { cur.classList.remove("down"); keys.replaceChildren(); go(home(), 420, true); setTimeout(() => root.classList.remove("on"), 260); }

function go(b: P, ms: number, bend: boolean) {
  cancelAnimationFrame(raf); const a = at, from = performance.now(), far = Math.hypot(b.x - a.x, b.y - a.y) > 90;
  const step = (now: number) => { const t = Math.min(1, (now - from) / Math.max(1, ms)); put(along(a, b, t, bend && !calm.matches)); if (far && now - trailAt > 24 && t < 0.92) { trailAt = now; trail(); } if (t < 1) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
}
const gone = (e: HTMLElement, frames: Keyframe[], duration: number) => { root.insertBefore(e, cur); e.animate(frames, { duration, easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" }).onfinish = () => e.remove(); };
let hue = 0;
function trail() {
  if (calm.matches) return; const e = document.createElement("i"), move = `translate(${at.x + 7}px,${at.y + 8}px)`; e.className = "htrail"; e.style.background = look.colours[hue++ % look.colours.length]!;
  gone(e, [{ transform: `${move} scale(1)`, opacity: 0.75 }, { transform: `${move} scale(.2)`, opacity: 0 }], 420);
}
function press() {
  cur.classList.add("down"); setTimeout(() => cur.classList.remove("down"), 130); const move = `translate(${at.x}px,${at.y}px)`;
  look.colours.slice(0, calm.matches ? 1 : 2).forEach((c, i) => { const e = document.createElement("i"); e.className = "hring"; e.style.borderColor = c; gone(e, [{ transform: `${move} scale(.12)`, opacity: 1 }, { transform: `${move} scale(${1 + i * 0.55})`, opacity: 0 }], 460 + i * 130); });
}
function pressed(combo: string) {
  clearTimeout(keysT); keys.replaceChildren(...caps(combo, look.mac).map((c) => { const k = document.createElement("kbd"); k.textContent = c; return k; }));
  for (const k of keys.children) k.animate([{ transform: "translateY(5px) scale(.9)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 170, easing: "cubic-bezier(.3,1.25,.4,1)" });
  keysT = setTimeout(() => keys.replaceChildren(), 950) as unknown as number;
}

export function act(e: HandEvent) {
  if (e.t === "show") show(e.look); else if (e.t === "rest") rest(); else if (e.t === "say") say(e.text);
  else if (e.t === "go") go({ x: e.x, y: e.y }, e.ms, e.how !== "drag");
  else if (e.t === "press") press(); else if (e.t === "down" || e.t === "up") cur.classList.toggle("down", e.t === "down");
  else if (e.t === "keys") pressed(e.text); else if (e.t === "scroll") pressed(e.text === "up" ? "up" : "down");
}
dress(null);
listenHand(act).then((l) => { if (l) show(l); });
(window as unknown as { hand: typeof act }).hand = act; // for the browser, where nobody else tells it anything
