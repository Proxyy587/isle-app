// What is new, as a poster: a living harbour with the name of the release on it, and the things worth trying below, each
// with the button that does it. It comes once after an update, and Settings > General brings it back.
import { ART, SKY } from "../widgets/harbour/art";
import { Scene, paint } from "../widgets/weather/scene";
import { css, lightAt, paletteAt, type Day, type Mood } from "../widgets/weather/sky";
import { addItem } from "../shell/screens";
import { screens } from "../shell/screenstore";
import { presetPatch } from "../shell/settings";
import { load, save } from "../shell/store";
import { bridge } from "../platform/bridge";
import { showSettingsGroup } from "./settings";
import type { Page, PageCtx } from "./types";

/** The release this poster is about. A new number shows it once to everybody who updates. */
const RELEASE = "2.0.4";
const SEEN = "news.seen";
export const newsDue = () => load<string>(SEEN, "") !== RELEASE;
export const newsSeen = () => save(SEEN, RELEASE);

const place = (ctx: PageCtx, w: string, size: "s" | "m") => {
  const home = screens.visible()[0]!, next = addItem(screens.all(), home.id, w, undefined, size); const had = next === screens.all();
  if (!had) screens.set(next); ctx.goto(home.id); ctx.toast(had ? `Already on ${home.name}` : `Added to ${home.name}`);
};
const settings = (ctx: PageCtx, group: string) => { showSettingsGroup(group); ctx.goto("settings"); };
interface Item { art: string; name: string; text: string; does: string; go(ctx: PageCtx): void }
const ITEMS: Item[] = [
  { art: "share", name: "Share files", text: "Scan with your phone, and files cross at full speed.", does: "Open", go: (c) => c.goto("w:share") },
  { art: "memo", name: "Faster voice", text: "Opens, types and dictates at once, hands-free.", does: "Set up", go: (c) => settings(c, "voice") },
  { art: "focus", name: "Harbour theme", text: "Your notch wears the sky. Every widget redrawn.", does: "Try it", go: (c) => c.update(presetPatch("harbour")) },
  { art: "sun", name: "Weather", text: "Today as a living picture, in °C or °F.", does: "Add it", go: (c) => place(c, "weather", "m") },
  { art: "shelf", name: "Make it yours", text: "Right-click, then drag. The other widgets make room.", does: "Open", go: (c) => c.edit() },
  { art: "agents", name: "For your coding agent", text: "Claude Code, Codex and Cursor can use Isle.", does: "Set up", go: (c) => settings(c, "agents") },
];

const DOT = 2.5, HERO = 160, CALM: Mood = { cloud: 0.1, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.25 }, DAY: Day = { hours: [], rise: 6.5, set: 19, zone: 0 };
export const newsPage: Page = {
  id: "news", name: "What's new", icon: "layout", width: 680, alone: true,
  mount(el, ctx) {
    const still = ctx.settings.reduceMotion === "on" || (ctx.settings.reduceMotion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    el.innerHTML = `<div class="news"><div class="nw-hero"><canvas aria-hidden="true"></canvas><div class="nw-title"><span>New in</span><b>Isle 2</b><p>Now your files cross it too</p></div></div>
      <div class="nw-grid">${ITEMS.map((x, i) => `<button type="button" class="nw" data-do="${i}"><canvas aria-hidden="true"></canvas><span><b>${x.name}</b><small>${x.text}</small><em>${x.does}</em></span></button>`).join("")}</div>
      <div class="nw-foot"><span>Find this again in Settings, General</span><button type="button" class="chip pri" data-close>Done</button></div></div>`;
    const root = el.querySelector<HTMLElement>(".news")!, cv = root.querySelector("canvas")!, W = Math.round(680 / DOT), H = Math.round(HERO / DOT); cv.width = W; cv.height = H;
    const g = cv.getContext("2d")!, img = g.createImageData(W, H), scene = new Scene(W, H, 0, 0.76, [118, 62]), born = performance.now();
    const draw = (ms: number) => { // the afternoon goes by in three seconds, then the evening stays
      const t = (ms - born) / 1000, k = still ? 1 : Math.min(1, Math.max(0, t) / 3), hour = 15 + 4.1 * (1 - (1 - k) ** 3), light = lightAt(DAY, hour), p = paletteAt(light, CALM);
      scene.draw({ t: still ? 0 : t, hour, rise: DAY.rise, set: DAY.set, mood: CALM, light, ground: 0, calm: still }); paint(scene.px, p, img.data); g.putImageData(img, 0, 0);
      if (k < 1 || !inked) { inked = true; p.forEach((c, i) => root.style.setProperty(`--n${i}`, css(c))); root.querySelectorAll<HTMLCanvasElement>(".nw canvas").forEach((c, i) => picture(c, ITEMS[i]!.art, p.map(css))); }
    };
    const picture = (c: HTMLCanvasElement, name: string, ink: string[]) => {
      const pic = name === "sun" ? SKY.sun : ART[name]![0], w = Math.max(...pic.map((r) => r.length)); c.width = w; c.height = pic.length; c.style.width = `${w * 2}px`; c.style.height = `${pic.length * 2}px`; const q = c.getContext("2d")!;
      pic.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const v = r[x]!; if (v === "." || v === " ") continue; q.fillStyle = v === "#" ? ink[0]! : ink[Number(v)]!; q.fillRect(x, y, 1, 1); } });
    };
    let inked = false, raf = 0, last = 0; const loop = (ms: number) => { raf = requestAnimationFrame(loop); if (!ctx.isOpen() || document.hidden || ms - last < (ms - born < 3200 ? 33 : 90)) return; last = ms; draw(ms); };
    draw(performance.now()); if (!still) raf = requestAnimationFrame(loop);

    // It stays for a while so that it is seen, and as long as somebody reads it; nobody there, it folds up and comes back next time.
    let release: (() => void) | null = ctx.hold(); const free = () => { release?.(); release = null; }, t = setTimeout(free, 15_000);
    let met = false; const seen = () => { met = true; newsSeen(); }; el.addEventListener("pointermove", seen, { once: true });
    const close = () => { seen(); free(); ctx.goto(screens.ids()[0]!); };
    // Busy elsewhere, and never came to look: out of the way, and once more another time.
    const outside = bridge.onOutside(() => { if (met) close(); else { free(); ctx.goto(screens.ids()[0]!); } }), key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); } }; window.addEventListener("keydown", key, true);
    el.addEventListener("click", (e) => { const x = e.target as HTMLElement, d = x.closest<HTMLElement>("[data-do]"); if (d) { seen(); ctx.haptic("success"); ITEMS[Number(d.dataset.do)]!.go(ctx); if (ITEMS[Number(d.dataset.do)]!.art === "focus") { d.classList.add("on"); d.querySelector("em")!.textContent = "On"; } } else if (x.closest("[data-close]")) close(); });
    return () => { cancelAnimationFrame(raf); clearTimeout(t); free(); outside(); window.removeEventListener("keydown", key, true); };
  },
};
