import { bridge } from "../../platform/bridge";
import { glyph } from "../../shell/glyphs";
import { load, save } from "../../shell/store";
import { esc } from "../../shell/ui";
import type { PageCtx } from "../../pages/types";
import type { Size } from "../catalog";
import { register } from "../registry";
import { digitsWidth, paint, Scene, unitWidth } from "./scene";
import { css, degrees, hourAt, hourName, isDay, lightAt, markAt, moodAt, paletteAt, words, type Day } from "./sky";
import { weather } from "./today";
import { colours, onWear, peekSky } from "../../shell/harbour";
import { heightAt, heights, icon, line, range } from "./plain";
import "./weather.css";

// Two faces for the same weather. In the Harbour theme: a small living picture, the harbour in today's light. In every other
// theme: that theme's own card (plain.ts). Point at an hour on the strip, or drag along it, and
// the whole day goes by; let go and it returns to now. Drawn a few times a second while the island is open, else not at all.
type Unit = "c" | "f";
const FAHRENHEIT = /^(?:en-US|en-LR|my)/i;
const unitNow = (): Unit => load<Unit | null>("weather.unit", null) ?? (FAHRENHEIT.test(navigator.language) ? "f" : "c");

register({
  id: "weather",
  mount(el, ctx, size) {
    let sky = !!colours(), off = face(el, ctx, size, sky);
    const un = onWear(() => { if (!!colours() !== sky) { sky = !sky; off(); off = face(el, ctx, size, sky); } });
    return () => { un(); off(); };
  },
});

function face(el: HTMLElement, ctx: PageCtx, size: Size, sky: boolean): () => void {
    el.innerHTML = `<div class="wx ${sky ? "sky" : "plain"}" data-size="${size}">${sky ? `<canvas aria-hidden="true"></canvas>` : `<i class="wx-i"></i><p class="wx-r"></p><div class="wx-c"></div><u class="wx-m1"></u><u class="wx-m2"></u>`}<button type="button" class="wx-t" title="Choose the town" aria-label="Choose the town"><b data-n></b><span data-w></span></button><button type="button" class="wx-d" data-unit>${sky ? "" : `<b class="tnum"></b><i></i>`}</button>
      ${size === "s" ? "" : `<div class="wx-s" role="slider" tabindex="0" aria-label="Hour of the day" aria-valuemin="0" aria-valuemax="23"></div>`}${size === "l" || size === "f" ? `<div class="wx-h tnum" aria-hidden="true"></div><div class="wx-x tnum" aria-hidden="true">${[0, 6, 12, 18].map((h) => `<i style="--h:${h}">${hourName(h, ctx.settings.hour12)}</i>`).join("")}</div>` : ""}<div class="wx-set" hidden></div></div>`;
    const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s), root = q(".wx")!, cv = q<HTMLCanvasElement>("canvas") ?? document.createElement("canvas"), g = cv.getContext("2d", { willReadFrequently: true })!, slide = q(".wx-s"), label = q(".wx-h"), set = q(".wx-set")!;
    const calm = () => ctx.settings.reduceMotion === "on" || (ctx.settings.reduceMotion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    // Whole screen pixels, so the dots stay square: 1.5 points on a sharp screen, 2 on others.
    const dot = devicePixelRatio >= 2 ? 1.5 : 2, big = size === "l" || size === "f", groundPt = big ? 86 : size === "m" ? 34 : 0;
    let scene: Scene | null = null, img: ImageData | null = null, W = 0, H = 0, pick: number | null = null, shown = weather.now(), text = "", from = "", turned = -9, raf = 0, last = 0, clock = 100 + Math.random() * 50, alive = true, unit = unitNow(), said = "", peeking = false, rel: (() => void) | null = null;

    const fit = () => { const w = Math.round(root.clientWidth / dot), h = Math.round(root.clientHeight / dot); if (w < 20 || h < 20) return false; if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; scene = new Scene(w, h, Math.round(groundPt / dot), size === "m" ? 0.53 : size === "s" ? 0.3 : 0, [(size === "s" ? 100 : 170) / dot, (size === "s" ? 42 : 50) / dot]); img = g.createImageData(w, h); } return true; };
    /** What both faces say: place, words, the hour that is shown, and the same for a screen reader. */
    const tell = (d: Day, goal: number, hour: number) => {
      const say = weather.failed() ? "No connection" : words(d, goal, ctx.settings.hour12), n = weather.place()?.name ?? (size === "s" ? "Your town" : "Choose your town"), a = q("[data-n]")!, b = q("[data-w]")!; if (a.textContent !== n) a.textContent = n;
      const l = weather.place() && weather.sample() && !weather.failed() ? "Getting the weather" : say; if (b.textContent !== l) b.textContent = l;
      if (label) { label.textContent = pick === null ? "Now" : hourName(goal, ctx.settings.hour12); label.style.setProperty("--at", ((hour + (sky ? 0.5 : 0)) / 24).toFixed(4)); }
      if (slide) { slide.setAttribute("aria-valuenow", String(Math.floor(goal))); slide.setAttribute("aria-valuetext", `${hourName(goal, ctx.settings.hour12)}, ${text}${unit.toUpperCase()}, ${say}`); }
      const u = q("[data-unit]")!, tip = `${unit === "c" ? "Celsius" : "Fahrenheit"}. Click for ${unit === "c" ? "Fahrenheit" : "Celsius"}`; if (u.title !== tip) { u.title = tip; u.setAttribute("aria-label", `${text}${unit.toUpperCase()}. ${tip}`); }
    };
    let drawn = "", lined: Day | null = null, hs: number[] = [];
    const plain = (dt: number) => {
      const d = weather.day(), now = weather.now(), goal = pick ?? now; shown = calm() || Math.abs(goal - shown) < 0.02 ? goal : shown + (goal - shown) * Math.min(1, dt * 14);
      const x = hourAt(d, goal), day = isDay(d, goal), key = [x.kind, day, x.temp, unit, shown.toFixed(2), d.rise].join(); if (key === drawn && lined === d) return; drawn = key; text = `${degrees(x.temp, unit)}°`;
      if (lined !== d) { lined = d; hs = heights(d); if (size !== "s") q(".wx-c")!.innerHTML = line(d); }
      const pic = icon(x.kind, day), i = q(".wx-i")!; if (i.dataset.k !== pic) { i.dataset.k = pic; i.innerHTML = pic; }
      q(".wx-d b")!.textContent = text; q(".wx-d i")!.textContent = unit.toUpperCase(); q(".wx-r")!.textContent = range(d, unit);
      root.style.setProperty("--at", (shown / 24).toFixed(4)); root.style.setProperty("--up", heightAt(hs, shown).toFixed(4)); tell(d, goal, shown);
    };
    const draw = (dt: number) => {
      if (!sky) { plain(dt); return; }
      if (!fit() || !scene || !img) return; const d = weather.day(), now = weather.now(), goal = pick ?? now, still = calm();
      shown = still ? goal : Math.abs(goal - shown) < 0.02 ? goal : shown + (goal - shown) * Math.min(1, dt * 9); if (!still) clock += dt;
      const hour = pick === null && Math.abs(shown - now) < 0.02 ? now : shown, t = `${degrees(hourAt(d, goal).temp, unit)}°`; if (t !== text) { from = text; text = t; turned = performance.now(); }
      if (pick !== null || peeking) { peeking = pick !== null || Math.abs(shown - now) > 0.02; peekSky(peeking ? hour : null); }
      const mood = moodAt(d, hour), light = lightAt(d, hour), k = still ? 1 : Math.min(1, (performance.now() - turned) / 380), temps = d.hours.map((x) => x.temp), lo = Math.min(...temps), hi = Math.max(...temps), span = Math.max(5, hi - lo), s = (size === "s" ? 1.5 : size === "m" ? 2.1 : 3.4) / dot, pad = 14 / dot;
      scene.draw({
        t: clock, hour, rise: d.rise, set: d.set, mood, light, ground: Math.round(groundPt / dot), calm: still, digits: { text, from, unit: unit.toUpperCase(), k, x: W - (big ? 8 : 6) / dot, y: (big ? 8 : 5) / dot, s },
        strip: slide ? { bars: temps.map((x) => 0.5 + (x - (lo + hi) / 2) / span), wet: d.hours.map((x) => x.wet >= 50), at: hour, now, mark: markAt(d, goal), x: pad, w: W - 2 * pad, y: H - Math.round((big ? 26 : 8) / dot), h: Math.round((big ? 28 : 16) / dot) } : undefined,
      });
      const p = paletteAt(light, mood); paint(scene.px, p, img.data); g.putImageData(img, 0, 0);
      const next = `${css(p[3])}|${css(p[0])}|${css(p[2])}`; if (next !== said) { said = next; root.style.setProperty("--w3", css(p[3])); root.style.setProperty("--w0", css(p[0])); root.style.setProperty("--w2", css(p[2])); }
      tell(d, goal, hour);
      const u = q("[data-unit]")!, w = `${(digitsWidth(text, s) + unitWidth(unit.toUpperCase(), s)) * dot}px`; if (u.style.width !== w) u.style.width = w;
    };
    // Twelve pictures a second is what this look wants; thirty while an hour is being chosen or a number is changing.
    const loop = (ms: number) => {
      if (!alive) return; raf = 0; const quick = pick !== null || Math.abs(shown - (pick ?? weather.now())) > 0.02 || ms - turned < 400, gap = quick ? (sky ? 30 : 16) : sky ? 80 : 1000;
      if (ctx.isOpen() && el.isConnected && ms - last >= gap && !(calm() && !quick && ms - last < 5000)) { draw(Math.min(0.1, (ms - last) / 1000)); last = ms; }
      if (ctx.isOpen()) raf = requestAnimationFrame(loop); else timer = window.setTimeout(wake, 400);
    };
    let timer = 0; const wake = () => { if (!alive) return; if (ctx.isOpen()) { void weather.refresh(); if (!raf) raf = requestAnimationFrame(loop); } else timer = window.setTimeout(wake, 400); };
    const each = window.setInterval(() => { if (ctx.isOpen()) void weather.refresh(); }, 60_000), off = weather.onChange(() => { last = 0; });

    if (slide) {
      const at = (e: PointerEvent) => { const r = slide.getBoundingClientRect(), i = Math.floor(Math.min(0.9999, Math.max(0, (e.clientX - r.left) / r.width)) * 24) + 0.0; if (Math.floor(pick ?? -1) !== i) { pick = i + 0.5; ctx.haptic("tick"); } };
      const leave = () => { pick = null; rel?.(); rel = null; };
      slide.addEventListener("pointerdown", (e) => { slide.setPointerCapture(e.pointerId); rel ??= ctx.hold(); at(e); }); slide.addEventListener("pointermove", at);
      slide.addEventListener("pointerup", (e) => { rel?.(); rel = null; const r = slide.getBoundingClientRect(); if (e.pointerType !== "mouse" || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) leave(); });
      slide.addEventListener("pointerleave", () => { if (!rel) leave(); }); slide.addEventListener("pointercancel", leave); slide.addEventListener("blur", leave);
      slide.addEventListener("keydown", (e) => { const h = Math.floor(pick ?? weather.now()), n = { ArrowLeft: h - 1, ArrowDown: h - 1, ArrowRight: h + 1, ArrowUp: h + 1, Home: 0, End: 23 }[e.key]; if (e.key === "Escape" && pick !== null) { e.stopPropagation(); leave(); } if (n === undefined) return; e.preventDefault(); e.stopPropagation(); pick = Math.min(23, Math.max(0, n)) + 0.5; });
    }
    q("[data-unit]")!.addEventListener("click", () => { if (ctx.preview) return; unit = unit === "c" ? "f" : "c"; save("weather.unit", unit); ctx.haptic("tick"); last = 0; });

    // Choosing the town.
    let free: (() => void) | null = null, turn = 0;
    const close = () => { set.hidden = true; set.innerHTML = ""; free?.(); free = null; turn++; };
    const open = () => {
      if (ctx.preview) return; free ??= ctx.hold(); set.hidden = false; const p = weather.place();
      set.innerHTML = `<div class="wx-f"><input class="stext" placeholder="Your town" aria-label="Your town" maxlength="60" autocomplete="off" spellcheck="false"><button type="button" class="ibtn" data-x aria-label="Close">${glyph("x")}</button></div><div class="wx-l" role="listbox" aria-label="Towns"></div><p>Sends the town you choose to open-meteo.com for the forecast.${p ? ` <button type="button" class="lnk" data-no>Forget ${esc(p.name)}</button>` : ""}</p>`;
      const input = set.querySelector("input")!, list = set.querySelector<HTMLElement>(".wx-l")!; let wait = 0, found: Awaited<ReturnType<typeof bridge.places>> = [];
      const look = async () => { const me = ++turn, n = input.value.trim(); if (n.length < 2) { list.innerHTML = ""; return; } try { found = await bridge.places(n); if (me !== turn) return; list.innerHTML = found.length ? found.slice(0, size === "s" ? 2 : size === "m" ? 2 : 5).map((t, i) => `<button type="button" role="option" data-i="${i}"><b>${esc(t.name)}</b><span>${esc(t.where)}</span></button>`).join("") : `<span class="wx-m">No town with that name</span>`; } catch { if (me === turn) list.innerHTML = `<span class="wx-m">No connection</span>`; } };
      const take = (i: number) => { const t = found[i]; if (!t) return; weather.choose({ name: t.name, lat: t.lat, lon: t.lon }); ctx.haptic("success"); close(); };
      input.addEventListener("input", () => { clearTimeout(wait); wait = window.setTimeout(look, 350); });
      input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") close(); if (e.key === "Enter") { if (found.length) take(0); else void look(); } });
      set.onclick = (e) => { const b = (e.target as Element).closest<HTMLElement>("button"); if (!b) return; if (b.dataset.i !== undefined) take(Number(b.dataset.i)); else if (b.dataset.no !== undefined) { weather.choose(null); close(); } else close(); }; input.focus();
    };
    q(".wx-t")!.addEventListener("click", open);
    fit(); draw(0); wake();
    return () => { alive = false; if (peeking) peekSky(null); cancelAnimationFrame(raf); clearTimeout(timer); clearInterval(each); off(); rel?.(); free?.(); el.innerHTML = ""; };
}
