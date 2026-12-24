// The see-through window with Isle's own pointer (src-tauri/src/hand.rs). It draws what it is told and decides nothing:
// the native side says where to go and how long it may take, then makes the real click itself.
import { listenHand, type HandEvent, type HandLook } from "../platform/hand";
import { along, caps, side, type P } from "./model";
import { isArrow, pointerEdge, pointerSvg } from "./pointers";
import "./hand.css";

const root = document.getElementById("stage")!;
root.removeAttribute("style"); root.className = "hand";
document.documentElement.classList.remove("dev");
root.innerHTML = `<div class="haim"></div><div class="hcur"><div class="hbody"><div class="hshape"></div><div class="htag"><span></span><i class="hkeys"></i></div></div></div>`;
const q = (c: string) => root.querySelector<HTMLElement>(c)!, cur = q(".hcur"), shape = q(".hshape"), tag = q(".htag"), words = q(".htag span"), keys = q(".hkeys"), aim = q(".haim");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

let look: HandLook = { pointer: "arrow", fill: "#000000", mac: true }, at: P = { x: innerWidth / 2, y: 14 }, raf = 0, keysT = 0, aimT = 0;
const home = (): P => ({ x: innerWidth / 2, y: 14 });
const put = (p: P) => { at = p; cur.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; const s = side(p, innerWidth, innerHeight); cur.classList.toggle("left", s.left); cur.classList.toggle("up", s.up); };
put(at);

function dress(l: HandLook | null) {
  if (l?.pointer) look = l; const size = Math.min(4, Math.max(1, look.size ?? 1)); shape.innerHTML = pointerSvg(look.pointer, look.fill, size); shape.style.margin = `${-12 * size}px`;
  shape.classList.toggle("mid", !isArrow(look.pointer)); document.documentElement.style.setProperty("--hfill", look.fill); document.documentElement.style.setProperty("--hsize", String(size)); document.documentElement.style.setProperty("--hedge", pointerEdge(look.fill));
}
function say(text: string) { words.textContent = look.say ? text : ""; }
/** Coming out of the island, and going back into it. */
function show(l: HandLook | null) { dress(l); say(l?.text ?? ""); if (!root.classList.contains("on")) { put(home()); requestAnimationFrame(() => { root.classList.add("on"); if (!l?.still) go({ x: innerWidth / 2 + 40, y: Math.min(innerHeight * 0.3, 260) }, 420, true); }); } }
function rest() { cur.classList.remove("down"); aim.classList.remove("on"); keys.replaceChildren(); go(home(), 380, true); setTimeout(() => root.classList.remove("on"), 240); }

function go(b: P, ms: number, bend: boolean) {
  cancelAnimationFrame(raf); const a = at, from = performance.now();
  const step = (now: number) => { const t = Math.min(1, (now - from) / Math.max(1, ms)); put(along(a, b, t, bend && !calm.matches)); if (t < 1) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
}
/** A thin line around what it is about to use. */
function frame(r: { x: number; y: number; w: number; h: number }) {
  clearTimeout(aimT); Object.assign(aim.style, { left: `${r.x - 3}px`, top: `${r.y - 3}px`, width: `${r.w + 6}px`, height: `${r.h + 6}px`, borderRadius: `${Math.min(10, (Math.min(r.w, r.h) + 6) / 2)}px` });
  aim.classList.add("on"); aimT = setTimeout(() => aim.classList.remove("on"), 1100) as unknown as number;
}
function press() {
  cur.classList.add("down"); setTimeout(() => cur.classList.remove("down"), 120); if (aim.classList.contains("on")) { clearTimeout(aimT); aimT = setTimeout(() => aim.classList.remove("on"), 220) as unknown as number; return; }
  const e = document.createElement("i"), move = `translate(${at.x}px,${at.y}px)`; e.className = "htap"; root.insertBefore(e, cur);
  e.animate([{ transform: `${move} scale(.35)`, opacity: 0.9 }, { transform: `${move} scale(1)`, opacity: 0 }], { duration: 300, easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" }).onfinish = () => e.remove();
}
function pressed(combo: string) {
  if (!look.say) return; clearTimeout(keysT); keys.replaceChildren(...caps(combo, look.mac).map((c) => { const k = document.createElement("kbd"); k.textContent = c; return k; }));
  keysT = setTimeout(() => keys.replaceChildren(), 900) as unknown as number;
}

export function act(e: HandEvent) {
  if (e.t === "show") show(e.look); else if (e.t === "rest") rest(); else if (e.t === "say") say(e.text);
  else if (e.t === "go") go({ x: e.x, y: e.y }, e.ms, e.how !== "drag"); else if (e.t === "aim") frame(e);
  else if (e.t === "press") press(); else if (e.t === "down" || e.t === "up") cur.classList.toggle("down", e.t === "down");
  else if (e.t === "keys") pressed(e.text); else if (e.t === "scroll") pressed(e.text === "up" ? "up" : "down");
}
dress(null);
listenHand(act).then((l) => { if (l) show(l); });
(window as unknown as { hand: typeof act }).hand = act; // for the browser, where nobody else tells it anything
