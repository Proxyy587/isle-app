// The island: renders the three states, drives the springs, and routes input to the state machine.
// The shape is a full-stage layer revealed through a spring-driven clip-path (compositor-friendly, no layout per frame);
// content is laid out once at its natural size and the clip reveals it. The native window never resizes.

import { bridge, STAGE, type Battery, type Notch } from "../platform/bridge";
import { icons } from "./icons";
import { Machine, type IslandState } from "./machine";
import { FEEL, saveSettings, type Settings } from "./settings";
import { Spring, type SpringSpec } from "./spring";
import type { Page, PageCtx } from "../pages/types";
import { introPage } from "../pages/intro";
import { seg, type Seg } from "./ui";

const HEAD_H = 40;
const COMPACT = { w: 250, h: 34 };
const SLIVER = { w: 96, h: 4 };
const EAR = 14, WING = 64, SIDE = 232;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export class Island {
  private wrap = document.createElement("div");
  private root = document.createElement("div");
  private expandBtn = document.createElement("button");
  private expandedOn = false;
  private expandSubs = new Set<(on: boolean) => void>();
  private tabSeg: Seg | null = null;
  private hasHaptics = false;
  private peek = false;
  private liveArt = "";
  private compactEl = document.createElement("div");
  private sheet = document.createElement("div");
  private pagesEl = document.createElement("div");
  private tabsEl = document.createElement("div");
  private dateEl = document.createElement("span");
  private clockEl = document.createElement("span");
  private battEl = document.createElement("span");
  private machine: Machine;
  private w = new Spring(0); private h = new Spring(0); private r = new Spring(0);
  private p = new Spring(0); private o = new Spring(0); private dy = new Spring(0); private ea = new Spring(0);
  private notch: Notch = { has: false, width: 0, height: 0 };
  private leftCell = document.createElement("div"); private midCell = document.createElement("div"); private rightCell = document.createElement("div"); private headEl = document.createElement("div");
  private raf = 0; private last = 0;
  private cur: { page: Page; el: HTMLElement; dispose: () => void } | null = null;
  private all = new Map<string, Page>();
  private live = new Map<string, string>();
  private openSize = { w: 560, h: 200 };
  private clockTimer = 0;
  private ro = new ResizeObserver(() => this.measure());
  private reduce = matchMedia("(prefers-reduced-motion: reduce)");
  private lastRect = "";
  private pointerInside = false;
  readonly ctx: PageCtx;

  constructor(private stage: HTMLElement, pages: Page[], private settings: Settings, private settingsPage: Page) {
    for (const p of [...pages, settingsPage, introPage]) this.all.set(p.id, p);
    this.ctx = {
      settings, update: (patch) => this.update(patch),
      toast: (t) => this.toast(t), alert: (t) => this.alert(t), hold: () => this.machine.hold(), isOpen: () => this.machine.state === "open",
      live: (src, on, text, art) => this.setLive(src, on, text, art),
      haptic: () => {}, // clicks inside the island never buzz; only opening and alerts do
      expanded: () => this.expandedOn,
      onExpand: (cb) => { this.expandSubs.add(cb); return () => this.expandSubs.delete(cb); },
    };
    this.machine = new Machine(settings, (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); }, (s, from) => this.onState(s, from));
    this.build();
    bridge.capabilities().then((c) => { this.hasHaptics = c.haptics; }).catch(() => {});
    this.applyLook();
    this.goto(this.settings.pages[0] ?? "home", false);
    // The native side measures the notch shortly after placing the window; ask again a few times so a late answer is never missed.
    for (const ms of [0, 400, 1200, 3000]) setTimeout(() => bridge.notch().then((n) => this.setNotch(n)), ms);
    bridge.onNotch((n) => this.setNotch(n));
    bridge.onPointer((pt) => this.onPointer(pt.x, pt.y, pt.inside, !!pt.down));
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (this.expandedOn) this.setExpanded(false); else this.machine.escape(); } });
    this.rest(true);
    if (this.settings.pinned) { this.pinRelease = this.machine.hold(); this.machine.openNow(); }
  }

  // ---- DOM ----
  private build() {
    this.root.className = "island"; this.root.hidden = false;
    this.root.innerHTML = `<div class="edge"></div>`;
    this.compactEl.className = "compact";
    this.sheet.className = "sheet";
    const head = this.headEl; head.className = "head";
    this.dateEl.className = "tnum dim"; this.tabsEl.className = "tabs-host";
    const r = this.rightCell; r.className = "r";
    this.battEl.className = "batt"; this.clockEl.className = "tnum";
    const gear = document.createElement("button"); gear.className = "ibtn"; gear.innerHTML = icons.gear; gear.setAttribute("aria-label", "Settings");
    gear.addEventListener("click", () => this.goto("settings"));
    this.expandBtn.className = "ibtn"; this.expandBtn.innerHTML = icons.expand; this.expandBtn.setAttribute("aria-label", "Expand"); this.expandBtn.title = "Expand";
    this.expandBtn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleExpand(); });
    r.append(this.battEl, this.clockEl, this.expandBtn, gear);
    this.leftCell.className = "l"; this.midCell.className = "c";
    head.append(this.leftCell, this.midCell, r);
    this.layoutHead();
    this.pagesEl.className = "pages"; this.pagesEl.style.marginTop = "6px";
    this.sheet.append(head, this.pagesEl);
    this.root.append(this.compactEl, this.sheet);
    this.wrap.className = "float"; this.wrap.append(this.root);
    this.stage.append(this.wrap);
    this.root.addEventListener("click", () => this.machine.click());
    this.root.addEventListener("contextmenu", (e) => { e.preventDefault(); this.machine.openNow(); this.goto("settings"); });
    this.ro.observe(this.sheet);
    this.drawTabs();
  }

  private drawTabs() {
    const items = this.settings.pages.filter((id) => this.all.has(id)).map((id) => { const p = this.all.get(id)!; return { id, icon: icons[p.icon], title: p.name }; });
    this.tabSeg = seg(items, this.cur && this.settings.pages.includes(this.cur.page.id) ? this.cur.page.id : null, (id) => this.goto(id), "tabs");
    this.tabsEl.replaceChildren(this.tabSeg.el);
  }

  /** Something is happening (a track, a timer, an agent): tell the pill. Text changes re-run "show briefly" for music. */
  private setLive(src: string, on: boolean, text?: string, art?: string) {
    const was = this.live.get(src);
    on ? this.live.set(src, text ?? "") : this.live.delete(src);
    if (src === "music") {
      this.liveArt = on ? art ?? "" : "";
      if (on && was !== text) { this.musicSince = performance.now(); clearTimeout(this.briefTimer); if (this.settings.musicActivity === "brief") this.briefTimer = setTimeout(() => this.refreshPill(), 6200) as unknown as number; }
    }
    this.refreshPill();
  }
  private musicSince = 0; private briefTimer = 0;
  /** What the closed island shows, in priority order: music, a timer, a working agent. null shows nothing. */
  private pill(): "music" | "timer" | "agents" | null {
    const m = this.settings.musicActivity;
    if (this.live.has("music") && m !== "off" && (m === "keep" || performance.now() - this.musicSince < 6000)) return "music";
    if (this.live.has("timer")) return "timer";
    if (this.live.has("agents") && this.settings.agentsPill) return "agents";
    return null;
  }
  private refreshPill() {
    this.machine.setLive(this.pill() !== null);
    this.drawCompact();
    if (this.machine.state !== "open") this.aim("rest", true);
  }

  private drawCompact() {
    const kind = this.pill(), bars = this.settings.musicBars;
    const art = this.liveArt ? `<img class="cthumb" alt="" src="${this.liveArt}">` : `<span class="cthumb ph"></span>`;
    const eq = `<span class="bars${bars ? " on" : ""}"><s></s><s></s><s></s><s></s></span>`;
    let left = "", right = "";
    if (kind === "music") { left = art; right = bars ? eq : `<span class="cpause"></span>`; }
    else if (kind === "timer") { left = `<span class="cglyph">${icons.timer}</span>`; right = `<span class="tnum clabel">${(this.live.get("timer") ?? "").replace(/</g, "&lt;")}</span>`; }
    else if (kind === "agents") { left = `<i class="dot run"></i>`; right = `<span class="tnum clabel">${(this.live.get("agents") ?? "").replace(/</g, "&lt;")}</span>`; }
    this.compactEl.classList.toggle("wings", this.shape() === "notch");
    this.compactEl.innerHTML = left + right;
  }

  // ---- notch layout (docs/isle/architecture.md; mirrors Belay's NotchBand) ----
  private shape(): "notch" | "pill" | "flush" {
    const s = this.settings.shape;
    if (s === "auto") return this.notch.has ? "notch" : "pill";
    if (s === "notch" && !this.notch.has) return "pill";
    return s;
  }
  private setNotch(n: Notch) {
    if (n.has === this.notch.has && n.width === this.notch.width && n.height === this.notch.height) return;
    this.notch = n; this.layoutHead(); this.drawCompact(); this.measure();
    if (this.machine.state === "open") this.aim("open", true); else { const t = this.restSize(); this.w.to(t.w, this.spec("close")); this.h.to(t.h, this.spec("close")); this.r.to(this.radii(t.w, t.h, false), this.spec("close")); this.kick(); }
  }
  /** Hardware notch: tabs left of the camera, status right of it, both inside the notch-height band. Otherwise date, tabs, status. */
  private layoutHead() {
    const notch = this.shape() === "notch";
    this.sheet.classList.toggle("notch-layout", notch);
    if (notch) {
      this.leftCell.replaceChildren(this.tabsEl); this.midCell.style.width = `${this.notch.width}px`;
      this.headEl.style.height = `${this.notch.height}px`;
    } else {
      this.leftCell.replaceChildren(this.dateEl); this.midCell.replaceChildren(this.tabsEl); this.midCell.style.width = "";
      this.headEl.style.height = "";
    }
  }
  private padX() { return this.shape() === "notch" ? 24 : 18; }
  private sheetWidth(): number {
    const pg = this.cur?.page, pw = (this.expandedOn && pg?.xl ? pg.xl : pg?.width ?? 560) + 2 * this.padX();
    return this.shape() === "notch" ? Math.max(pw, this.notch.width + 2 * (SIDE + EAR)) : pw;
  }

  /** Trackpad haptic on Macs; elsewhere nothing (the visual stand-ins in the pages cover it). */
  haptic(kind: "tick" | "snap" | "success") { if (this.hasHaptics && this.settings.haptics) bridge.haptic(kind); }

  toggleExpand() { this.setExpanded(!this.expandedOn); }
  setExpanded(on: boolean) {
    if (on === this.expandedOn) return;
    if (on && !this.cur?.page.xl) return;
    this.expandedOn = on;
    this.expandBtn.innerHTML = on ? icons.collapse : icons.expand; this.expandBtn.title = on ? "Collapse" : "Expand"; this.expandBtn.setAttribute("aria-label", this.expandBtn.title);
    this.pagesEl.classList.toggle("xl", on);
    this.haptic("snap");
    this.expandSubs.forEach((f) => f(on));
    this.measure();
  }

  /** Open immediately (a file drag arrived) and optionally land on a page. */
  reveal(pageId?: string) { this.machine.openNow(); if (pageId) this.goto(pageId); }
  /** No haptics on most PCs, so attention is visual: the island opens, shakes twice (3 px) and toasts (docs/isle/common-and-motion.md). */
  alert(text: string) {
    this.machine.openNow(); this.toast(text);
    this.haptic("success"); setTimeout(() => this.haptic("success"), 160);
    if (this.motion() !== "none") this.root.animate([{ translate: "0 0" }, { translate: "-3px 0" }, { translate: "3px 0" }, { translate: "-3px 0" }, { translate: "3px 0" }, { translate: "0 0" }], { duration: 420, easing: "ease-in-out" });
  }

  /** Launch intro: the island opens small, the name reveals letter by letter (blur to sharp), then it settles to rest. */
  intro() {
    const k = "intro.seen";
    const mode = this.settings.intro;
    if (mode === "never" || (mode === "first-run" && localStorage.getItem(`isle.${k}`))) return;
    try { localStorage.setItem(`isle.${k}`, "1"); } catch { /* ignore */ }
    this.introOn = true;
    this.goto("intro", false);
    this.machine.openNow();
    const release = this.machine.hold();
    setTimeout(() => { release(); this.introOn = false; this.goto(this.settings.pages[0] ?? "home", false); this.machine.escape(); }, 2000);
  }
  private introOn = false;
  private toastEl = document.createElement("div");
  private toastTimer = 0;
  toast(text: string) {
    if (!this.toastEl.isConnected) { this.toastEl.className = "toast"; this.sheet.append(this.toastEl); }
    this.toastEl.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>${text.replace(/</g, "&lt;")}`;
    this.toastEl.classList.remove("show"); void this.toastEl.offsetWidth; this.toastEl.classList.add("show");
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => this.toastEl.classList.remove("show"), 1400) as unknown as number;
  }

  // ---- pages ----
  goto(id: string, animate = true) {
    const page = this.all.get(id); if (!page || this.cur?.page.id === id) return;
    const order = this.settings.pages, from = this.cur ? order.indexOf(this.cur.page.id) : -1, to = order.indexOf(id);
    const dir = to >= from ? 1 : -1;
    const el = document.createElement("div"); el.className = "page"; el.style.setProperty("--pw", `${page.width}px`);
    this.pagesEl.append(el);
    const dispose = page.mount(el, this.ctx);
    const old = this.cur; this.cur = { page, el, dispose };
    this.sheet.style.width = `${this.sheetWidth()}px`;
    if (old) {
      old.dispose(); old.el.classList.add("leaving");
      const fast = !animate || this.motion() === "none";
      const t = fast ? 1 : 260;
      old.el.animate([{ opacity: 1, transform: "none", filter: "blur(0)" }, { opacity: 0, transform: `translateX(${-dir * 10}px)`, filter: "blur(6px)" }], { duration: t, easing: "cubic-bezier(.3,.7,.3,1)", fill: "forwards" }).finished.then(() => old.el.remove());
      if (!fast) el.animate([{ opacity: 0, transform: `translateX(${dir * 10}px)`, filter: "blur(6px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }], { duration: t, easing: "cubic-bezier(.3,.7,.3,1)" });
    }
    this.tabSeg?.set(this.settings.pages.includes(id) ? id : null);
    this.expandBtn.hidden = !page.xl; if (!page.xl && this.expandedOn) this.setExpanded(false);
    this.measure();
  }

  private measure() {
    if (!this.cur) return;
    const pw = this.sheetWidth();
    this.sheet.style.width = `${pw}px`; this.cur.el.style.setProperty("--pw", `${pw - 2 * this.padX()}px`);
    const h = Math.ceil(this.sheet.offsetHeight) || 200;
    const s = this.shape() === "notch" ? 1 : this.settings.scale; // the band must line up with the real camera housing
    this.openSize = { w: pw * s, h: h * s };
    if (this.machine.state === "open") this.aim("open", false);
  }

  // ---- state and motion ----
  private motion(): "full" | "none" {
    const r = this.settings.reduceMotion;
    return r === "on" || (r === "system" && this.reduce.matches) ? "none" : "full";
  }
  private spec(k: "open" | "close" | "content"): SpringSpec { return this.motion() === "none" ? { response: 0.12, damping: 1 } : FEEL[this.settings.feel][k]; }

  private restSize() {
    if (this.shape() === "notch") { const n = this.notch; return { w: n.width + (this.pill() ? 2 * WING : 0), h: n.height }; }
    if (this.pill()) return { w: COMPACT.w * this.settings.scale, h: COMPACT.h * this.settings.scale };
    if (this.settings.idleState === "sliver") return this.peek ? { w: SLIVER.w * 1.35, h: SLIVER.h + 2 } : SLIVER;
    return { w: 0, h: 0 };
  }

  private radii(w: number, h: number, open: boolean) {
    const rd = this.settings.roundness;
    if (this.shape() === "notch") return open ? 12 + rd * 14 : 9; // closed: matches the hardware's own corners
    return open ? 12 + rd * 20 : Math.min(h / 2, 8 + rd * 12);
  }

  private onState(next: IslandState, from: IslandState) {
    if (next === "open") { this.startClock(); this.root.setAttribute("data-open", ""); if (from !== "open") this.haptic("snap"); }
    else { this.stopClock(); this.root.removeAttribute("data-open"); if (this.expandedOn) { this.expandedOn = false; this.pagesEl.classList.remove("xl"); this.expandBtn.innerHTML = icons.expand; this.expandSubs.forEach((f) => f(false)); this.measure(); } }
    const style = this.motion() === "none" ? "none" : this.settings.openStyle;
    const t = next === "open" ? this.openSize : this.restSize();
    const spec = this.spec(next === "open" ? "open" : "close");
    if (next === "open" && from !== "open" && this.w.value < 20) { this.w.set(Math.max(SLIVER.w, this.w.value)); this.h.set(Math.max(SLIVER.h, this.h.value)); }
    if (style === "grow" || next !== "open" && style !== "none") {
      this.aim(next === "open" ? "open" : "rest", true, spec);
    } else if (style === "none") {
      this.aim(next === "open" ? "open" : "rest", true, { response: 0.01, damping: 1 });
    } else { // fade, drop: shape jumps, opacity (and offset for drop) animate
      this.w.set(t.w); this.h.set(t.h); this.r.set(this.radii(t.w, t.h, next === "open")); this.ea.set(next === "open" && this.shape() === "notch" ? EAR : 0);
      if (next === "open") { this.o.set(0); this.dy.set(style === "drop" ? -14 : 0); }
      this.aim(next === "open" ? "open" : "rest", true, spec);
    }
    this.o.to(1, spec); this.dy.to(0, spec);
    this.p.to(next === "open" ? 1 : 0, spec);
    this.kick();
  }

  private aim(which: "open" | "rest", motion: boolean, spec?: SpringSpec) {
    const t = which === "open" ? this.openSize : this.restSize();
    const s = spec ?? this.spec("content");
    this.w.to(t.w, s); this.h.to(t.h, s); this.r.to(this.radii(t.w, t.h, which === "open"), s); this.ea.to(which === "open" && this.shape() === "notch" ? EAR : 0, s);
    if (motion) this.kick(); else this.kick();
  }

  private rest(initial = false) {
    const t = this.restSize();
    this.w.set(t.w); this.h.set(t.h); this.r.set(this.radii(t.w, t.h, false)); this.ea.set(0); this.p.set(0); this.o.set(1);
    if (initial) this.render();
  }

  private kick() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } }

  private frame = (now: number) => {
    const dt = (now - this.last) / 1000; this.last = now;
    let moving = false;
    for (const sp of [this.w, this.h, this.r, this.p, this.o, this.dy, this.ea]) moving = sp.step(dt) || moving;
    this.render();
    this.raf = moving ? requestAnimationFrame(this.frame) : 0;
  };

  private render() {
    const w = Math.max(0, this.w.value), h = Math.max(0, this.h.value);
    const shape = this.shape();
    const top = shape === "pill" ? 6 : 0;
    const L = (STAGE.w - w) / 2, B = STAGE.h - h - top;
    const r = Math.max(0, this.r.value), rt = shape === "pill" ? r : 0;
    const hidden = w < 1.5 || h < 1.5;
    this.wrap.classList.toggle("shadowed", shape !== "notch" && !hidden);
    this.root.style.visibility = hidden ? "hidden" : "visible";
    if (shape === "notch") {
      // Concave "ears" flush with the top edge, as in Belay's NotchShape.
      const e = Math.min(this.ea.value, w / 4, h / 2), b = Math.min(r, (w - 2 * e) / 2, h - e), R = L + w, Bt = h;
      this.root.style.clipPath = `path("M${L} 0 Q${L + e} 0 ${L + e} ${e} L${L + e} ${Bt - b} Q${L + e} ${Bt} ${L + e + b} ${Bt} L${R - e - b} ${Bt} Q${R - e} ${Bt} ${R - e} ${Bt - b} L${R - e} ${e} Q${R - e} 0 ${R} 0 Z")`;
    } else {
      this.root.style.clipPath = `inset(${top}px ${L}px ${B}px ${L}px round ${rt}px ${rt}px ${r}px ${r}px)`;
    }
    this.root.style.opacity = String(clamp01(this.o.value));
    this.root.style.transform = this.dy.value ? `translateY(${this.dy.value}px)` : "";
    const s = shape === "notch" ? 1 : this.settings.scale;
    const open = clamp01((this.p.value - 0.4) / 0.6), comp = 1 - clamp01(this.p.value / 0.35);
    this.sheet.style.opacity = String(open); this.sheet.style.visibility = open < 0.01 ? "hidden" : "visible";
    this.sheet.style.transform = `translateX(-50%) translateY(${top}px) scale(${s})`; this.sheet.style.transformOrigin = "50% 0";
    this.compactEl.style.opacity = String(comp);
    this.compactEl.style.transform = `translateX(-50%) translateY(${top}px) scale(${s})`; this.compactEl.style.transformOrigin = "50% 0";
    this.compactEl.style.width = `${shape === "notch" ? this.notch.width + 2 * WING : COMPACT.w}px`;
    this.compactEl.style.height = `${shape === "notch" ? this.notch.height : COMPACT.h}px`;
    // Tell the shell which part of the window is clickable; the rest passes clicks to the apps below.
    const rect = hidden ? "" : `${Math.round(L)},${top},${Math.round(w)},${Math.round(h)}`;
    if (rect !== this.lastRect) { this.lastRect = rect; bridge.setHitRect(hidden ? null : { x: L, y: top, w, h }); }
  }

  // ---- input ----
  private onPointer(x: number, y: number, inside: boolean, down = false) {
    let hit = false;
    if (inside) {
      const w = Math.max(this.w.value, this.machine.state === "open" ? 0 : 160), h = Math.max(this.h.value, 10);
      const pad = this.machine.state === "open" ? 10 : 0;
      hit = Math.abs(x - STAGE.w / 2) <= w / 2 + pad && y <= h + 6 + pad;
    }
    const near = !hit && this.machine.state !== "open" && !this.pill() && this.shape() !== "notch" && this.settings.idleState === "sliver" && Math.abs(x - STAGE.w / 2) < 150 && y >= 0 && y < 64;
    if (near !== this.peek) { this.peek = near; if (this.machine.state !== "open") this.aim("rest", true, { response: 0.28, damping: 0.8 }); }
    if (hit !== this.pointerInside) { this.pointerInside = hit; this.machine.pointer(hit); }
    if (hit && down && this.machine.state !== "open") this.machine.openNow(); // something is being carried to the island
  }

  // ---- header ----
  private startClock() {
    const tick = () => {
      const d = new Date();
      this.dateEl.textContent = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      this.clockEl.textContent = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: this.settings.hour12 }).toLowerCase();
    };
    tick(); clearInterval(this.clockTimer); this.clockTimer = setInterval(tick, 1000) as unknown as number;
    bridge.battery().then((b) => this.drawBattery(b));
  }
  private stopClock() { clearInterval(this.clockTimer); }
  private drawBattery(b: Battery | null) {
    this.battEl.hidden = !b; if (!b) return;
    this.battEl.className = `batt${b.charging ? " charging" : ""}`;
    this.battEl.innerHTML = `<span class="tnum">${Math.round(b.percent)}%</span><i style="--lvl:${b.percent / 100}"></i>`;
  }

  // ---- settings ----
  private update(patch: Partial<Settings>) {
    Object.assign(this.settings, patch);
    saveSettings(this.settings);
    this.machine.cfg = this.settings;
    if ("pinned" in patch) { this.pinRelease?.(); this.pinRelease = this.settings.pinned ? this.machine.hold() : null; }
    this.applyLook();
    if ("pages" in patch) this.drawTabs();
    this.measure();
    if (this.machine.state !== "open") this.aim("rest", true);
    this.kick();
  }
  private pinRelease: (() => void) | null = null;
  private applyLook() {
    document.documentElement.style.setProperty("--accent", this.settings.accent);
  }
}
