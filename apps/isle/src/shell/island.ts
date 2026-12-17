// The island: renders the three states, drives the springs, and routes input to the state machine.
// The shape is a full-stage layer revealed through a spring-driven clip-path (compositor-friendly, no layout per frame);
// content is laid out once at its natural size and the clip reveals it. The native window never resizes.

import { notices } from "./notices";
import { bridge, STAGE, type Battery, type Notch } from "../platform/bridge";
import { icons } from "./icons";
import { Machine, type IslandState } from "./machine";
import { FEEL, saveSettings, type Settings } from "./settings";
import { Spring, type SpringSpec } from "./spring";
import type { Page, PageCtx } from "../pages/types";
import { introPage } from "../pages/intro";
import { seg, type Seg } from "./ui";
import { beat } from "./beat";
import { visibleRows, subscribeAgents } from "../widgets/agents/store";
import { hue, mark } from "../widgets/agents/view";

const HEAD_H = 34;
const COMPACT = { w: 250, h: 34 };
const SLIVER = { w: 96, h: 4 };
const EAR = 22, WING = 54, SIDE = 224;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export class Island {
  private wrap = document.createElement("div");
  private root = document.createElement("div");
  private expandBtn = document.createElement("button");
  private expandedOn = false;
  /** The page says whether it has anything more to show when extended (a bare Home does not). */
  private canExpand = true;
  private syncExpandBtn() { const ok = !!this.cur?.page.xl && this.canExpand; this.expandBtn.hidden = !ok; if (!ok && this.expandedOn) this.setExpanded(false); }
  private expandSubs = new Set<(on: boolean) => void>();
  private tabSeg: Seg | null = null;
  private tabItems: { id: string; icon: string; title: string }[] = [];
  private tabKey = "";
  private moreEl = document.createElement("div");
  private glowEl = document.createElement("div");
  /** An app is recording from the microphone (macOS): the closed island glows green while it does. */
  private mic = false;
  private hasHaptics = false;
  private hasBlur = false;
  private lastGlass = "";
  private peek = false;
  private liveArt = "";
  private compactEl = document.createElement("div");
  private shadowEl = document.createElement("div");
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
      goto: (id) => this.goto(id),
      expandable: (on) => { this.canExpand = on; this.syncExpandBtn(); },
      onExpand: (cb) => { this.expandSubs.add(cb); return () => this.expandSubs.delete(cb); },
    };
    this.machine = new Machine(settings, (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); }, (s, from) => this.onState(s, from));
    this.build();
    const pollMic = () => bridge.micActive().then((v) => { if (v !== this.mic) { this.mic = v; this.kick(); } }).catch(() => {});
    setInterval(pollMic, 2500); void pollMic();
    subscribeAgents(() => { if (this.pill() === "agents") this.drawCompact(); });
    bridge.capabilities().then((c) => { this.hasHaptics = c.haptics; this.hasBlur = c.blur; this.applyLook(); }).catch(() => {});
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
    this.wrap.className = "float"; this.shadowEl.className = "ishadow"; this.glowEl.className = "glow"; this.wrap.append(this.shadowEl, this.glowEl, this.root);
    this.stage.append(this.wrap);
    this.root.addEventListener("click", () => this.machine.click());
    this.installSwipe();
    this.root.addEventListener("contextmenu", (e) => { e.preventDefault(); this.machine.openNow(); this.goto("settings"); });
    this.ro.observe(this.sheet);
    this.moreEl.className = "moremenu"; this.moreEl.hidden = true; this.sheet.append(this.moreEl);
    this.sheet.addEventListener("click", () => { this.moreEl.hidden = true; });
    new ResizeObserver(() => { this.fitTabs(); this.fitRight(); }).observe(this.leftCell);
    new ResizeObserver(() => this.fitRight()).observe(this.rightCell);
    this.drawTabs();
  }

  private drawTabs() {
    this.tabItems = this.settings.pages.filter((id) => this.all.has(id)).map((id) => { const p = this.all.get(id)!; return { id, icon: icons[p.icon], title: p.name }; });
    this.tabKey = ""; this.fitTabs();
  }
  /** Show as many page tabs as fit beside the camera. The rest go in a "more" menu, so nothing hides under the notch. */
  private fitTabs() {
    const items = this.tabItems, curId = this.cur?.page.id ?? null;
    const avail = this.shape() === "notch" ? this.leftCell.clientWidth : 0, BTN = 34, GAP = 2;
    let visible = items;
    if (avail > 0) {
      const k = Math.max(1, Math.floor((avail + GAP) / (BTN + GAP)));
      if (items.length > k) {
        visible = items.slice(0, Math.max(1, k - 1));
        const at = curId ? items.findIndex((i) => i.id === curId) : -1;
        if (at >= visible.length) visible = [...visible.slice(0, -1), items[at]!];
      }
    }
    const hidden = items.filter((i) => !visible.includes(i));
    const key = `${visible.map((v) => v.id).join()}|${hidden.length}|${curId}`;
    if (key === this.tabKey) return;
    this.tabKey = key;
    const list = hidden.length ? [...visible, { id: "__more", icon: icons.more, title: "More pages" }] : visible;
    this.tabSeg = seg(list, curId && visible.some((v) => v.id === curId) ? curId : null, (id) => { if (id === "__more") this.toggleMore(hidden); else { this.moreEl.hidden = true; this.goto(id); } }, "tabs");
    this.tabsEl.replaceChildren(this.tabSeg.el);
  }
  private toggleMore(hidden: { id: string; icon: string; title: string }[]) {
    if (!this.moreEl.hidden) { this.moreEl.hidden = true; return; }
    this.moreEl.replaceChildren(...hidden.map((h) => { const b = document.createElement("button"); b.type = "button"; b.innerHTML = `${h.icon}<span>${h.title}</span>`; b.addEventListener("click", (e) => { e.stopPropagation(); this.moreEl.hidden = true; this.goto(h.id); }); return b; }));
    const hd = this.headEl.getBoundingClientRect(), sh = this.sheet.getBoundingClientRect(), k = sh.width / (this.sheet.offsetWidth || 1);
    this.moreEl.style.top = `${(hd.bottom - sh.top) / k + 4}px`; this.moreEl.style.left = `${this.padX()}px`;
    this.moreEl.hidden = false;
  }
  /** The status side must never push the settings button out of the island: drop the battery, then the clock, when short of room. */
  private fitRight() {
    this.battEl.style.display = ""; this.clockEl.style.display = "";
    const over = () => this.rightCell.scrollWidth > this.rightCell.clientWidth + 1;
    if (over()) this.battEl.style.display = "none";
    if (over()) this.clockEl.style.display = "none";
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
    if (this.live.has("timer") && this.settings.timerPill) return "timer";
    if (this.live.has("agents") && this.settings.agentsPill) return "agents";
    return null;
  }
  private refreshPill() {
    this.machine.setLive(this.pill() !== null);
    this.drawCompact();
    this.syncBeat();
    if (this.machine.state !== "open") this.aim("rest", true);
  }
  /** Bars are on screen in the closed pill, or on Home while open: tell the beat sensor so it listens only then. */
  private syncBeat() {
    const open = this.machine.state === "open";
    const on = this.settings.musicBars && this.live.has("music") && (open ? this.cur?.page.id === "home" : this.pill() === "music");
    beat.visible(on);
    if (on) beat.poke();
  }

  /** The logos of the agents that are working or waiting (up to three), in place of a plain dot. */
  private agentMarks(): string {
    const seen = new Set<string>(), out: string[] = [];
    for (const r of visibleRows()) {
      if ((r.state !== "running" && r.state !== "waiting" && r.source !== "proc") || seen.has(r.agent.id)) continue;
      seen.add(r.agent.id);
      out.push(`<span class="pmk${r.state === "waiting" ? " attn" : ""}" style="--h:${hue(r.agent.id)}" title="${r.agent.name}">${mark(r.agent.id, r.agent.name)}</span>`);
      if (out.length === 2) break;
    }
    return out.length ? `<span class="pmks">${out.join("")}</span>` : `<i class="dot run"></i>`;
  }

  private drawCompact() {
    const kind = this.pill(), bars = this.settings.musicBars;
    const art = this.liveArt ? `<img class="cthumb" alt="" src="${this.liveArt}">` : `<span class="cthumb ph"></span>`;
    const eq = `<span class="bars${bars ? " on" : ""}"><s></s><s></s><s></s><s></s></span>`;
    let left = "", right = "";
    if (kind === "music") { left = art; right = bars ? eq : `<span class="cpause"></span>`; }
    else if (kind === "timer") { left = `<span class="cglyph">${icons.timer}</span>`; right = `<span class="tnum clabel">${(this.live.get("timer") ?? "").replace(/</g, "&lt;")}</span>`; }
    else if (kind === "agents") { 
      const rows0 = visibleRows(), act = rows0.filter((r) => r.state === "running" || r.state === "waiting"), rows = act.length ? act : rows0.filter((r) => r.source === "proc"), need = rows.some((r) => r.state === "waiting");
      left = this.agentMarks(); right = `<span class="tnum cnt${need ? " attn" : ""}" title="${(this.live.get("agents") ?? "").replace(/[<"]/g, "")}">${rows.length || ""}</span>`;
    }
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
    this.tabKey = ""; requestAnimationFrame(() => { this.fitTabs(); this.fitRight(); });
  }
  private padX() { return this.shape() !== "pill" ? 24 + Math.round(this.ear()) : 18; }
  private sheetWidth(): number {
    const pg = this.cur?.page, base = (this.expandedOn && pg?.xl ? pg.xl : pg?.width ?? 560) * (this.settings.widthPct / 100);
    const s = this.shape() === "notch" ? 1 : this.settings.scale, room = Math.floor((STAGE.w - 24) / s); // never wider than the window
    // The header (date, tabs, battery, clock, buttons) needs room whatever the page: a wider font needs more.
    const minW = this.settings.face === "pixel" ? 580 : this.settings.face === "mono" ? 548 : 520;
    const pw = Math.min(room, Math.max(minW, Math.round(base) + 2 * this.padX()));
    return this.shape() === "notch" ? Math.min(room, Math.max(pw, this.notch.width + 2 * (SIDE + EAR))) : pw;
  }

  /** Trackpad haptic on Macs; elsewhere nothing (the visual stand-ins in the pages cover it). */
  haptic(kind: "tick" | "snap" | "success") { if (this.hasHaptics && this.settings.haptics) bridge.haptic(kind); }

  /** Tray menu or global shortcut: open if closed, close if open. */
  toggle() { this.machine.toggle(); }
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
    notices.add(text);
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
  /** Step to the next or previous page in tab order. */
  step(dir: 1 | -1) {
    const order = this.settings.pages, i = this.cur ? order.indexOf(this.cur.page.id) : -1;
    const n = i < 0 ? 0 : i + dir;
    if (n < 0 || n >= order.length) return false;
    this.goto(order[n]); this.haptic("tick"); return true;
  }

  /** Slide between pages: a horizontal two-finger trackpad swipe (wheel deltaX), a touch or pen drag, or the arrow keys. */
  private installSwipe() {
    let acc = 0, lock = 0, idle: ReturnType<typeof setTimeout> | undefined;
    this.sheet.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2) return; // vertical scrolling stays vertical
      e.preventDefault();
      clearTimeout(idle); idle = setTimeout(() => { acc = 0; }, 140);
      const now = performance.now(); if (now < lock) return;
      acc += e.deltaX;
      if (Math.abs(acc) > 70) { this.step(acc > 0 ? 1 : -1); acc = 0; lock = now + 420; } // one page per gesture, momentum ignored
    }, { passive: false });
    let x0 = 0, y0 = 0, id = -1;
    this.sheet.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; });
    this.sheet.addEventListener("pointerup", (e) => {
      if (e.pointerId !== id) return; id = -1;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) this.step(dx < 0 ? 1 : -1);
    });
    window.addEventListener("keydown", (e) => {
      if (this.machine.state !== "open" || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return;
      if (e.key === "ArrowRight" && e.altKey) this.step(1); else if (e.key === "ArrowLeft" && e.altKey) this.step(-1);
    });
  }

  goto(id: string, animate = true) {
    const page = this.all.get(id); if (!page || this.cur?.page.id === id) return;
    const order = this.settings.pages, from = this.cur ? order.indexOf(this.cur.page.id) : -1, to = order.indexOf(id);
    const dir = to >= from ? 1 : -1;
    const el = document.createElement("div"); el.className = "page"; el.style.setProperty("--pw", `${page.width}px`);
    this.pagesEl.append(el);
    this.canExpand = true;
    const dispose = page.mount(el, this.ctx);
    const old = this.cur; this.cur = { page, el, dispose };
    this.sheet.style.width = `${this.sheetWidth()}px`;
    if (old) {
      old.dispose(); old.el.classList.add("leaving");
      const fast = !animate || this.motion() === "none", t = fast ? 1 : 340, ease = "cubic-bezier(.22,1,.36,1)", d = 26 * this.settings.speed;
      // transform and opacity only: no filter, so both pages stay on the compositor and the slide never drops a frame
      old.el.animate([{ opacity: 1, transform: "translate3d(0,0,0)" }, { opacity: 0, transform: `translate3d(${-dir * d}px,0,0)` }], { duration: t * 0.7, easing: ease, fill: "forwards" }).finished.then(() => old.el.remove());
      if (!fast) el.animate([{ opacity: 0, transform: `translate3d(${dir * d}px,0,0)` }, { opacity: 1, transform: "translate3d(0,0,0)" }], { duration: t, easing: ease, delay: 40, fill: "backwards" });
    }
    this.tabSeg?.set(this.settings.pages.includes(id) ? id : null);
    this.syncBeat();
    this.syncExpandBtn();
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
  private spec(k: "open" | "close" | "content"): SpringSpec {
    if (this.motion() === "none") return { response: 0.12, damping: 1 };
    const f = FEEL[this.settings.feel][k];
    return { response: f.response / this.settings.speed, damping: k === "open" ? Math.min(1, 1 - this.settings.bounce + 0.02) : f.damping };
  }

  private restSize() {
    if (this.shape() === "notch") { const n = this.notch; return { w: n.width + (this.pill() ? 2 * WING : 0), h: n.height }; }
    if (this.pill()) return { w: COMPACT.w * this.settings.scale, h: COMPACT.h * this.settings.scale };
    if (this.settings.idleState === "sliver") return this.peek ? { w: SLIVER.w * 1.35, h: SLIVER.h + 2 } : SLIVER;
    return { w: 0, h: 0 };
  }

  private radii(w: number, h: number, open: boolean) {
    const rd = this.settings.roundness; // Belay: open bottom 24, closed pill 14, scaled by roundness
    if (this.shape() === "notch") return open ? 24 * rd : Math.min(9, 9 * Math.max(rd, 0));
    return open ? 24 * rd : Math.min(h / 2, 14 * rd);
  }
  /** Concave ear at the top corners. Not drawn over the native blur: the blur view is a plain rectangle, so an ear would show as a second, darker colour. */
  /** Open: the full curl. Closed with the wings showing: a smaller one, so the wings flow into the menu bar like the notch does. */
  private earFor(open: boolean) { return this.shape() === "pill" ? 0 : open ? this.ear() : this.pill() ? Math.min(10, this.ear()) : 0; }
  private ear() { return this.settings.surface === "glass" && this.hasBlur ? 0 : Math.min(26, 20 * this.settings.roundness); }

  private onState(next: IslandState, from: IslandState) {
    this.syncBeat();
    if (next === "open") { this.startClock(); this.root.setAttribute("data-open", ""); if (from !== "open") this.haptic("snap"); }
    else { this.stopClock(); this.root.removeAttribute("data-open"); if (this.expandedOn) { this.expandedOn = false; this.pagesEl.classList.remove("xl"); this.expandBtn.innerHTML = icons.expand; this.expandSubs.forEach((f) => f(false)); this.measure(); } }
    const style = this.motion() === "none" ? "none" : this.settings.openStyle;
    const t = next === "open" ? this.openSize : this.restSize();
    const spec = this.spec(next === "open" ? "open" : "close");
    if (next === "open" && from !== "open" && this.w.value < 20) { this.w.set(Math.max(SLIVER.w, this.w.value)); this.h.set(Math.max(SLIVER.h, this.h.value)); }
    if (style === "grow" || next !== "open" && style !== "none") {
      this.aim(next === "open" ? "open" : "rest", true, spec);
    } else if (style === "none") { // no animation at all: land on the final shape this frame
      this.w.set(t.w); this.h.set(t.h); this.r.set(this.radii(t.w, t.h, next === "open")); this.ea.set(this.earFor(next === "open"));
      this.p.set(next === "open" ? 1 : 0); this.o.set(1); this.dy.set(0);
      this.render(); this.flushNative(true);
      return;
    } else { // fade, drop: shape jumps, opacity (and offset for drop) animate
      this.w.set(t.w); this.h.set(t.h); this.r.set(this.radii(t.w, t.h, next === "open")); this.ea.set(this.earFor(next === "open"));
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
    this.w.to(t.w, s); this.h.to(t.h, s); this.r.to(this.radii(t.w, t.h, which === "open"), s); this.ea.to(this.earFor(which === "open"), s);
    if (motion) this.kick(); else this.kick();
  }

  private rest(initial = false) {
    const t = this.restSize();
    this.w.set(t.w); this.h.set(t.h); this.r.set(this.radii(t.w, t.h, false)); this.ea.set(this.earFor(false)); this.p.set(0); this.o.set(1);
    if (initial) this.render();
  }

  private kick() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } }

  private frame = (now: number) => {
    const dt = (now - this.last) / 1000; this.last = now;
    let moving = false;
    for (const sp of [this.w, this.h, this.r, this.p, this.o, this.dy, this.ea]) moving = sp.step(dt) || moving;
    this.render();
    if (!moving) this.flushNative(true);
    this.raf = moving ? requestAnimationFrame(this.frame) : 0;
  };

  private render() {
    const w = Math.max(0, this.w.value), h = Math.max(0, this.h.value);
    const shape = this.shape();
    const top = shape === "pill" ? 6 : 0;
    const L = (STAGE.w - w) / 2, B = STAGE.h - h - top;
    const r = Math.max(0, this.r.value), rt = shape === "pill" ? r : 0;
    const hidden = w < 1.5 || h < 1.5;
    const sh = shape !== "notch" && !hidden && this.settings.shadow > 0.01;
    this.shadowEl.style.display = sh ? "block" : "none";
    if (sh) { const st = this.shadowEl.style; st.transform = `translate(${L}px,${top}px)`; st.width = `${w}px`; st.height = `${h}px`; st.borderRadius = `${rt}px ${rt}px ${r}px ${r}px`; st.opacity = String(clamp01(this.o.value)); }
    this.root.style.visibility = hidden ? "hidden" : "visible";
    this.drawGlow(L, top, w, h);
    if (shape !== "pill") {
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
    this.nat = { hidden, L, top, w, h, r, inset: shape !== "pill" ? Math.min(this.ea.value, w / 4, h / 2) : 0, pill: shape === "pill" };
    this.flushNative(false);
  }
  /** A soft light under the closed island, only while something is going on (music, a timer, an agent). */
  private drawGlow(L: number, top: number, w: number, h: number) {
    const kind = this.pill(), on = this.settings.glow !== "off" && (kind !== null || this.mic) && this.machine.state !== "open" && w > 1.5 && this.p.value < 0.2;
    const g = this.glowEl.style, cl = this.glowEl.classList;
    cl.toggle("on", on); cl.toggle("beat", on && kind === "music" && this.settings.musicBars); cl.toggle("mic", on && this.mic && kind !== "music");
    if (!on) return;
    g.setProperty("--gk", this.settings.glow === "full" ? "0.6" : "0.28");
    g.setProperty("--gc", this.mic || kind === "agents" ? "var(--live)" : "var(--accent)");
    g.width = `${Math.max(40, w - 28)}px`; g.transform = `translate(${L + 14}px,${top + h - 12}px)`;
  }
  private nat = { hidden: true, L: 0, top: 0, w: 0, h: 0, r: 0, inset: 0, pill: false };
  private lastNat = 0;
  /** Tell the shell where the island is (click-through hit area and the glass blur). At most ~30 times a second while it
   *  moves, and always once when it stops, so the animation is never waiting on IPC. */
  private flushNative(force: boolean) {
    const n = this.nat, now = performance.now();
    if (!force && now - this.lastNat < 32) return;
    const rect = n.hidden ? "" : `${Math.round(n.L)},${n.top},${Math.round(n.w)},${Math.round(n.h)}`;
    if (rect !== this.lastRect) { this.lastRect = rect; this.lastNat = now; bridge.setHitRect(n.hidden ? null : { x: n.L, y: n.top, w: n.w, h: n.h }); }
    if (this.settings.surface === "glass" && this.hasBlur) {
      const g = n.hidden ? "" : `${rect},${Math.round(n.r)},${Math.round(n.inset)},${n.pill}`;
      if (g !== this.lastGlass) { this.lastGlass = g; this.lastNat = now; bridge.glass(n.hidden ? null : { x: n.L + n.inset, y: n.top, w: n.w - 2 * n.inset, h: n.h }, n.r, n.pill); }
    }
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
    const st = this.settings, root = document.documentElement, d = root.style;
    const rgb = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); const n = m ? parseInt(m[1]!, 16) : 0; return `${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255}`; };
    const glass = st.surface === "glass";
    const alpha = glass ? (this.hasBlur ? st.glassTint : Math.max(0.82, st.glassTint)) : 1;
    d.setProperty("--accent", st.accent); d.setProperty("--live", st.live);
    d.setProperty("--ink", st.ink); d.setProperty("--ink2", `rgba(${rgb(st.ink)}, .62)`); d.setProperty("--ink3", `rgba(${rgb(st.ink)}, .48)`);
    d.setProperty("--bg", alpha < 1 ? `rgba(${rgb(st.bgColor)}, ${alpha})` : st.bgColor);
    d.setProperty("--shadow", String(st.shadow));
    d.setProperty("--d", st.density === "compact" ? "0.82" : st.density === "comfortable" ? "1.18" : "1");
    root.dataset.theme = st.theme; root.dataset.glass = glass ? "1" : "0"; root.dataset.face = st.face; root.dataset.upper = st.statusUpper ? "1" : "0";
    if (!glass && this.lastGlass) { this.lastGlass = ""; bridge.glass(null, 0, false); }
    this.syncBeat();
  }
}
