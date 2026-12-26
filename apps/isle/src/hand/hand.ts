// The see-through window with Isle's own pointer, and one for every helper (src-tauri/src/hand.rs). It draws what it is
// told and decides nothing: the native side says where to go and how long it may take, then makes the real click itself.
import { listenHand, type HandEvent, type HandLook } from "../platform/hand";
import { bright, ink, place, strokes, wrap, type InkMark } from "./ink";
import { along, caps, side, type P } from "./model";
import { isArrow, pointerEdge, pointerSvg } from "./pointers";
import "./hand.css";

const root = document.getElementById("stage")!;
root.removeAttribute("style"); root.className = "hand";
document.documentElement.classList.remove("dev");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const home = (): P => ({ x: innerWidth / 2, y: 14 });
const make = (html: string) => { const t = document.createElement("template"); t.innerHTML = html; return t.content.firstElementChild as HTMLElement; };

class Pointer {
  private cur = make(`<div class="hcur"><div class="hbody"><div class="hshape"></div><div class="htag"><b></b><span></span><i class="hkeys"></i></div></div></div>`);
  private aim = make(`<div class="haim"></div>`);
  private q = (c: string) => this.cur.querySelector<HTMLElement>(c)!;
  private look: HandLook = { pointer: "soft", fill: "#2F7BF2", mac: true };
  private at = home(); private raf = 0; private keysT = 0; private aimT = 0; private out = 0;
  constructor() { root.append(this.aim, this.cur); this.put(this.at); }

  private put(p: P) {
    this.at = p; this.cur.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
    const s = side(p, innerWidth, innerHeight); this.cur.classList.toggle("left", s.left); this.cur.classList.toggle("up", s.up);
  }
  private dress(l: HandLook) {
    if (l.pointer) this.look = l; const look = this.look, size = Math.min(4, Math.max(1, look.size ?? 1)), shape = this.q(".hshape");
    shape.innerHTML = pointerSvg(look.pointer, look.fill, size); shape.style.margin = `${-12 * size}px`; shape.classList.toggle("mid", !isArrow(look.pointer));
    for (const e of [this.cur, this.aim]) { e.style.setProperty("--hfill", look.fill); e.style.setProperty("--hsize", String(size)); e.style.setProperty("--hedge", pointerEdge(look.fill)); }
    this.cur.classList.toggle("named", !!look.name); this.q(".htag b").textContent = look.name ?? "";
  }
  /** Coming out of the island, and going back into it. */
  show(l: HandLook) {
    clearTimeout(this.out); this.dress(l); this.say(l.text ?? ""); if (this.cur.classList.contains("on")) return; this.put(home());
    requestAnimationFrame(() => { this.cur.classList.add("on"); if (!l.still) this.go({ x: innerWidth / 2 + 40, y: Math.min(innerHeight * 0.3, 260) }, 420, true); });
  }
  rest() { this.cur.classList.remove("down"); this.aim.classList.remove("on"); this.q(".hkeys").replaceChildren(); this.go(home(), 380, true); setTimeout(() => this.cur.classList.remove("on"), 240); this.out = setTimeout(() => { this.cur.remove(); this.aim.remove(); all.forEach((p, id) => { if (p === this) all.delete(id); }); }, 800) as unknown as number; }
  say(text: string, stay = false) {
    this.q(".htag span").textContent = this.look.say || stay ? text : "";
    if (stay) { clearTimeout(this.aimT); this.stays = true; } else if (this.stays) { this.stays = false; this.aim.classList.remove("on"); }
  }
  /** It points something out to the person: the line stays until they have done it. */
  private stays = false;
  go(b: P, ms: number, bend: boolean) {
    cancelAnimationFrame(this.raf); const a = this.at, from = performance.now();
    const step = (now: number) => { const t = Math.min(1, (now - from) / Math.max(1, ms)); this.put(along(a, b, t, bend && !calm.matches)); if (t < 1) this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  }
  /** A thin line around what it is about to use. */
  frame(r: { x: number; y: number; w: number; h: number }) {
    clearTimeout(this.aimT); Object.assign(this.aim.style, { left: `${r.x - 3}px`, top: `${r.y - 3}px`, width: `${r.w + 6}px`, height: `${r.h + 6}px`, borderRadius: `${Math.min(10, (Math.min(r.w, r.h) + 6) / 2)}px` });
    this.aim.classList.add("on"); this.aimT = setTimeout(() => this.aim.classList.remove("on"), 1100) as unknown as number;
  }
  press() {
    this.cur.classList.add("down"); setTimeout(() => this.cur.classList.remove("down"), 120);
    if (this.aim.classList.contains("on")) { clearTimeout(this.aimT); this.aimT = setTimeout(() => this.aim.classList.remove("on"), 220) as unknown as number; return; }
    const e = make(`<i class="htap"></i>`), move = `translate(${this.at.x}px,${this.at.y}px)`; e.style.setProperty("--hfill", this.look.fill); e.style.setProperty("--hedge", pointerEdge(this.look.fill)); root.insertBefore(e, this.cur);
    e.animate([{ transform: `${move} scale(.35)`, opacity: 0.9 }, { transform: `${move} scale(1)`, opacity: 0 }], { duration: 300, easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" }).onfinish = () => e.remove();
  }
  hold(on: boolean) { this.cur.classList.toggle("down", on); }
  pressed(combo: string) {
    if (!this.look.say) return; clearTimeout(this.keysT); const keys = this.q(".hkeys");
    keys.replaceChildren(...caps(combo, this.look.mac).map((c) => { const k = document.createElement("kbd"); k.textContent = c; return k; }));
    this.keysT = setTimeout(() => keys.replaceChildren(), 900) as unknown as number;
  }
}

/** The sheet Isle draws on. Every stroke is drawn as it would be by hand, one after the other, and stays until it is wiped. */
class Sheet {
  private svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); private next = 0;
  constructor() { this.svg.classList.add("hink"); root.prepend(this.svg); }
  private el(tag: string, to: Element, attr: Record<string, string>) { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v); to.append(e); return e; }
  draw(marks: InkMark[], add: boolean) {
    if (!add) { this.svg.replaceChildren(); this.next = 0; } this.svg.classList.remove("off"); const w = innerWidth, h = innerHeight; let at = Math.max(0, this.next - performance.now());
    for (const m of marks) {
      if (m.kind === "tag") { this.tag(m, w, h); continue; }
      const colour = ink(m.colour, INK), g = this.el("g", this.svg, { style: `--ink:${colour};--iedge:${bright(colour) ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.75)"}` });
      for (const d of strokes(m, w, h)) {
        const pair = ["ie", "il"].map((c) => this.el("path", g, { d, class: c }) as SVGPathElement), len = pair[0]!.getTotalLength(), ms = calm.matches ? 0 : Math.min(520, 120 + len * 0.55);
        for (const p of pair) { p.style.strokeDasharray = `${len + 2}`; p.animate([{ strokeDashoffset: len + 2, opacity: 0 }, { strokeDashoffset: (len + 2) * 0.96, opacity: 1, offset: 0.04 }, { strokeDashoffset: 0, opacity: 1 }], { duration: Math.max(1, ms), delay: at, easing: "cubic-bezier(.45,.1,.3,1)", fill: "both" }); }
        at += ms * 0.86;
      }
      const lines = wrap(m.text ?? ""); if (!lines.length) continue;
      const t = this.el("text", g, { class: "it" }) as SVGTextElement; lines.forEach((l, i) => { const s = this.el("tspan", t, { x: "0", dy: i ? "1.18em" : "0" }); s.textContent = l; });
      const b = t.getBBox(), p = place(m, w, h, b.width, b.height); t.querySelectorAll("tspan").forEach((s) => s.setAttribute("x", String(p.x - b.x))); t.setAttribute("y", String(p.y - b.y));
      t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: at, fill: "both" }); at += 120;
    }
    this.next = performance.now() + at;
  }
  /** A number at the corner of something that can be pressed. All of them at once: nobody wants to wait for a hundred. */
  private tag(m: InkMark, w: number, h: number) {
    const [x, y] = m.at, wide = 11 + (m.text ?? "").length * 7.5, g = this.el("g", this.svg, { class: "itag", transform: `translate(${Math.min(w - wide - 2, Math.max(2, x - 5)).toFixed(1)} ${Math.min(h - 20, Math.max(2, y - 7)).toFixed(1)})` });
    this.el("rect", g, { width: String(wide), height: "18", rx: "6" }); this.el("text", g, { x: String(wide / 2), y: "13" }).textContent = m.text ?? "";
  }
  wipe() { this.svg.classList.add("off"); setTimeout(() => { if (this.svg.classList.contains("off")) this.svg.replaceChildren(); }, 260); this.next = 0; }
}
const INK = "#FF3B30", sheet = new Sheet();

const all = new Map<number, Pointer>();
export function act(e: HandEvent) {
  if (e.t === "ink") { sheet.draw(e.marks, e.add); return; } if (e.t === "wipe") { sheet.wipe(); return; }
  const id = e.id ?? 0; let p = all.get(id);
  if (e.t === "show") { if (!p) all.set(id, (p = new Pointer())); p.show(e.look); return; }
  if (!p) return;
  if (e.t === "rest") p.rest(); else if (e.t === "say") p.say(e.text, e.stay);
  else if (e.t === "go") p.go({ x: e.x, y: e.y }, e.ms, e.how !== "drag"); else if (e.t === "aim") p.frame(e);
  else if (e.t === "press") p.press(); else if (e.t === "down" || e.t === "up") p.hold(e.t === "down");
  else if (e.t === "keys") p.pressed(e.text); else if (e.t === "scroll") p.pressed(e.text === "up" ? "up" : "down");
}
void listenHand(act).then((l) => { l.out.forEach((x) => act({ id: x.id, t: "show", look: x.look })); if (l.ink.length) sheet.draw(l.ink, false); });
(window as unknown as { hand: typeof act }).hand = act; // for the browser, where nobody else tells it anything
