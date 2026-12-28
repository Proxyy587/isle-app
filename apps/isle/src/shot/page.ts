// Beautify: a screenshot gets a background, some room, round corners and a shadow, and an arrow or a box where it matters.
// The look is kept, so the next one is done as soon as it opens.
import { bridge } from "../platform/bridge";
import { clipItems, copyPicture, fullOf } from "../pages/clipboard";
import { toShelf } from "../pages/shelf";
import type { PageCtx } from "../pages/types";
import { glyph } from "../shell/glyphs";
import { load, save } from "../shell/store";
import { esc, holdWhileTyping, seg } from "../shell/ui";
import type { Size } from "../widgets/catalog";
import { register } from "../widgets/registry";
import { colours, draw, finished } from "./draw";
import { BACKS, frame, meant, SHAPES, sound, styledName, type Look, type Mark, type Tool } from "./look";
import { marks, openNewest, openShot, shot } from "./store";
import "./shot.css";

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TOOLS: [Tool, string, string][] = [["arrow", "Arrow", '<path d="M5.5 18.500 18 6M9.500 6H18v8.500"/>'], ["box", "Box", '<rect x="4.500" y="6" width="15" height="12" rx="2.500"/>'], ["pen", "Draw", '<path d="M4 16.500c3-9 6.500-9.500 6.500-5.500s-3 7 0 7 4-8 6.500-8 .500 4.500 3 4.500"/>'], ["text", "Text", '<path d="M5.500 7.500V6h13v1.500M12 6v12M9.500 18h5"/>'], ["hide", "Hide something private", '<path d="M4 12s3-5.500 8-5.500S20 12 20 12s-3 5.500-8 5.500S4 12 4 12zM5 19.500 19 4.500"/>']];
const INKS = ["#ff453a", "#ffd60a", "#0a84ff", "#ffffff", "#111114"], SLIDES: [keyof Look, string, number][] = [["pad", "Space", 25], ["round", "Corners", 100], ["shadow", "Shadow", 100]];
let look: Look | null = null, ink = INKS[0]!; const now = () => (look ??= sound(load<Partial<Look> | null>("shot.look", null)));
const same = (a: string, b: boolean) => `aria-pressed="${b}" title="${esc(a)}" aria-label="${esc(a)}"`;
const base64 = async (b: Blob) => { const u = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error("The picture could not be made")); r.readAsDataURL(b); }); return u.slice(u.indexOf(",") + 1); };
/** Files dropped while the page is there become its picture. */
let drop: ((paths: string[]) => boolean) | null = null;
export const shotDrop = (paths: string[]) => drop?.(paths) ?? false;

function page(el: HTMLElement, ctx: PageCtx): () => void {
  let tool: Tool | null = null, making: Mark | null = null, frameId = 0, had: unknown = null, busy = false; const say = (e: unknown) => ctx.toast(String(e instanceof Error ? e.message : e));
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector<T>(s);
  const build = () => {
    const p = shot.get(); had = p; tool = null; making = null; ctx.expandable(!!p);
    if (!p) { el.innerHTML = `<div class="bt-none">${glyph("wand")}<b>Make a screenshot look good</b><span>Take one, copy a picture or drop one here.</span></div>`; return; }
    el.innerHTML = `<div class="bt"><div class="bt-l"><div class="bt-stage"><canvas></canvas></div>
      <div class="bt-bar">${TOOLS.map(([t, n, d]) => `<button type="button" class="ibtn" data-tool="${t}" ${same(n, false)}>${svg(d)}</button>`).join("")}<span class="bt-inks" hidden>${INKS.map((c) => `<button type="button" data-ink="${c}" style="--c:${c}" ${same("Colour", c === ink)}></button>`).join("")}</span><button type="button" class="ibtn" data-undo title="Undo" aria-label="Undo">${glyph("undo")}</button></div></div>
      <div class="bt-r"><div class="bt-backs">${BACKS.map((b) => { const c = colours(b.id, p.own); return `<button type="button" data-back="${b.id}" ${same(b.name, b.id === now().back)}${c.length ? ` style="--c:${c.length > 1 ? `linear-gradient(135deg, ${c.join(", ")})` : c[0]}"` : ""}></button>`; }).join("")}</div>
      <div class="bt-rows">${SLIDES.map(([k, n, max]) => `<label class="bt-row"><span>${n}</span><input type="range" data-slide="${k}" min="0" max="${max}" value="${now()[k]}" style="--v:${(Number(now()[k]) / max) * 100}%"></label>`).join("")}</div><div data-shape></div>
      <div class="bt-do"><button type="button" class="chip" data-save>Save</button><button type="button" class="chip pri" data-copy>Copy</button></div></div></div>`;
    const s = seg(SHAPES.map(([id, label]) => ({ id, label })), now().shape, (id) => { set({ shape: id }); s.set(id); }, "sm"); q("[data-shape]")!.replaceWith(s.el); paint();
  };
  const set = (d: Partial<Look>) => { look = { ...now(), ...d }; save("shot.look", look); paint(); };
  const paint = () => { cancelAnimationFrame(frameId); frameId = requestAnimationFrame(() => {
    const p = shot.get(), c = q<HTMLCanvasElement>("canvas"), st = q(".bt-stage"); if (!p || !c || !st || !st.clientWidth) return;
    const f = frame(p.w, p.h, now()), k = Math.min((st.clientWidth - 20) / f.W, (st.clientHeight - 20) / f.H), w = f.W * k; draw(c, p, now(), making ? [...marks, making] : marks, w * Math.min(3, devicePixelRatio || 1)); c.style.width = `${w}px`; c.style.height = `${f.H * k}px`;
    st.classList.toggle("clear", now().back === "none"); q<HTMLButtonElement>("[data-undo]")!.disabled = !marks.length;
  }); };
  const pick = (t: Tool | null) => { tool = t; const b = q(".bt")!; if (t) b.dataset.tool = t; else delete b.dataset.tool; el.querySelectorAll<HTMLElement>("[data-tool].ibtn").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.tool === t))); q(".bt-inks")!.hidden = !t || t === "hide"; };
  const undo = () => { if (marks.pop()) paint(); };

  // ---- drawing on the picture
  const at = (e: PointerEvent): [number, number] => { const p = shot.get()!, r = q("canvas")!.getBoundingClientRect(), f = frame(p.w, p.h, now()), in01 = (n: number) => Math.min(1, Math.max(0, n)); return [in01((((e.clientX - r.left) / r.width) * f.W - f.x) / p.w), in01((((e.clientY - r.top) / r.height) * f.H - f.y) / p.h)]; };
  const down = (e: PointerEvent) => {
    if (!tool || e.button || !(e.target instanceof HTMLCanvasElement)) return; e.preventDefault();
    if (tool === "text") return write(e); making = { t: tool, c: ink, p: [at(e)] }; e.target.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => { if (!making) return; if (making.t === "pen") making.p.push(at(e)); else making.p[1] = at(e); paint(); };
  const up = () => { if (!making) return; if (meant(making)) marks.push(making); making = null; paint(); };
  const write = (e: PointerEvent) => {
    q(".bt-stage input")?.blur(); const st = q(".bt-stage")!, r = st.getBoundingClientRect(), i = document.createElement("input"), m: Mark = { t: "text", c: ink, p: [at(e)] }; i.placeholder = "Type, then Return"; i.maxLength = 80; i.setAttribute("aria-label", "Text on the picture");
    i.style.left = `${Math.max(6, Math.min(r.width - 168, e.clientX - r.left))}px`; i.style.top = `${Math.max(6, Math.min(r.height - 32, e.clientY - r.top - 13))}px`; st.append(i); const free = holdWhileTyping(i, ctx.hold); let over = false;
    const end = (keep: boolean) => { if (over) return; over = true; m.s = i.value.trim(); if (keep && meant(m)) marks.push(m); free(); i.remove(); paint(); };
    i.addEventListener("keydown", (k) => { if (k.key === "Enter" || k.key === "Escape") { k.preventDefault(); k.stopPropagation(); end(k.key === "Enter"); } }); i.addEventListener("blur", () => end(true)); setTimeout(() => i.focus());
  };

  const done = async (what: "copy" | "save") => {
    const p = shot.get(); if (!p || busy) return; busy = true; q<HTMLInputElement>(".bt-stage input")?.blur();
    try { const b = finished(p, now(), marks); if (what === "copy") { if (await copyPicture(b)) { ctx.toast("Copied"); ctx.haptic("success"); } else ctx.toast("Could not copy the picture"); } else { toShelf([await bridge.shelf.keep(styledName(p.name), await base64(await b), p.path)]); ctx.toast("Saved, and on your shelf"); } } catch (e) { say(e); } finally { busy = false; }
  };
  const click = (e: Event) => {
    const has = (s: string) => (e.target as HTMLElement).closest<HTMLElement>(s), t = has("button[data-tool]"), k = has("[data-ink]"), b = has("[data-back]");
    if (t) pick(tool === t.dataset.tool ? null : (t.dataset.tool as Tool)); else if (has("[data-undo]")) undo(); else if (has("[data-copy]")) void done("copy"); else if (has("[data-save]")) void done("save");
    else if (k) { ink = k.dataset.ink!; el.querySelectorAll<HTMLElement>("[data-ink]").forEach((x) => x.setAttribute("aria-pressed", String(x === k))); }
    else if (b) { set({ back: b.dataset.back! }); el.querySelectorAll<HTMLElement>("[data-back]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
  };
  const slide = (e: Event) => { const i = e.target as HTMLInputElement, k = i.dataset.slide; if (!k) return; i.style.setProperty("--v", `${(Number(i.value) / Number(i.max)) * 100}%`); set({ [k]: Number(i.value) }); };
  const key = (e: KeyboardEvent) => { if (!ctx.isOpen() || !shot.get() || (e.target as HTMLElement).matches?.("input:not([type=range])")) return; if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") undo(); else if (e.key === "Escape" && tool) pick(null); else return; e.preventDefault(); e.stopImmediatePropagation(); };
  el.addEventListener("click", click); el.addEventListener("input", slide); el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up); window.addEventListener("keydown", key, true);
  if (!ctx.preview) {
    drop = (paths) => { const p = paths.find((x) => /\.(?:png|jpe?g|webp|gif|bmp|heic|tiff?)$/i.test(x)); if (p) void openShot({ path: p }).catch(say); return !!p; };
    const last = !shot.asked() && !shot.newest() ? clipItems().filter((i) => i.img).sort((a, b) => b.at - a.at)[0]?.img : undefined;
    void (last ? openShot({ url: fullOf(last) }) : openNewest()).catch(say);
  }
  const off = shot.on(() => { if (shot.get() !== had) build(); }), offX = ctx.onExpand(paint), see = new ResizeObserver(paint); build(); see.observe(el);
  return () => { off(); offX(); see.disconnect(); drop = null; cancelAnimationFrame(frameId); el.removeEventListener("click", click); el.removeEventListener("input", slide); el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); window.removeEventListener("keydown", key, true); };
}
/** On another screen: the last one, one press from being edited. */
function mini(el: HTMLElement, ctx: PageCtx): () => void {
  el.innerHTML = `<div class="w-top"><span class="w-head">Beautify</span></div><button type="button" class="bt-mini"></button>`; const b = el.querySelector<HTMLElement>(".bt-mini")!;
  const go = () => { const p = shot.get(); b.innerHTML = p ? "" : "Your screenshots"; if (p) { const c = document.createElement("canvas"), f = frame(p.w, p.h, now()), k = Math.min(120 / f.W, 70 / f.H); draw(c, p, now(), marks, f.W * k * 2); c.style.width = `${f.W * k}px`; b.append(c); } };
  b.addEventListener("click", () => { if (!ctx.preview) ctx.goto("w:shot"); }); const off = shot.on(go); go(); return off;
}
register({ id: "shot", mount: (el: HTMLElement, ctx: PageCtx, size: Size) => (size === "f" ? page(el, ctx) : mini(el, ctx)) });
