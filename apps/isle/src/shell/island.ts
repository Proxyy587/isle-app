// The island: renders the three states, drives the springs, and routes input to the state machine.
// The shape is a full-stage layer revealed through a spring-driven clip-path (compositor-friendly, no layout per frame);
// content is laid out once at its natural size and the clip reveals it. The native window never resizes.

import { find, loadList, tool, tools } from "../flick/find";
import { openTool } from "../flick/open";
import { wearSky } from "./harbour";
import { speaks } from "../day/store";
import { notices } from "./notices";
import { bridge, STAGE, type Battery, type Notch, type UpdateInfo } from "../platform/bridge";
import { icons } from "./icons";
import { CHECK, markOf, voiceMark } from "./voicemark";
import { load, save } from "./store";
import { Machine, type IslandState } from "./machine";
import { FEEL, saveSettings, type Settings } from "./settings";
import { Spring, type SpringSpec } from "./spring";
import type { Glance, Page, PageCtx } from "../pages/types";
import { introPage } from "../pages/intro";
import { packPage } from "../pages/packs";
import { dock, tabForKey, type Dock } from "./dock";
import { springCurve } from "./spring";
import { DOCK_H, DOCK_GAP, barPlace, layoutMetrics } from "./layout";
import { OPEN_TOOL_EVENT, REMEASURE_EVENT } from "./events";
import { micFix } from "../voice/micfix";
import { glyph, useSystemGlyphs } from "./glyphs";
import { esc } from "./ui";
import { forgetStyles, pageChanged } from "./letgo";
import { firstRow, findScreen, opensAt } from "./screens";
import { screens } from "./screenstore";
import { screenPage, widgetPage } from "../pages/screen";
import { editorPage, editScreen } from "../pages/editor";
import { newsDue, newsPage } from "../pages/news";
import { feedbackPage } from "../pages/feedback";
import { pastePage } from "../pages/paste";
import { entry } from "../widgets/catalog";
import { beat } from "./beat";
import { music } from "./music";
import { Swipe } from "./swipe";
import { moveSel, rank, type Entry } from "./palette";
import { settingsIndex, showSettingsGroup } from "../pages/settings";
import { allWidgets } from "../widgets/registry";
import { riskHtml } from "../widgets/agents/risk";
import type { Press, View } from "../voice/session";
import { glowColours, mask, ring, snapUnit } from "./glow";
import { visibleRows, subscribeAgents, answerAsk } from "../widgets/agents/store";
import { hue, mark } from "../widgets/agents/view";

const HEAD_H = 34;
const COMPACT_H = 34;
/** A screen without a notch: at rest it is a small capsule, which grows a little when the pointer comes near. */
const SLIVER = { w: 92, h: 10 }, NEAR = { w: 132, h: 24 };
const EAR = 22, WING = 56, WING_MAX = 84, /** A notice in words may take more, so that nobody has to guess the end of it. */ WORDS_MAX = 172, SIDE = 150, BELOW_W = 248;
/** Things people do not think of asking, one at a time. */
const TRY = ["play chess until you win", "what is on my screen", "email Priya that I am late", "make a one page resume as a PDF", "set a timer for ten minutes", "add lyrics to this screen", "ask Claude to fix the login page", "find my last invoice"];
/** The words of a voice request, by Settings > Voice > Panel size. */
const VOICE_W = { small: 286, regular: 340, large: 410 };
const ASK_W = 440; // the content of an agent's question when it comes down alone
/** The floating dock hangs this far below the open island (its own height, then the gap). */
type Kind = "glance" | "voice" | "clip" | "share" | "music" | "timer" | "agents";
const DOCK = { h: DOCK_H, gap: DOCK_GAP };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export class Island {
  private wrap = document.createElement("div");
  private root = document.createElement("div");
  private expandBtn = document.createElement("button");
  private sayBtn = document.createElement("button");
  private expandedOn = false;
  /** The page says whether it has anything more to show when extended (a bare Home does not). */
  private canExpand = true;
  private syncExpandBtn() { const ok = !!this.cur?.page.xl && this.canExpand; this.expandBtn.hidden = !ok; if (!ok && this.expandedOn) this.setExpanded(false); }
  private expandSubs = new Set<(on: boolean) => void>();
  private dock: Dock | null = null;
  /** The floating dock: a sibling of the island (the island is clipped to its own shape), so it can hang just below it. */
  private dockWrap = document.createElement("div");
  private glowEl = document.createElement("div");
  /** An app is recording from the microphone: the closed island glows while it does. */
  private mic = false;
  private hasHaptics = false;
  private hasBlur = false;
  /** Windows and Linux: no camera housing, so the island hangs from the top edge and uses the middle itself. */
  private docked = false;
  private lastGlass = "";
  private peek = false;
  private liveArt = "";
  private compactEl = document.createElement("div");
  private shadowEl = document.createElement("div");
  private sheet = document.createElement("div");
  private pagesEl = document.createElement("div");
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
  /** The pages that are not screens: settings, intro, packs, the editor. */
  private all = new Map<string, Page>();
  private live = new Map<string, string>();
  private openSize = { w: 560, h: 200 };
  private clockTimer = 0;
  private ro = new ResizeObserver(() => this.measure());
  private reduce = matchMedia("(prefers-reduced-motion: reduce)");
  private lastRect = "";
  private pointerInside = false;
  /** An app fills this screen and the person wants the island gone then. What needs them still shows. */
  private covered = false; private placed = false;
  setCovered(on: boolean) { if (on === this.covered) return; this.covered = on; if (on) this.machine.pointer(this.pointerInside = false); if (this.machine.state !== "open") this.aim("rest", true); }
  /** A thin line along the visible edge (Settings > Layout > Outline). */
  private edgeEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  private edge = document.createElementNS("http://www.w3.org/2000/svg", "path");
  private installSkip() {
    const swipe = new Swipe();
    this.root.addEventListener("wheel", (e) => {
      if (this.machine.state === "open" || !this.settings.swipeSkip || !music.get()) return;
      e.preventDefault(); this.machine.defer(700);
      const k = e.deltaMode === 1 ? 16 : 1, dir = swipe.move(e.deltaX * k, e.deltaY * k, performance.now());
      if (dir) { music.command(dir > 0 ? "next" : "prev"); this.haptic("tick"); }
    }, { passive: false });
  }
  readonly ctx: PageCtx;

  constructor(private stage: HTMLElement, private settings: Settings, settingsPage: Page) {
    for (const p of [settingsPage, introPage, packPage, editorPage, newsPage, feedbackPage, pastePage]) this.all.set(p.id, p);
    settings.pages = screens.ids(); screens.subscribe(() => this.onScreens());
    this.ctx = {
      settings, update: (patch) => this.update(patch),
      toast: (t) => this.toast(t), glance: (g) => this.glance(g), alert: (t) => this.alert(t), hold: () => this.pageHold(), isOpen: () => this.machine.state === "open",
      live: (src, on, text, art) => this.setLive(src, on, text, art),
      glowPreview: (on) => this.showGlow(on),
      haptic: () => {}, // a click never buzzes, the trackpad has its own; only opening by hover, alerts and swipes do
      expanded: () => this.expandedOn,
      goto: (id) => this.find(id), edit: (id) => this.edit(id),
      expandable: (on) => { this.canExpand = on; this.syncExpandBtn(); },
      onExpand: (cb) => { this.expandSubs.add(cb); return () => this.expandSubs.delete(cb); },
    };
    this.machine = new Machine(settings, (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); }, (s, from) => this.onState(s, from));
    this.build();
    const pollMic = () => bridge.micActive().then((v) => { if (v !== this.mic) { this.mic = v; this.kick(); } }).catch(() => {});
    setInterval(pollMic, 2500); void pollMic();
    subscribeAgents(() => { if (this.pill() === "agents") this.drawCompact(); });
    bridge.capabilities().then((c) => { this.hasHaptics = c.haptics; this.hasBlur = c.blur; if (c.docked !== this.docked) { this.docked = c.docked; this.layoutHead(); this.drawCompact(); this.measure(); this.kick(); } this.applyLook(); }).catch(() => {});
    this.applyLook();
    this.goto(this.start() ?? this.first(), false);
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
    this.dateEl.className = "tnum dim";
    const r = this.rightCell; r.className = "r";
    this.battEl.className = "batt"; this.clockEl.className = "tnum";
    const gear = document.createElement("button"); gear.className = "ibtn"; gear.innerHTML = icons.gear; gear.setAttribute("aria-label", "Settings");
    gear.addEventListener("click", () => this.goto("settings"));
    this.expandBtn.className = "ibtn"; this.expandBtn.innerHTML = icons.expand; this.expandBtn.setAttribute("aria-label", "Expand"); this.expandBtn.title = "Expand";
    this.expandBtn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleExpand(); });
    const say = this.sayBtn; say.type = "button"; say.className = "ibtn fbk"; say.innerHTML = glyph("message"); say.title = "Send feedback"; say.setAttribute("aria-label", "Send feedback");
    say.addEventListener("click", (e) => { e.stopPropagation(); this.goto("feedback"); });
    r.append(this.battEl, this.clockEl, this.expandBtn, gear);
    this.leftCell.className = "l"; this.midCell.className = "c";
    head.append(this.leftCell, this.midCell, r);
    this.layoutHead();
    this.pagesEl.className = "pages"; this.pagesEl.style.marginTop = "2px";
    this.sheet.append(head, this.pagesEl);
    this.root.append(this.compactEl, this.sheet);
    this.wrap.className = "float"; this.shadowEl.className = "ishadow"; this.glowEl.className = "aura"; this.glowEl.innerHTML = "<div><i></i></div>"; this.dockWrap.className = "dockwrap"; this.wrap.append(this.shadowEl, this.glowEl, this.root, this.dockWrap);
    this.stage.append(this.wrap);
    this.compactEl.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("[data-v=mic]")) { e.stopPropagation(); this.onVoice?.("mic"); }
      const n = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act, g = this.glanced; if (n && g?.acts) { e.stopPropagation(); this.endGlance(g.id); g.acts[Number(n)]?.run(); } });
    this.root.addEventListener("click", () => { const g = this.machine.state !== "open" && this.pill() === "glance" ? this.glanced : null; if (g?.press) { this.endGlance(g.id); g.press(); } else if (this.machine.state !== "open" && this.pill() === "clip") { this.endShot(); this.onShot?.(false); } else if (this.machine.state !== "open" && this.pill() === "share") this.reveal("w:share"); else this.machine.click(); });
    this.installSwipe(); this.installSkip();
    this.edgeEl.classList.add("outl"); this.edgeEl.append(this.edge); this.edgeEl.setAttribute("aria-hidden", "true"); this.edgeEl.style.display = "none"; this.root.after(this.edgeEl);
    bridge.onCovered((on) => this.setCovered(on));
    this.installPaletteKeys();
    // Right-click always does the same thing, wherever it lands: open the editor on the screen you are on (the first one from Settings).
    this.root.addEventListener("contextmenu", (e) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return; // keep the normal text menu in fields
      e.preventDefault();
      this.machine.openNow();
      this.edit();
    });
    this.ro.observe(this.sheet);
    window.addEventListener(REMEASURE_EVENT, () => this.measure());
    window.addEventListener("isle:update-reshow", () => { if (this.upLast) this.showUpdate(this.upLast, true); });
    new ResizeObserver(() => this.fitRight()).observe(this.leftCell);
    const fit = new ResizeObserver(() => this.fitRight()); for (const e of [this.rightCell, this.battEl, this.clockEl, this.cmdRow]) fit.observe(e);
    this.drawTabs();
  }

  private drawTabs() {
    const items = screens.visible().map((s) => ({ id: s.id, icon: glyph(s.icon), title: s.name.replace(/[<&>]/g, "") }));
    const curId = this.cur?.page.id ?? null;
    this.dock = dock(items, curId && items.some((i) => i.id === curId) ? curId : null, (id) => this.goto(id));
    this.applySpringCurve(); this.placeDock();
  }
  private cmdRow = document.createElement("div");
  private railEl = document.createElement("div");
  private findBtn = this.makeFind();
  private makeFind() {
    const b = document.createElement("button"), key = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K";
    b.type = "button"; b.className = "cmdk"; b.setAttribute("aria-label", "Search"); b.title = `Search · ${key}`;
    b.innerHTML = `${icons.search}<span>Search</span><kbd>${key}</kbd>`;
    b.addEventListener("click", (e) => { e.stopPropagation(); this.paletteOpen ? this.closePalette() : this.openPalette(); });
    return b;
  }
  /** Command only: where its tabs go on this screen, and how wide the sheet must be for them. */
  private bar() {
    if (this.settings.layout !== "command") return null;
    const notch = this.shape() === "notch", room = Math.floor((STAGE.w - 24) / (notch ? 1 : this.settings.scale)) - 2 * this.padX();
    return barPlace({ notch, names: screens.visible().map((s) => s.name), labels: this.settings.dockLabels, room });
  }
  private get lay() { const m = layoutMetrics(this.settings.layout); return this.cur?.page.alone || this.askOnly ? { ...m, below: 0, rail: 0 } : m; }
  /** One dock, three homes: floating under the island, a row above the page (with search), or a rail on the left. */
  private placeDock() {
    if (!this.dock) return;
    const m = this.lay, el = this.dock.el, bar = this.bar();
    this.cmdRow.remove(); this.railEl.remove(); this.findBtn.remove(); this.midCell.replaceChildren();
    this.sheet.classList.toggle("cmdhead", bar?.at === "head"); el.dataset.labels = bar?.labels ?? this.settings.dockLabels;
    this.sheet.classList.toggle("desk", m.dock === "rail"); this.sheet.classList.toggle("cmd", m.dock === "row");
    el.classList.toggle("inline", m.dock === "row"); el.classList.toggle("rail", m.dock === "rail");
    if (m.dock === "float") { this.dockWrap.replaceChildren(el); this.dockWrap.hidden = false; return; }
    this.dockWrap.replaceChildren(); this.dockWrap.hidden = true;
    if (m.dock === "row") {
      if (bar?.at === "head") { this.midCell.replaceChildren(el); this.rightCell.prepend(this.findBtn); }
      else { this.cmdRow.className = "dockrow"; this.cmdRow.replaceChildren(el, this.findBtn); this.pagesEl.before(this.cmdRow); }
      this.fitRight(); // now, so nothing is ever drawn over anything else, and once more when the sizes are known
      requestAnimationFrame(() => this.fitRight());
    } else {
      this.railEl.className = "rail"; this.railEl.replaceChildren(el); this.pagesEl.before(this.railEl);
    }
  }
  /** The dock's width and highlight move with the same spring as everything else (CSS transitions sampled from the JS spring). */
  private applySpringCurve() {
    const c = springCurve(this.spec("content")), d = document.documentElement.style;
    d.setProperty("--spring", c.css); d.setProperty("--spring-ms", `${c.ms}ms`);
  }
  /** The status side must never push the settings button out of the island: drop the battery, then the clock, when short of room. */
  private fitRight() {
    this.battEl.style.display = ""; this.clockEl.style.display = "";
    // Counted by hand: what sticks out on the left of a cell that is filled from the right is not in its scrollWidth.
    const over = () => { const k = ([...this.rightCell.children] as HTMLElement[]).filter((c) => c.offsetWidth); return k.reduce((a, c) => a + c.offsetWidth, 6 * (k.length - 1)) > this.rightCell.clientWidth + 1; };
    if (this.findBtn.isConnected) { // search says less and less, down to its icon
      const f = this.findBtn, row = f.parentElement === this.cmdRow; f.dataset.say = "all";
      const tight = () => (row ? f.scrollWidth > f.clientWidth + 1 : over()); if (tight()) f.dataset.say = "key"; if (tight()) f.dataset.say = "icon";
    }
    if (over()) this.battEl.style.display = "none";
    if (over()) this.clockEl.style.display = "none";
  }

  /** Something is happening (a track, a timer, an agent): tell the pill. Text changes re-run "show briefly" for music. */
  private setLive(src: string, on: boolean, text?: string, art?: string) {
    const was = this.live.get(src);
    if (!on && was === undefined) return;
    if (on && src !== "voice" && was === (text ?? "") && (src !== "music" || (art ?? "") === this.liveArt)) return; // nothing new to draw
    on ? this.live.set(src, text ?? "") : this.live.delete(src);
    if (src === "agents" && on && was !== text) { // a new or changed agent: show the badge briefly, then tuck it away (waiting stays)
      this.agentsSince = performance.now(); clearTimeout(this.agentsTimer);
      this.agentsTimer = setTimeout(() => this.refreshPill(), 5400) as unknown as number;
    }
    if (src === "music") {
      this.liveArt = on ? art ?? "" : "";
      if (on && was !== text) { this.musicSince = performance.now(); clearTimeout(this.briefTimer); if (this.settings.musicActivity === "brief") this.briefTimer = setTimeout(() => this.refreshPill(), 6200) as unknown as number; }
    }
    this.refreshPill();
  }
  private clipTimer = 0;
  private glanced: Glance | null = null; private glanceT = 0; private stuck: Glance | null = null;
  /** Something changed and is worth a look, not a visit: the closed notch widens and says it, then goes back to what it showed. */
  glance(g: Glance) {
    if (!speaks(g.id, g.tone)) return; // quiet time
    if (g.stay) this.stuck = g;
    if (this.machine.state === "open") { if (g.stay) { clearTimeout(this.glanceT); this.glanced = g; } if (g.loud && g.text) this.toast(g.text, g.ms ?? 1600); return; } // one that stays is there when the island closes
    const same = this.glanced?.id === g.id; this.glanced = g;
    clearTimeout(this.glanceT); if (!g.stay) this.glanceT = setTimeout(() => this.endGlance(g.id), g.ms ?? 1600) as unknown as number;
    if (same && this.pill() === "glance") { this.drawCompact(); this.aim("rest", true); return; } // a key held down: only the number moves
    this.refreshPill();
  }
  endGlance(id?: string) {
    if (this.stuck && (!id || this.stuck.id === id)) this.stuck = null;
    if (!this.glanced || (id && this.glanced.id !== id)) return;
    clearTimeout(this.glanceT); this.glanced = this.stuck; if (this.stuck && this.pill() === "glance") { this.drawCompact(); this.aim("rest", true); } this.refreshPill();
  }
  /** Room beside the camera, one side, as wide as what stands there. Both sides are the same, so the camera stays in the middle. */
  private wing = WING;
  /** The closed island with words below the camera. */
  private fall: { w: number; h: number } | null = null;
  private get below() { const g = this.glanced; return this.pill() === "glance" && !!(g?.label || g?.sub); }
  /** It asks for an answer, so the pointer is there to give one and must not open the island. */
  private get answering() { return this.below && !!this.glanced?.acts?.length && this.machine.state !== "open"; }
  /** The whole closed island where there is no camera to go around. */
  private snug = 120;
  /** Measures what was just drawn, so no word can end up behind the camera and no side is wider than it needs. */
  private fitCompact() {
    if (this.compactEl.classList.contains("below")) { // words go under the camera: about as wide as the closed island, and as tall as they need
      const n = this.closedNotch, notch = this.shape() === "notch", ear = this.earFor(false), w = Math.max(BELOW_W, notch ? n.width + 2 * ear : 0), top = notch ? n.height : 8, e = this.compactEl.style;
      e.setProperty("--ear", `${ear}px`); e.setProperty("--top", `${top}px`); e.width = `${w}px`;
      this.fall = { w, h: (this.compactEl.firstElementChild as HTMLElement).offsetHeight }; return;
    }
    const [l, r] = [...this.compactEl.children].map((c) => (c.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0), ear = this.earFor(false);
    this.wing = Math.min(this.pill() === "glance" ? WORDS_MAX : WING_MAX, Math.max(WING, Math.max(l ?? 0, r ?? 0) + ear + 16));
    this.snug = Math.max(96, (l ?? 0) + (r ?? 0) + 2 * (ear + 13) + 26);
    this.compactEl.style.setProperty("--wing", `${this.wing}px`); this.compactEl.style.setProperty("--ear", `${ear}px`);
  }
  /** A screenshot was copied: the closed notch widens for a moment, with the picture on the left and a check on the right. Copied text never says anything. */
  screenshot(src: string) {
    if (this.machine.state === "open") { this.toast(this.settings.screenshotCopy ? "Screenshot copied" : "Screenshot taken"); return; }
    const stay = Number(this.settings.shotStay) * 1000; if (!stay) return;
    this.setLive("clip", true, src); clearTimeout(this.clipTimer);
    this.clipTimer = setTimeout(() => this.setLive("clip", false), stay) as unknown as number;
  }
  /** Somebody wants the screenshot the notch shows: pressed, or (`over`) the island opened under the pointer while it was there. */
  onShot: ((over: boolean) => void) | null = null;
  private endShot() { clearTimeout(this.clipTimer); this.setLive("clip", false); }
  private musicSince = 0; private briefTimer = 0;
  private agentsSince = 0; private agentsTimer = 0;
  /** What the closed island shows, in priority order: a new screenshot, voice, files on their way, music, a timer, a working agent. */
  private eligible(): Kind[] {
    const out: Kind[] = [], m = this.settings.musicActivity;
    if (this.glanced && !this.glanced.stay && !this.talking) out.push("glance");
    if (this.live.has("clip")) out.push("clip"); // only for a moment, so it goes before everything
    if (this.live.has("voice") && !this.aside) out.push("voice");
    if (this.live.has("share")) out.push("share"); // files on their way, or somebody waiting for a yes
    if (this.glanced?.stay && !this.talking) out.push("glance"); // it waits, so what is over soon goes first
    if (this.live.has("music") && m !== "off" && (m === "keep" || performance.now() - this.musicSince < 6000)) out.push("music");
    if (this.live.has("timer") && this.settings.timerPill) out.push("timer");
    const ag = this.live.get("agents");
    if (ag !== undefined && this.settings.agentsPill && (ag.includes("waiting") || performance.now() - this.agentsSince < 5000)) out.push("agents");
    if (this.live.has("voice") && this.aside) out.push("voice"); // waiting for its name all day long: anything else is of more interest
    return out;
  }
  /** What the closed island shows: one pill, by priority (voice, music, timer, agents). */
  private pill(): Kind | null { return this.eligible()[0] ?? null; }
  private lastKind: string | null = null;
  private refreshPill() {
    const kind = this.pill(), appeared = kind !== null && kind !== this.lastKind;
    this.lastKind = kind;
    this.machine.setLive(kind !== null);
    this.drawCompact();
    // What is new comes out from behind the camera, a little to each side. Nothing swells or bounces.
    if (appeared && this.machine.state !== "open" && this.motion() !== "none") [...this.compactEl.children].forEach((c, i) => c.animate([{ opacity: 0, transform: this.fall ? "translateY(-8px)" : `translateX(${i ? -10 : 10}px)` }, { opacity: 1, transform: "none" }], { duration: 260, delay: 40, fill: "backwards", easing: "cubic-bezier(.2,.8,.2,1)" }));
    this.syncBeat();
    if (this.machine.state !== "open") this.aim("rest", true);
  }
  /** Bars are on screen in the closed pill, or on Home while open: tell the beat sensor so it listens only then. */
  private syncBeat() {
    const open = this.machine.state === "open";
    const on = this.settings.musicBars && this.live.has("music") && (open ? !!this.cur?.el.querySelector(".player") : this.pill() === "music");
    beat.visible(on);
    if (on) beat.poke();
  }

  /** The logos of the agents that are working or waiting (up to three), in place of a plain dot. */
  private agentMarks(): string {
    const seen = new Set<string>(), out: string[] = [];
    for (const r of visibleRows()) {
      if ((r.state !== "running" && r.state !== "waiting") || seen.has(r.agent.id)) continue;
      seen.add(r.agent.id);
      out.push(`<span class="pmk${r.state === "waiting" ? " attn" : ""}" style="--h:${hue(r.agent.id)}" title="${r.agent.name}">${mark(r.agent.id, r.agent.name)}</span>`);
      if (out.length === 2) break;
    }
    return out.length ? `<span class="pmks">${out.join("")}</span>` : `<i class="dot run"></i>`;
  }

  private drawn = "";
  private drawCompact() {
    const kind = this.pill(), bars = this.settings.musicBars;
    const art = this.liveArt ? `<img class="cthumb" alt="" src="${this.liveArt}">` : `<span class="cthumb ph"></span>`;
    const eq = `<span class="bars${bars ? " on" : ""}"><s></s><s></s><s></s><s></s></span>`;
    this.compactEl.classList.toggle("out", !kind);
    if (!kind) { this.compactEl.inert = true; return; } // what was there fades where it stands while the sides close over it
    this.compactEl.classList.toggle("below", this.below); this.compactEl.inert = false;
    if (this.below) {
      const g = this.glanced!, pic = g.image ? `<img class="cthumb" alt="" src="${esc(g.image)}">` : `<span class="cglyph gl${g.tone ? ` ${g.tone}` : ""}">${glyph(g.icon)}</span>`, side = g.value ?? (g.label ? g.sub : "");
      const html = `<div class="cfall"><div class="cline">${pic}<b>${esc(g.label ?? g.sub ?? "")}</b>${side ? `<span class="tnum${g.tone === "warn" ? " warn" : ""}">${esc(side)}</span>` : ""}</div>${g.acts?.length ? `<div class="cacts">${g.acts.map((a, i) => `<button type="button" data-act="${i}">${esc(a.label)}</button>`).join("")}</div>` : ""}</div>`;
      this.compactEl.classList.remove("wings"); if (html !== this.drawn) { this.drawn = html; this.compactEl.innerHTML = html; } this.fitCompact(); return;
    }
    this.fall = null;
    let left = "", right = "";
    if (kind === "glance") {
      const g = this.glanced!, tone = g.tone ? ` ${g.tone}` : "", word = (t?: string) => (t ? `<span class="cword">${esc(t)}</span>` : "");
      // One thing on each side: a picture, else words, else a sign.
      left = g.image ? `<img class="cthumb" alt="" src="${esc(g.image)}">` : word(g.label) || `<span class="cglyph gl${tone}">${glyph(g.icon)}</span>`;
      right = g.value ? `<span class="cval tnum${g.tone === "warn" ? " warn" : ""}">${esc(g.value)}</span>` : word(g.sub);
    }
    else if (kind === "music") { left = art; right = bars ? eq : `<span class="cpause"></span>`; }
    else if (kind === "voice") {
      left = voiceMark(markOf(this.voice)); right = this.micSign("span");
    }
    else if (kind === "clip") { left = `<img class="cthumb cshot" alt="Screenshot" src="${this.live.get("clip")!}">`; right = `<span class="cglyph">${icons.check}</span>`; }
    else if (kind === "share") {
      const [way, n] = (this.live.get("share") ?? "").split(" "); left = `<span class="cglyph">${glyph(way === "out" ? "send" : "receive")}</span>`;
      right = way === "ask" ? `<span class="cword">Accept?</span>` : `<span class="cval tnum">${Number(n)}%</span>`;
    }
    else if (kind === "timer") { left = `<span class="cglyph">${icons.timer}</span>`; right = `<span class="tnum cval">${(this.live.get("timer") ?? "").replace(/</g, "&lt;")}</span>`; }
    else if (kind === "agents") { 
      const rows0 = visibleRows(), act = rows0.filter((r) => r.state === "running" || r.state === "waiting"), rows = act, need = rows.some((r) => r.state === "waiting");
      left = this.agentMarks(); right = `<span class="tnum cnt${need ? " attn" : ""}" title="${(this.live.get("agents") ?? "").replace(/[<"]/g, "")}">${rows.length || ""}</span>`;
    }
    this.compactEl.classList.toggle("wings", this.shape() === "notch");
    const html = `<span class="cside"><span>${left}</span></span><span class="cside"><span>${right}</span></span>`;
    if (html !== this.drawn) { this.drawn = html; this.compactEl.innerHTML = html; }
    this.fitCompact();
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
    this.notch = n; if (this.placed) this.place(); this.layoutHead(); this.drawCompact(); this.measure();
    if (this.machine.state === "open") this.aim("open", true); else { const t = this.restSize(); this.w.to(t.w, this.spec("close")); this.h.to(t.h, this.spec("close")); this.r.to(this.radii(t.w, t.h, false), this.spec("close")); this.kick(); }
  }
  /** Hardware notch: tabs left of the camera, status right of it, both inside the notch-height band. Otherwise date, tabs, status. */
  private layoutHead() {
    const notch = this.shape() === "notch";
    this.sheet.classList.toggle("notch-layout", notch); this.sheet.style.setProperty("--nh", `${this.notch.height}px`);
    this.leftCell.replaceChildren(this.dateEl, this.sayBtn);
    if (notch) { this.midCell.style.width = `${this.notch.width}px`; this.headEl.style.height = `${this.notch.height}px`; }
    else { this.midCell.style.width = ""; this.headEl.style.height = ""; }
    this.placeDock();
    requestAnimationFrame(() => this.fitRight());
  }
  /** Side room inside the body. Away from a pill the top corners curl in by the ear, so the content starts past it: header and page share this edge. */
  private padX() { return this.shape() !== "pill" ? 18 + Math.round(this.ear()) : 18; }
  private sheetWidth(): number {
    if (this.askOnly) { // only as wide as a question needs, and never narrower than the camera housing
      const s = this.shape() === "notch" ? 1 : this.settings.scale, w = (this.asks.length ? ASK_W : VOICE_W[this.settings.voiceSize]) + 2 * this.padX();
      return Math.min(Math.floor((STAGE.w - 24) / s), this.shape() === "notch" ? Math.max(w, this.notch.width + 2 * EAR) : w);
    }
    const pg = this.cur?.page, base = (this.expandedOn && pg?.xl ? pg.xl : pg?.width ?? 560) * (this.settings.widthPct / 100);
    const s = this.shape() === "notch" ? 1 : this.settings.scale, room = Math.floor((STAGE.w - 24) / s); // never wider than the window
    // The header (date, tabs, battery, clock, buttons) needs room whatever the page: a wider font needs more.
    const minW = (this.settings.face === "pixel" ? 500 : this.settings.face === "mono" ? 470 : 440) + (this.shape() === "pill" ? 0 : 2 * Math.round(this.ear()) - 36);
    const bar = this.cur?.page.alone ? 0 : this.bar()?.min ?? 0;
    const pw = Math.min(room, Math.max(minW, bar && bar + 2 * this.padX(), Math.round(base) + 2 * this.padX() + this.lay.rail));
    return this.shape() === "notch" ? Math.min(room, Math.max(pw, this.notch.width + 2 * (SIDE + EAR))) : pw;
  }

  /** Trackpad haptic on Macs; elsewhere nothing (the visual stand-ins in the pages cover it). */
  haptic(kind: "tick" | "snap" | "success") { if (this.hasHaptics && this.settings.haptics) bridge.haptic(kind); }

  /** Tray menu or global shortcut: open if closed, close if open. */
  toggle() { if (this.askOnly && this.machine.state === "open") { this.endAskOnly(); return; } this.machine.toggle(); }
  toggleExpand() { this.setExpanded(!this.expandedOn); }
  setExpanded(on: boolean) {
    if (on === this.expandedOn) return;
    if (on && !this.cur?.page.xl) return;
    this.expandedOn = on;
    this.expandBtn.innerHTML = on ? icons.collapse : icons.expand; this.expandBtn.title = on ? "Collapse" : "Expand"; this.expandBtn.setAttribute("aria-label", this.expandBtn.title);
    this.pagesEl.classList.toggle("xl", on);
    this.expandSubs.forEach((f) => f(on));
    this.measure();
  }

  /** Open immediately (a file drag arrived) and optionally land on a page. */
  /** Holds taken by pages and widgets. They end with the page and when the island closes, so a forgotten one can never keep it open. */
  private pageHolds = new Set<() => void>();
  private pageHold() {
    const rel = this.machine.hold(), end = () => { this.pageHolds.delete(end); rel(); };
    this.pageHolds.add(end); return end;
  }
  private dropPageHolds() { for (const end of [...this.pageHolds]) end(); }

  reveal(pageId?: string) {
    this.machine.openNow(); if (!pageId) return; const [id, w] = pageId.split("#") as [string, string?]; this.find(id);
    // "home#tasks": that widget is what there is to see, and the compact row may not show it. "#*": all of the screen.
    const see = w ?? (entry(id) && !screens.get(id) ? id : ""), s = screens.get(this.cur?.page.id ?? ""); if (see && this.cur?.page.xl && s && (see === "*" ? s.items.length > firstRow(s.items).length : !this.cur.el.querySelector(`[data-w="${see}"]`))) this.setExpanded(true);
  }
  /** No haptics on most PCs, so attention is visual: the island opens, shakes twice (3 px) and toasts (docs/isle/common-and-motion.md). */
  alert(text: string) {
    notices.add(text);
    this.machine.openNow(); this.toast(text);
    this.haptic("success");
    if (this.motion() !== "none") this.root.animate([{ translate: "0 0" }, { translate: "-5px 0" }, { translate: "4px 0" }, { translate: "-3px 0" }, { translate: "1.5px 0" }, { translate: "0 0" }], { duration: 440, easing: "ease-out" });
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
    setTimeout(() => { release(); this.introOn = false; this.goto(this.start() ?? this.first(), false); if (!this.machine.held) this.machine.escape(); }, 2000); // someone may be talking to it already
  }
  private introOn = false;
  private openingT = 0;
  private upEl = document.createElement("div");
  private upHold: (() => void) | null = null;
  private upLast: UpdateInfo | null = null;
  private upBusy = false;
  /** Versions the person said "Later" to in this run: a pop-up is not shown twice for the same one. */
  private upLater = new Set<string>();
  /** Release notes as a short list: lines starting with - or * become bullets, nothing is ever read as markup. */
  private notesHtml(notes: string) {
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const lines = notes.split(/\r?\n/).map((l) => l.replace(/^\s*[-*]\s+/, "").replace(/^#+\s*/, "").trim()).filter(Boolean).slice(0, 12);
    return lines.length ? `<ul class="upnotes">${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";
  }
  /** An update was found, is downloading or is ready. A "minor" one (a patch) is a quiet line at the foot of the island; a "major" one
   *  (a new release line) is a pop-up with the release notes. Either way the island opens once so it is seen. */
  showUpdate(u: UpdateInfo, again = false) {
    this.upLast = u;
    const el = this.upEl;
    if (u.stage === "downloading") { // progress only: update what is already showing, open nothing
      const pct = Math.max(0, Math.min(100, u.percent ?? 0));
      el.querySelectorAll<HTMLElement>("[data-bar]").forEach((b) => { b.style.width = `${pct}%`; });
      el.querySelectorAll<HTMLElement>("[data-pct]").forEach((b) => { b.textContent = `${pct}%`; });
      return;
    }
    if (!again && u.kind === "major" && this.upLater.has(u.version)) return;
    const ready = u.stage === "ready", major = u.kind === "major", v = u.version.replace(/[^0-9A-Za-z.+-]/g, ""), cur = u.current.replace(/[^0-9A-Za-z.+-]/g, "");
    const go = (e: Event) => {
      e.stopPropagation(); if (this.upBusy) return;
      const b = e.currentTarget as HTMLButtonElement; this.upBusy = true; b.disabled = true; b.innerHTML = ready ? "Restarting…" : `Updating <span data-pct>0%</span>`;
      bridge.updateNow().catch(() => { this.upBusy = false; b.disabled = false; b.textContent = "Try again"; this.toast("Update failed"); });
    };
    const later = (e: Event) => { e.stopPropagation(); this.upLater.add(u.version); el.remove(); this.upHold?.(); this.upHold = null; this.measure(); };
    if (major) {
      el.className = "upcard"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", `Isle ${v} is available`);
      el.innerHTML = `<div class="uphead"><span class="updot"></span><div class="uptitle"><b>Isle ${v}</b><span class="dim">${ready ? "Downloaded and ready" : "A new version is available"}${cur ? ` · you have ${cur}` : ""}</span></div></div>
        ${this.notesHtml(u.notes)}<div class="upbarwrap" hidden><i data-bar></i></div>
        <div class="upacts"><button class="chip" data-later>Later</button><button class="chip primary" data-up>${ready ? "Restart to update" : "Update now"}</button></div>`;
      el.querySelector("[data-up]")!.addEventListener("click", (e) => { el.querySelector<HTMLElement>(".upbarwrap")!.hidden = ready; go(e); });
      el.querySelector("[data-later]")!.addEventListener("click", later);
    } else {
      el.className = "upbar"; el.removeAttribute("role"); el.removeAttribute("aria-label");
      el.innerHTML = `<span class="updot"></span><span class="uptxt"><b>Isle ${v}</b> ${ready ? "is ready" : "is available"}</span><button class="chip sm" data-up>${ready ? "Restart" : "Update"}</button><button class="ibtn" data-x aria-label="Later">${icons.x}</button>`;
      el.querySelector("[data-up]")!.addEventListener("click", go);
      el.querySelector("[data-x]")!.addEventListener("click", later);
    }
    this.upBusy = false;
    if (!el.isConnected) this.sheet.append(el);
    this.measure();
    this.upHold?.(); this.upHold = null;
    if (major) { this.endAskOnly(); this.upHold = this.machine.hold(); this.machine.openNow(); return; } // a pop-up stays until it is answered
    if (this.machine.state !== "open") { // an alert shows once, then the island rests again
      this.upHold = this.machine.hold(); this.machine.openNow();
      setTimeout(() => { this.upHold?.(); this.upHold = null; }, 7000);
    }
  }
  private askEl = document.createElement("div");
  private asks: { id: string; tool: string; summary: string; who: string }[] = [];
  private askHold: (() => void) | null = null;
  /** A coding agent wants permission: a bar with Allow and Deny comes up in the island, whatever page is open. The island stays until it is answered. */
  showAsk(a: { id: string; tool: string; summary: string; cwd?: string }) {
    if (!this.asks.some((x) => x.id === a.id)) this.asks.push({ id: a.id, tool: a.tool, summary: a.summary, who: (a.cwd ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "Agent" });
    if (this.machine.state !== "open") { clearTimeout(this.askEndT); this.askOnly = true; this.sheet.classList.add("asking"); }
    this.drawAsk();
    if (!this.askHold) this.askHold = this.machine.hold();
    this.asking = true; this.machine.openNow(); this.asking = false; this.haptic("success");
    if (this.motion() !== "none") this.askEl.animate([{ transform: "translateY(-8px) scale(.96)", opacity: 0 }, { transform: "translateY(0) scale(1.02)", opacity: 1, offset: 0.6 }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.3,1,.4,1)" });
  }
  /** The closed island came down for a question alone: no header, page or dock. If the island was already open, the question joins what is there. */
  private askOnly = false;
  private askEndT = 0;
  private asking = false; // showAsk is the one opening the island right now
  /** Back to the whole island. */
  private endAskOnly() {
    clearTimeout(this.askEndT);
    if (!this.askOnly) return;
    this.askOnly = false; this.sheet.classList.remove("asking");
    if (!this.asks.length) this.askEl.remove();
    if (!this.talking) this.voiceEl.remove();
    this.syncAsk(); this.measure(); this.kick();
  }
  askDone(id: string) { this.asks = this.asks.filter((x) => x.id !== id); this.drawAsk(); }
  private drawAsk() {
    const e = this.askEl, a = this.asks[0];
    if (!a && this.askOnly && !this.talking) { // answered: go straight back up, with the question still in place while it fades
      e.onclick = null; this.askHold?.(); this.askHold = null;
      if (this.machine.held) this.endAskOnly(); else this.machine.escape();
      return;
    }
    if (!a) { e.remove(); this.askHold?.(); this.askHold = null; this.measure(); return; }
    const x = esc; // the command must read exactly as it will run
    e.className = "upbar askbar"; // on every screen, Settings and the editor included: an agent is stopped until it is answered
    e.innerHTML = `<span class="updot"></span><span class="uptxt"><b>${x(a.who)}</b> asks to use <b>${x(a.tool)}</b> ${riskHtml(a.tool)}${a.summary ? `<span class="asum" title="${x(a.summary)}">${x(a.summary)}</span>` : ""}</span>${this.asks.length > 1 ? `<span class="dim">+${this.asks.length - 1} more</span>` : ""}<button class="chip sm pri" data-a="allow">Allow</button><button class="chip sm" data-a="deny">Deny</button>`;
    e.onclick = (ev) => { const b = (ev.target as HTMLElement).closest<HTMLElement>("[data-a]"); if (!b) return; ev.stopPropagation(); const id = a.id; answerAsk(id, b.dataset.a as "allow" | "deny"); this.askDone(id); };
    if (!e.isConnected) this.sheet.append(e);
    this.measure(); setTimeout(() => this.syncAsk(), 0); // after the list below has drawn it
  }
  /** The Agents page already shows the question in its list, with the same buttons: once is enough. */
  private syncAsk() {
    const a = this.asks[0], twice = !!a && !this.askOnly && [...(this.cur?.el.querySelectorAll<HTMLElement>(".shost.solo .agp-list [data-rid]") ?? [])].some((b) => b.dataset.rid === a.id);
    if (this.askEl.hidden !== twice) { this.askEl.hidden = twice; this.measure(); }
  }
  // ---- voice: comes down alone from the closed notch, and joins the bottom of the island when that is open
  private voice: View = { k: "idle", rest: false, dictate: false, handsFree: false, heard: "", say: "", acts: [], ask: null, ok: true, job: false, tell: false, opening: false, open: false, muted: false, waits: false, secret: false, aloud: false, helpers: [], by: "" };
  private voiceEl = document.createElement("div");
  private voiceHold: (() => void) | null = null; private voiceT = 0;
  onVoice: ((a: Press) => void) | null = null;
  /** The microphone's own button: open, or turned off by the person. Nothing while it is closed anyway. */
  private micSign(tag: "span" | "button") {
    const v = this.voice, on = v.open || (v.k === "listening" && !v.opening); if (!on && !v.muted) return "";
    const what = v.muted ? "Turn the microphone on" : "Turn the microphone off", on_ = navigator.platform || navigator.userAgent, key = /Mac|iPhone|iPad/.test(on_) ? "⌃⌥M" : /Win/.test(on_) ? "Ctrl+Alt+M" : "";
    return `<${tag} class="${tag === "button" ? "ibtn " : ""}vmic${v.muted ? " off" : ""}" data-v="mic"${tag === "button" ? ` aria-pressed="${v.muted}"` : ' role="button"'} aria-label="${what}" title="${what}${key ? ` (${key})` : ""}">${v.muted ? icons.micOff : icons.mic}</${tag}>`;
  }
  /** Something to show below the notch. Resting between requests, voice is only an orb beside the camera. */
  /** Turned off by a click, the sign stays in view: a second click on it goes on listening. */
  private get aside() { return this.idling && !(this.voice.muted && !this.settings.voiceWake); }
  private get idling() { const v = this.voice; return v.rest && (v.waits || v.muted); }
  private get talking() { return this.voice.k !== "idle" && !this.voice.rest; }
  setVoice(v: View) {
    const was = this.voice, shown = this.talking; this.voice = v;
    if ((was.k === "idle") !== (v.k === "idle")) this.setLive("voice", v.k !== "idle", v.k);
    if (!this.talking) {
      if (this.mutedBar()) { this.voiceHold?.(); this.voiceHold = null; this.refreshPill(); this.kick(); return; }
      if (was.muted !== v.muted || was.waits !== v.waits || (was.rest !== v.rest && !shown)) this.refreshPill();
      if (!shown) { if (this.voiceEl.isConnected && !this.askOnly) { this.voiceEl.remove(); this.measure(); } if (was.k !== v.k) this.kick(); return; }
      const drop = () => { this.voiceHold?.(); this.voiceHold = null; };
      if (this.askOnly && !this.asks.length) { drop(); if (this.machine.held) this.endAskOnly(); else this.machine.escape(); this.kick(); return; } // straight back up, with the words still there while they fade
      this.voiceEl.remove(); this.measure(); this.kick(); clearTimeout(this.voiceT); this.voiceT = setTimeout(drop, this.askOnly ? 0 : 1800) as unknown as number; // what changed stays in view a moment
      return;
    }
    clearTimeout(this.voiceT);
    if (this.machine.state !== "open") { clearTimeout(this.askEndT); this.askOnly = true; this.sheet.classList.add("asking"); }
    this.drawVoice();
    if (!this.voiceHold) this.voiceHold = this.machine.hold();
    if (this.machine.state !== "open") { this.asking = true; this.machine.openNow(); this.asking = false; this.haptic("tick"); }
    if (was.open !== v.open || was.muted !== v.muted) this.drawCompact();
    if (was.k !== v.k) { this.drawCompact(); if (v.k === "confirm") this.haptic("success"); this.kick(); }
  }
  /** In the island somebody opened by hand: one line with the button that turns the microphone on again. It never holds the island open. */
  private mutedBar(): boolean {
    const v = this.voice; if (!(v.muted && v.rest && v.k !== "idle" && this.machine.state === "open" && !this.askOnly)) return false; this.drawVoice(); return true;
  }
  /** Mic level 0..1 while listening: the light and the orb follow it. */
  setVoiceLevel(l: number) { this.wrap.style.setProperty("--lv", l.toFixed(2)); }
  private hintT = 0; private hintFor = "";
  private drawVoice() {
    const v = this.voice, e = this.voiceEl;
    if (!e.firstChild) { // built once: only the words change while someone is speaking
      e.className = "voicebar"; for (const t of ["mouseenter", "mouseleave"]) e.addEventListener(t, () => { if (e.classList.contains("mini")) requestAnimationFrame(() => this.measure()); }); e.setAttribute("role", "status"); e.setAttribute("aria-live", "polite");
      e.innerHTML = `${voiceMark()}<span class="vdots" aria-hidden="true"></span><div class="vmain"><p class="vheard"></p><p class="vsay"></p><div class="vacts"></div><div class="vcrew"></div><div class="vask"><span></span><div><button class="chip sm" data-v="no"></button><button class="chip sm pri" data-v="yes"></button></div></div><button class="chip sm vfix" data-v="fix"></button><p class="vhint"></p></div><span class="vend"><span class="vmicw"></span><button class="ibtn" data-v="stop" aria-label="Stop" title="Stop (Esc)">${icons.x}</button></span>`;
      e.addEventListener("click", (ev) => { const b = (ev.target as HTMLElement).closest<HTMLElement>("[data-v]"); if (!b) return; ev.stopPropagation(); const own = b.dataset.v === "fix" && !b.dataset.mic; this.onVoice?.(own ? "stop" : b.dataset.v === "fix" ? "allow" : (b.dataset.v as Press)); if (own) { showSettingsGroup("voice"); this.reveal("settings"); } });
    }
    const q = (c: string) => e.querySelector<HTMLElement>(c)!, put = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; el.hidden = !t; };
    e.dataset.k = v.k; e.dataset.size = this.settings.voiceSize; e.classList.toggle("bad", !v.ok); q(".vm").dataset.m = markOf(v);
    const mic = this.micSign("button"), slot = q(".vmicw"); if (slot.dataset.h !== mic) { slot.dataset.h = mic; slot.innerHTML = mic; }
    // At work in another app it keeps to the notch itself, so it never covers what it is working on. Pointing at it shows more.
    e.classList.toggle("mini", v.job && !v.ask && !v.tell && v.ok && (v.k === "thinking" || v.k === "working"));
    // What was said. While it listens on after an answer, the answer stays until the next words arrive.
    const empty = v.k === "listening" && !v.heard && !v.say && !v.acts.length && !v.ask, wait = v.muted && v.rest ? "The microphone is off" : empty ? (v.opening ? "Opening the microphone" : v.dictate ? "Say it, and Isle types it" : "Listening") : v.k === "thinking" && !v.heard ? "One moment" : "";
    const heard = q(".vheard"); put(heard, v.by ? (v.heard ? `${v.by}: ${v.heard}` : v.by) : v.heard || wait); heard.classList.toggle("ph", !v.heard && !v.by); heard.scrollTop = heard.scrollHeight;
    const settings = !v.ok && /[.]?\s*(?:See|in) Settings, Voice$/.test(v.say), say = q(".vsay"); put(say, settings ? v.say.replace(/[.]?\s*See Settings, Voice$/, "").replace(/,? (?:or )?(?:pick (?:another )?one|pick another one) in Settings, Voice$/i, "") : v.say); say.scrollTop = say.scrollHeight; const fix = v.ok || v.k !== "done" ? null : micFix(v.say), fixB = q(".vfix"); fixB.dataset.mic = fix?.page ?? ""; put(fixB, fix?.button ?? (settings ? "Open settings" : ""));
    // Once there is an answer in words, a list of what went well only repeats it.
    const list = v.ask || (v.say && (v.k === "done" || v.k === "listening")) ? [] : v.acts.filter((a) => a.text !== v.say).slice(-3);
    const acts = q(".vacts"), html = list.map((a) => `<span class="vact ${a.state}"><i>${a.state === "ok" ? CHECK : ""}</i><span>${esc(a.text)}</span></span>`).join(""); if (acts.dataset.h !== html) { acts.dataset.h = html; acts.innerHTML = html; } acts.hidden = !html;
    // Helpers: a dot each beside the camera, and a line each when it is open. Only what changed is touched, so nothing flickers.
    const crew = q(".vcrew"), dots = q(".vdots"), ids = v.helpers.map((h) => h.id).join();
    if (crew.dataset.ids !== ids) { crew.dataset.ids = ids; dots.innerHTML = v.helpers.map((h) => `<i style="--c:${h.colour}"></i>`).join(""); crew.innerHTML = v.helpers.map((h) => `<div class="vh" style="--c:${h.colour}"><i>${CHECK}</i><b>${esc(h.name)}</b><span></span><button class="ibtn" data-v="stop:${h.id}" aria-label="Stop ${esc(h.name)}" title="Stop ${esc(h.name)}">${icons.x}</button></div>`).join(""); }
    v.helpers.forEach((h, i) => { for (const x of [dots.children[i], crew.children[i]] as HTMLElement[]) x.dataset.s = h.state; const t = crew.children[i]!.querySelector("span")!; if (t.textContent !== h.text) t.textContent = h.text; });
    crew.hidden = !v.helpers.length || !!v.ask; dots.hidden = !v.helpers.length; e.classList.toggle("crew", !!v.helpers.length && v.job && !v.ask);
    const ask = q(".vask"); ask.hidden = !v.ask; if (v.ask) { put(ask.children[0] as HTMLElement, v.ask.text); const [no, yes] = ask.querySelectorAll("button"); put(no!, v.ask.no); put(yes!, v.ask.yes); }
    this.voiceHint(v, empty);
    if (!e.isConnected) this.sheet.append(e);
    this.measure();
  }
  /** One quiet line for what is easy to miss: what to say, that speaking interrupts, that a yes is enough. */
  private voiceHint(v: View, empty: boolean) {
    const el = this.voiceEl.querySelector<HTMLElement>(".vhint")!, cut = v.aloud && v.open && v.k === "done", kind = v.secret ? "secret" : v.ask && v.k === "confirm" && v.open ? `ask:${v.ask.text}` : empty && !v.dictate && !v.opening ? "try" : cut ? "cut" : "";
    if (kind === this.hintFor) return; this.hintFor = kind; clearTimeout(this.hintT); const show = (t: string) => { el.textContent = t; el.hidden = !t; };
    show(kind.startsWith("ask:") ? "Say yes or no, or what to change" : kind === "secret" ? "Letter by letter or in words. “Capital” makes a letter big; “show it”, “start over” and “cancel” work too. Heard on this computer only, and no AI model gets it" : "");
    if (kind === "try") this.hintT = setTimeout(() => { const i = load("voice.tried", 0); save("voice.tried", (i + 1) % TRY.length); show(`Try “${TRY[i % TRY.length]}”`); this.measure(); this.kick(); }, 1600) as unknown as number;
    const told = kind === "cut" ? load("voice.told", 0) : 9; if (told < 5) { save("voice.told", told + 1); show("Just speak to interrupt"); }
  }
  private lastScreen = "";
  /** The screen in front, or the last one that was (Settings and the editor are not screens). */
  /** The page in view, a dialog included. */
  pageId(): string { return this.cur?.page.id ?? ""; }
  screenId(): string { const id = this.cur?.page.id ?? ""; if (screens.get(id)) this.lastScreen = id; return screens.get(this.lastScreen) ? this.lastScreen : screens.ids()[0]!; }
  /** Escape or a voice command closes the island. */
  close() { this.machine.escape(); }
  // ---- command palette: Cmd/Ctrl+K searches pages, tools and settings ----
  private palEl = document.createElement("div");
  private palHold: (() => void) | null = null;
  private palSel = 0; private palList: Entry[] = [];
  get paletteOpen() { return this.palEl.isConnected; }
  private paletteEntries(): Entry[] {
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), out: Entry[] = [];
    screens.visible().forEach((s, i) => out.push({ id: `page:${s.id}`, label: s.name, kind: "page", hint: i < 9 ? `${mac ? "⌥" : "Alt+"}${i + 1}` : "" }));
    out.push({ id: "page:edit", label: "Edit screens", kind: "page", keywords: ["widgets", "layout", "customise", "customize", "add"] });
    out.push({ id: "page:feedback", label: "Send feedback", kind: "page", keywords: ["bug", "problem", "idea", "report", "contact", "help"] });
    out.push({ id: "page:settings", label: "Settings", kind: "page", keywords: ["preferences", "options"] });
    for (const w of allWidgets()) if (!w.auto) out.push({ id: `tool:${w.id}`, label: w.name, kind: "tool", hint: findScreen(screens.all(), w.id)?.name ?? "Widget", keywords: w.words });
    for (const x of settingsIndex()) out.push({ id: `set:${x.group}:${x.label}`, label: x.label, kind: "setting", hint: x.groupName === x.label ? "Settings" : x.groupName });
    return out;
  }
  openPalette() {
    this.endAskOnly();
    if (this.paletteOpen || this.machine.state !== "open") return;
    const entries = this.paletteEntries();
    this.palEl.className = "palette"; this.palEl.setAttribute("role", "dialog"); this.palEl.setAttribute("aria-label", "Search Isle");
    this.palEl.innerHTML = `<label class="pal-in"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg><input type="text" placeholder="Search screens, widgets and settings" spellcheck="false" autocomplete="off" aria-label="Search"><kbd>esc</kbd></label><div class="pal-list" role="listbox"></div>`;
    const input = this.palEl.querySelector("input")!, list = this.palEl.querySelector<HTMLElement>(".pal-list")!;
    const draw = () => {
      const more = input.value.trim().length > 2 ? find(tools(), input.value, 3).map((t): Entry => ({ id: `flick:${t.id}`, label: t.name, kind: "tool", hint: "Flick" })) : [];
      this.palList = [...rank(entries, input.value, 7 - more.length), ...more]; this.palSel = Math.min(this.palSel, Math.max(0, this.palList.length - 1));
      list.innerHTML = this.palList.length ? this.palList.map((e, i) => `<button type="button" role="option" data-i="${i}" aria-selected="${i === this.palSel}"><span class="pk ${e.kind}"></span><b>${e.label.replace(/[<&]/g, "")}</b>${e.hint ? `<span class="dim">${e.hint.replace(/[<&]/g, "")}</span>` : ""}</button>`).join("") : `<div class="pal-none dim">Nothing matches</div>`;
    };
    input.addEventListener("input", () => { this.palSel = 0; draw(); });
    list.addEventListener("click", (e) => { e.stopPropagation(); const b = (e.target as HTMLElement).closest<HTMLElement>("[data-i]"); if (b) this.runPalette(this.palList[Number(b.dataset.i)]); });
    list.addEventListener("pointermove", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-i]"); if (b && Number(b.dataset.i) !== this.palSel) { this.palSel = Number(b.dataset.i); list.querySelectorAll("[data-i]").forEach((x, i) => x.setAttribute("aria-selected", String(i === this.palSel))); } });
    this.palEl.addEventListener("click", (e) => e.stopPropagation());
    this.palHold = this.machine.hold(); this.palSel = 0; draw(); void loadList().then(() => { if (this.paletteOpen && input.value) draw(); });
    this.pagesEl.hidden = true; this.pagesEl.after(this.palEl);
    this.measure(); input.focus();
  }
  closePalette() {
    if (!this.paletteOpen) return;
    this.palEl.remove(); this.pagesEl.hidden = false; this.measure();
    // Keyboard use: the pointer may be elsewhere, so the island stays a few seconds after the search instead of closing under you.
    const rel = this.palHold; this.palHold = null; if (rel) setTimeout(rel, 6000);
  }
  private runPalette(e?: Entry) {
    if (!e) return;
    this.closePalette();
    const [kind, a, b] = e.id.split(":") as [string, string, string];
    if (kind === "page") a === "edit" ? this.edit() : this.goto(a);
    else if (kind === "tool") this.openWidget(a);
    else if (kind === "flick") { const t = tool(a); if (t) void openTool(t, this.ctx); }
    else if (kind === "set") { showSettingsGroup(a); this.goto("settings"); void b; }
  }
  /** Keys for the palette, in the capture phase so Escape closes only the palette and arrows never reach the page behind it. */
  private installPaletteKeys() {
    window.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k" && this.machine.state === "open") { e.preventDefault(); e.stopPropagation(); this.paletteOpen ? this.closePalette() : this.openPalette(); return; }
      if (!this.paletteOpen) return;
      const list = this.palEl.querySelector<HTMLElement>(".pal-list")!;
      const paint = () => { list.querySelectorAll("[data-i]").forEach((x, i) => { x.setAttribute("aria-selected", String(i === this.palSel)); if (i === this.palSel) (x as HTMLElement).scrollIntoView({ block: "nearest" }); }); };
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.closePalette(); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); this.palSel = moveSel(this.palSel, e.key === "ArrowDown" ? 1 : -1, this.palList.length); paint(); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); this.runPalette(this.palList[this.palSel]); }
    }, true);
  }
  private toastEl = document.createElement("div");
  private toastTimer = 0;
  toast(text: string, ms = 1400) {
    if (!this.toastEl.isConnected) { this.toastEl.className = "toast"; this.sheet.append(this.toastEl); }
    this.toastEl.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>${text.replace(/</g, "&lt;")}`;
    this.toastEl.classList.remove("show"); void this.toastEl.offsetWidth; this.toastEl.classList.add("show");
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => this.toastEl.classList.remove("show"), ms) as unknown as number;
  }

  // ---- pages ----
  /** Step to the next or previous page in tab order. */
  step(dir: 1 | -1, fromX = 0) {
    if (this.cur?.page.alone) return false;
    const order = this.settings.pages, i = this.cur ? order.indexOf(this.cur.page.id) : -1;
    const n = i < 0 ? 0 : i + dir;
    if (n < 0 || n >= order.length) return false;
    this.goto(order[n], true, fromX); this.haptic("tick"); return true;
  }

  /** Slide between pages like a phone: the page follows a two-finger trackpad swipe (wheel deltaX), lets go past a threshold and
   *  slides the next one in. One gesture moves one page: the long momentum tail of a swipe is swallowed until the wheel goes quiet. */
  private installSwipe() {
    // The same state machine as Belay's SwipeTracker, rebuilt for a webview that has no gesture phases: the page follows the
    // fingers one to one, a release is detected (the deltas shrink, i.e. momentum starts, or the wheel goes quiet) and only
    // then does it commit: past a fifth of the page, or a flick. After a commit everything is swallowed until the momentum
    // has died and a clearly new push arrives, so one gesture can only ever move one page.
    type St = "idle" | "drag" | "tail";
    let st: St = "idle", acc = 0, shownX = 0, lastT = 0, lastAbs = 0, dec = 0, lockUntil = 0, quiet: ReturnType<typeof setTimeout> | undefined;
    const samples: [number, number][] = [];
    const reach = () => (this.pagesEl.clientWidth || 400);
    const neighbour = (dir: 1 | -1) => { if (this.cur?.page.alone) return false; const o = this.settings.pages, i = this.cur ? o.indexOf(this.cur.page.id) : -1; return i >= 0 && !!o[i + dir]; };
    const rubber = (x: number, d: number) => d * (1 - 1 / ((x * 0.55) / d + 1)); // never reaches d
    const follow = (x: number) => { const el = this.cur?.el; if (!el) return; shownX = x; el.style.transition = "none"; el.style.transform = x ? `translate3d(${x}px,0,0)` : ""; el.style.opacity = String(1 - Math.min(0.4, Math.abs(x) / reach() * 0.7)); };
    const settle = () => { // not enough to turn the page: spring back with a small overshoot
      const el = this.cur?.el, x = shownX; shownX = 0; if (!el || !x) return;
      el.style.transition = ""; el.style.transform = ""; el.style.opacity = "";
      if (this.motion() !== "none") el.animate([{ transform: `translate3d(${x}px,0,0)`, opacity: 1 - Math.min(0.4, Math.abs(x) / reach() * 0.7) }, { transform: "translate3d(0,0,0)", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.2,1.2,.4,1)" });
    };
    const velocity = () => { const l = samples[samples.length - 1], f = samples.find((q) => l![0] - q[0] <= 100); return l && f && l[0] > f[0] ? ((l[1] - f[1]) / (l[0] - f[0])) * 1000 : 0; };
    const release = () => {
      if (st !== "drag") return;
      const x = acc, v = velocity(), dir: 1 | -1 = x > 0 ? 1 : -1, from = shownX, now = performance.now();
      st = "tail"; acc = 0; dec = 0; samples.length = 0;
      const flick = Math.abs(v) > 450 && Math.abs(x) > 14 && Math.sign(v) === Math.sign(x);
      if (neighbour(dir) && (Math.abs(x) > Math.min(reach() * 0.2, 90) || flick)) { lockUntil = now + 420; shownX = 0; this.step(dir, from); }
      else { lockUntil = now + 120; settle(); }
    };
    this.sheet.addEventListener("wheel", (e) => {
      const line = e.deltaMode === 1 ? 16 : 1;
      let dx = e.deltaX * line, dy = e.deltaY * line;
      if (this.headEl.contains(e.target as Node) && Math.abs(dy) > Math.abs(dx)) { dx = dy; dy = 0; } // a plain mouse wheel over the tabs turns pages
      if (st !== "tail" && Math.abs(dx) <= Math.abs(dy) * 1.2) return; // vertical scrolling stays vertical
      if (Math.abs(dx) < 0.5 && st !== "tail") return;
      e.preventDefault();
      const now = performance.now(), gap = now - lastT, mag = Math.abs(dx); lastT = now;
      clearTimeout(quiet); quiet = setTimeout(() => { if (st === "drag") release(); else st = "idle"; }, st === "tail" ? 140 : 90);
      if (st === "tail") { // momentum of the last swipe, or a new push
        const fresh = now > lockUntil && (gap > 140 || mag > lastAbs * 1.6 + 6);
        lastAbs = mag; if (!fresh) return;
        st = "idle";
      }
      if (st === "idle") { st = "drag"; acc = 0; dec = 0; lastAbs = 0; samples.length = 0; }
      dec = mag < lastAbs ? dec + 1 : 0; lastAbs = mag;
      acc += dx; samples.push([now, acc]); if (samples.length > 10) samples.shift();
      const dir: 1 | -1 = acc > 0 ? 1 : -1, has = neighbour(dir);
      follow((has ? Math.sign(acc) * Math.min(Math.abs(acc), reach() * 0.7) : Math.sign(acc) * rubber(Math.abs(acc), reach() * 0.4)) * -1);
      if (samples.length === 1 && mag >= 50) release(); // one notch of a mouse wheel: one page, no waiting
      else if (dec >= 3 || Math.abs(acc) > reach() * 0.3) release(); // fingers lifted (momentum began) or pulled far enough
    }, { passive: false });
    let x0 = 0, y0 = 0, id = -1;
    this.sheet.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; });
    this.sheet.addEventListener("pointerup", (e) => {
      if (e.pointerId !== id) return; id = -1;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) this.step(dx < 0 ? 1 : -1);
    });
    window.addEventListener("keydown", (e) => {
      if (this.machine.state !== "open" || this.cur?.page.alone || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return;
      if (e.key === "ArrowRight" && e.altKey) this.step(1); else if (e.key === "ArrowLeft" && e.altKey) this.step(-1);
      else if (e.altKey && /^Digit[1-9]$/.test(e.code)) { const n = tabForKey(e.code.slice(5), this.settings.pages.length), id = this.settings.pages[n]; if (id) { e.preventDefault(); this.goto(id); } }
    });
  }

  private first() { return screens.ids()[0]!; }
  /** The page chosen in Settings, Opening. Null: the last one used. */
  private start() { return opensAt(screens.all(), this.settings.openAt); }
  /** Somebody opened it: show the page they chose, already in place before it grows. A page that wants an answer, or a talk, is not taken away. */
  private toStart() { const id = this.start(); if (id && !this.introOn && !this.talking && !this.cur?.page.alone) this.goto(id, false); }
  /** Go to a screen, or to wherever a widget is: its own screen, any screen that has it, or by itself if none does. */
  find(id: string) {
    if (this.all.has(id) || (id.startsWith("w:") && entry(id.slice(2)))) { this.goto(id); return; } // "w:": the widget by itself
    const s = findScreen(screens.all(), id);
    this.goto(s?.id ?? (screens.get(id) && !entry(id) ? id : entry(id) ? `w:${id}` : this.first()));
  }
  /** From search: go to a widget, bring it into view and say which one it is. A tool opens straight away. */
  private openWidget(w: string) {
    this.find(w); if (this.cur?.page.xl && !this.cur.el.querySelector(`[data-w="${w}"]`)) this.setExpanded(true); // below the fold of a screen that starts small
    const c = this.cur?.el.querySelector<HTMLElement>(`[data-w="${w}"]`); if (!c) return;
    if (c.classList.contains("ttile")) { window.dispatchEvent(new CustomEvent(OPEN_TOOL_EVENT, { detail: w })); return; }
    c.scrollIntoView({ block: "nearest" });
    if (this.motion() !== "none" && !c.classList.contains("flush")) c.animate([{ outline: "2px solid var(--accent)", outlineOffset: "-2px" }, { outline: "2px solid transparent", outlineOffset: "-2px" }], { duration: 1100, easing: "ease-in" });
  }
  /** The poster about the release (news.ts): by itself once after an update, or when asked for. */
  news(byItself = false) {
    if (byItself && (!newsDue() || this.introOn || this.asking || this.talking || this.upEl.isConnected || this.cur?.page.alone)) return;
    if (this.expandedOn) this.setExpanded(false); this.machine.openNow(); this.goto("news");
  }
  /** The first few times the island opens by hand, until the customise window has been used once: how to get there. */
  private tellEdit() {
    const seen = load("tip.edit", 0); if (seen > 3 || this.introOn || this.asking || this.talking || this.cur?.page.alone || this.cur?.page.id === "pack" || !bridge.native) return;
    save("tip.edit", seen + 1); setTimeout(() => { if (this.machine.state === "open" && !this.cur?.page.alone) this.toast("Right-click to customise", 3200); }, 700);
  }
  /** Open the editor on a screen (the one showing when left out). */
  edit(id?: string) {
    if (this.introOn || this.cur?.page.id === "edit") return;
    save("tip.edit", 9);
    const at = id ?? this.cur?.page.id ?? "";
    editScreen(screens.get(at) ? at : this.first()); if (this.expandedOn) this.setExpanded(false);
    this.machine.openNow(); this.goto("edit");
  }
  /** The screens changed (editor, a pack, Settings): new tabs, and never a page that no longer exists. */
  private onScreens() {
    if (this.settings.openAt && !this.settings.openAt.startsWith("w:") && !screens.get(this.settings.openAt)) this.settings.openAt = ""; // gone: a new screen may get the same id
    this.settings.pages = screens.ids(); saveSettings(this.settings); this.drawTabs();
    const id = this.cur?.page.id; if (!id) return;
    if (!this.all.has(id) && !id.startsWith("w:") && !screens.get(id)) this.goto(this.first(), false);
    this.syncBeat(); this.measure();
  }

  goto(id: string, animate = true, fromX = 0) {
    this.endAskOnly(); // going somewhere needs the whole island
    const page = this.all.get(id) ?? (screens.get(id) ? screenPage(id) : id.startsWith("w:") && entry(id.slice(2)) ? widgetPage(id.slice(2)) : null); if (!page || this.cur?.page.id === id) return;
    this.dropPageHolds(); pageChanged();
    if (animate) this.machine.settle(1600);
    const order = this.settings.pages, from = this.cur ? order.indexOf(this.cur.page.id) : -1, to = order.indexOf(id);
    const dir = to >= from ? 1 : -1;
    // Interruptible: if the current page is still mid-slide, start from exactly where it is on screen.
    const live = this.cur ? getComputedStyle(this.cur.el) : null;
    const liveX = live ? new DOMMatrix(live.transform === "none" ? undefined : live.transform).m41 : 0, liveO = live ? parseFloat(live.opacity) || 1 : 1;
    const el = document.createElement("div"); el.className = "page"; el.style.setProperty("--pw", `${page.width}px`);
    const old = this.cur, fast = !animate || this.motion() === "none";
    this.pagesEl.append(el);
    if (old) old.el.classList.add("leaving");
    if (old && !fast) {
      // Both pages travel together, as on a phone: the old one slides out with parallax and fades, the new one slides in from the side.
      // The slide is started BEFORE the new page is built: transform and opacity animations run on the compositor, so the
      // (heavy) mount of the page can no longer make the start of the slide stutter or wait.
      const W = this.pagesEl.clientWidth || 480, dist = Math.max(1, Math.abs(to - from)), dur = (320 + 40 * Math.min(dist - 1, 3)) / this.settings.speed, ease = "cubic-bezier(.32,.72,0,1)", ox = fromX || liveX;
      old.el.getAnimations().forEach((a) => a.cancel());
      old.el.style.transition = ""; old.el.style.transform = ""; old.el.style.opacity = "";
      // Arcs: both pages drift a few pixels vertically while they slide, so the path is a curve, not a straight rail.
      const oa = old.el.animate([{ transform: `translate3d(${ox}px,0,0)`, opacity: liveO }, { transform: `translate3d(${-dir * W * 0.32}px,-6px,0)`, opacity: 0 }], { duration: dur, easing: ease, fill: "forwards" });
      oa.finished.then(() => old.el.remove(), () => old.el.remove());
      el.animate([{ transform: `translate3d(${dir * W * 0.6 + ox}px,9px,0)`, opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: "translate3d(0,0,0)", opacity: 1 }], { duration: dur, easing: ease, fill: "backwards" });
    }
    this.canExpand = true;
    const dispose = page.mount(el, this.ctx);
    this.cur = { page, el, dispose };
    this.sheet.classList.toggle("alone", !!page.alone);
    this.sheet.style.width = `${this.sheetWidth()}px`;
    if (old) { old.dispose(); if (fast) old.el.remove(); }
    this.dock?.set(this.settings.pages.includes(id) ? id : null);
    if (this.asks.length) this.drawAsk();
    this.syncBeat();
    this.syncExpandBtn();
    this.measure();
  }

  private measure() {
    if (!this.cur) return;
    const pw = this.sheetWidth();
    this.sheet.style.width = `${pw}px`; this.sheet.style.paddingInline = `${this.padX()}px`; this.sheet.style.setProperty("--px", `${this.padX()}px`); this.cur.el.style.setProperty("--pw", `${pw - 2 * this.padX() - this.lay.rail}px`);
    const s = this.shape() === "notch" ? 1 : this.settings.scale; // the band must line up with the real camera housing
    this.fitScroller(s);
    const h = Math.ceil(this.sheet.offsetHeight) || 200;
    this.openSize = { w: pw * s, h: h * s };
    if (this.machine.state === "open") this.aim("open", false);
  }

  /** The window is 470 px tall. When lyrics or a bar make the sheet taller, its scrolling part gives up the difference; otherwise its end is cut off and unreachable. */
  private fitScroller(s: number) {
    const root = this.cur!.el, q = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)].find((x) => x.offsetParent !== null) ?? null;
    // An open tool's body; else the inner list of a page that is a single widget; then the whole screen. Settings and the editor are fixed boxes that shrink.
    const list = [q(".tpanel > .tp-body") ?? q(".shost.solo :is(.clip-list, .agp-list, .shelf)"), q(".sscroll"), q(".settings"), q(".ed"), q(".packpage")].filter((x): x is HTMLElement => !!x);
    const tops = list.map((x) => x.scrollTop); for (const x of list) x.style.maxHeight = "";
    const room = (STAGE.h - (this.shape() === "pill" ? 14 : 8)) / s - this.lay.below; // a floating dock needs the strip under the island
    for (const x of list) { const over = this.sheet.offsetHeight - room; if (over > 0) x.style.maxHeight = `${Math.max(96, Math.floor(x.offsetHeight - over))}px`; }
    list.forEach((x, i) => { if (x.scrollTop !== tops[i]) x.scrollTop = tops[i]!; });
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

  private lean = false;
  private restSize() {
    const b = this.restBase();
    // Anticipation: the pointer is on its way in, so the closed island swells a touch before it opens.
    return this.lean && b.w > 0 && this.motion() !== "none" ? { w: b.w + 10, h: b.h + (this.shape() === "notch" ? 2 : 3) } : b;
  }
  /** The camera housing as the closed island draws it, with the person's own correction. The open one keeps to the real size. */
  private get closedNotch() { const n = this.notch, s = this.settings; return { width: Math.max(40, n.width + s.notchW), height: Math.max(10, n.height + s.notchH) }; }
  private restBase() {
    if (this.covered && this.pill() !== "voice") return { w: 0, h: 0 };
    if (this.fall && this.below) { const s = this.shape() === "notch" ? 1 : this.settings.scale; return { w: this.fall.w * s, h: this.fall.h * s }; }
    if (this.shape() === "notch") { const n = this.closedNotch; return { w: n.width + (this.pill() ? 2 * this.wing : 0), h: n.height }; }
    if (this.pill()) return { w: this.snug * this.settings.scale, h: COMPACT_H * this.settings.scale };
    if (this.settings.idleState === "sliver") return this.peek ? NEAR : SLIVER;
    return { w: 0, h: 0 };
  }

  private radii(w: number, h: number, open: boolean) {
    const rd = this.settings.roundness; // Belay: open bottom 24, closed pill 14, scaled by roundness
    if (this.shape() === "notch") return open ? 24 * rd : this.fall && this.below ? 16 * rd : Math.min(18, 9 * Math.max(rd, 0));
    return open ? 24 * rd : Math.min(h / 2, 14 * rd);
  }
  /** Concave ear at the top corners. Not drawn over the native blur: the blur view is a plain rectangle, so an ear would show as a second, darker colour. */
  /** Open: the full curl. Closed with the wings showing: a smaller one, so the wings flow into the menu bar like the notch does. */
  private earFor(open: boolean) { return this.shape() === "pill" ? 0 : open ? this.ear() : this.pill() ? Math.min(10, this.ear()) : 0; }
  private ear() { return this.settings.surface === "glass" && this.hasBlur ? 0 : Math.min(26, 20 * this.settings.roundness); }

  private onState(next: IslandState, from: IslandState) {
    this.syncBeat(); forgetStyles(next !== "open");
    if (this.askOnly && next !== "open") { clearTimeout(this.askEndT); this.askEndT = setTimeout(() => this.endAskOnly(), 400) as unknown as number; }
    if (next === "open" && !this.asking) this.endAskOnly(); // opened by hand while the last question was still fading
    if (next === "open") {
      if (from !== "open" && this.machine.byHand) this.toStart();
      if (!this.asking) this.mutedBar();
      if (from !== "open" && this.stuck && !this.asking && !this.askOnly && this.machine.hovered) { const g = this.stuck; this.endGlance(g.id); queueMicrotask(() => g.press?.()); }
      if (this.live.has("clip")) { this.endShot(); if (this.machine.hovered) queueMicrotask(() => this.onShot?.(true)); }
      this.startClock(); this.root.setAttribute("data-open", ""); if (from !== "open" && this.machine.hovered) this.haptic("snap");
      if (from !== "open" && this.machine.hovered) { if (newsDue() && bridge.native && this.cur?.page.id !== "news") setTimeout(() => { if (this.machine.state === "open") this.news(true); }, 60); else this.tellEdit(); }
      if (from !== "open") { // Staggering, but frequency of use wins: after the 40th open the rise-in is skipped, the island is simply there.
        let n = 0; try { n = (parseInt(localStorage.getItem("isle.opens") ?? "0", 10) || 0) + 1; localStorage.setItem("isle.opens", String(n)); } catch { /* ignore */ }
        if (n <= 40 && this.motion() !== "none") { this.root.classList.add("opening"); clearTimeout(this.openingT); this.openingT = setTimeout(() => this.root.classList.remove("opening"), 700) as unknown as number; }
      }
    }
    else { this.closePalette(); this.dropPageHolds(); if (this.sheet.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); this.stopClock(); this.root.removeAttribute("data-open"); if (this.expandedOn) { this.expandedOn = false; this.pagesEl.classList.remove("xl"); this.expandBtn.innerHTML = icons.expand; this.expandSubs.forEach((f) => f(false)); this.measure(); } }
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
    // Away from a pill the body is narrower than the shape by one ear on each side: the shadow follows the body, not the ears.
    const se = shape === "pill" ? 0 : Math.min(this.ea.value, w / 4, h / 2);
    if (sh) { const st = this.shadowEl.style; st.transform = `translate(${L + se}px,${top}px)`; st.width = `${w - 2 * se}px`; st.height = `${h}px`; st.borderRadius = `${rt}px ${rt}px ${r}px ${r}px`; st.opacity = String(clamp01(this.o.value)); }
    this.root.style.visibility = hidden ? "hidden" : "visible";
    this.drawGlow(L, top, w, h);
    if (shape !== "pill") {
      // Concave "ears" flush with the top edge, as in Belay's NotchShape.
      const e = Math.min(this.ea.value, w / 4, h / 2), b = Math.min(r, (w - 2 * e) / 2, h - e), R = L + w, Bt = h;
      this.root.style.clipPath = `path("M${L} 0 Q${L + e} 0 ${L + e} ${e} L${L + e} ${Bt - b} Q${L + e} ${Bt} ${L + e + b} ${Bt} L${R - e - b} ${Bt} Q${R - e} ${Bt} ${R - e} ${Bt - b} L${R - e} ${e} Q${R - e} 0 ${R} 0 Z")`;
    } else {
      this.root.style.clipPath = `inset(${top}px ${L}px ${B}px ${L}px round ${rt}px ${rt}px ${r}px ${r}px)`;
    }
    const line = this.settings.outline, es = this.edgeEl.style, lined = line !== "off" && !hidden;
    if ((es.display === "none") === lined) es.display = lined ? "block" : "none";
    if (lined) {
      const e = shape === "pill" ? 0 : Math.min(this.ea.value, w / 4, h / 2), R = L + w, b = Math.max(0, Math.min(r, (w - 2 * e) / 2, shape === "pill" ? h / 2 : h - e)), Bt = top + h;
      this.edge.setAttribute("d", shape === "pill" ? `M${L + b} ${top} H${R - b} A${b} ${b} 0 0 1 ${R} ${top + b} V${Bt - b} A${b} ${b} 0 0 1 ${R - b} ${Bt} H${L + b} A${b} ${b} 0 0 1 ${L} ${Bt - b} V${top + b} A${b} ${b} 0 0 1 ${L + b} ${top} Z`
        : `M${L} 0 Q${L + e} 0 ${L + e} ${e} V${Bt - b} Q${L + e} ${Bt} ${L + e + b} ${Bt} H${R - e - b} Q${R - e} ${Bt} ${R - e} ${Bt - b} V${e} Q${R - e} 0 ${R} 0`);
      this.edgeEl.dataset.k = line; es.opacity = String(clamp01(this.o.value)); es.transform = this.dy.value ? `translateY(${this.dy.value}px)` : "";
    }
    // Squash and stretch: while the island grows or shrinks it stretches along its motion and thins a hair across it (never at a real notch, which must stay aligned with the camera).
    const sq = shape === "notch" || this.motion() === "none" ? 0 : Math.max(-0.035, Math.min(0.035, this.h.velocity / 26000));
    this.wrap.style.transform = sq ? `scale(${(1 - sq * 0.6).toFixed(4)},${(1 + sq).toFixed(4)})` : ""; this.wrap.style.transformOrigin = "50% 0";
    this.root.style.opacity = String(clamp01(this.o.value));
    this.root.style.transform = this.dy.value ? `translateY(${this.dy.value}px)` : "";
    const s = shape === "notch" ? 1 : this.settings.scale;
    const open = clamp01((this.p.value - 0.4) / 0.6), comp = 1 - clamp01(this.p.value / 0.35);
    this.sheet.style.opacity = String(open); this.sheet.style.visibility = open < 0.01 ? "hidden" : "visible";
    // Follow through: the content trails the shape, starts a little high and drops into place as the shape settles (and overshoots with it).
    const lag = this.machine.state === "open" && this.motion() !== "none" ? -(1 - this.p.value) * 10 : 0;
    this.sheet.style.transform = `translateX(-50%) translateY(${top + lag}px) scale(${s})`; this.sheet.style.transformOrigin = "50% 0";
    // The dock follows the island's bottom edge (same springs), fades in with the content and takes the window's lower edge as its limit.
    const dockOn = !hidden && open > 0.01 && this.lay.dock === "float" && !this.cur?.page.alone && !this.askOnly, dy = Math.min(top + h + DOCK.gap * s, STAGE.h - DOCK.h * s - 2);
    const dk = this.dockWrap.style; dk.visibility = dockOn ? "visible" : "hidden"; dk.opacity = String(open);
    dk.transform = `translate(${STAGE.w / 2}px, ${dy}px) translateX(-50%) scale(${s})`;
    this.compactEl.style.opacity = String(comp);
    this.compactEl.style.transform = `translateX(-50%) translateY(${top}px) scale(${s})`; this.compactEl.style.transformOrigin = "50% 0";
    if (this.fall) { this.compactEl.style.width = `${this.fall.w}px`; this.compactEl.style.height = `${this.fall.h}px`; }
    else { this.compactEl.style.width = `${shape === "notch" ? this.closedNotch.width + 2 * this.wing : this.snug}px`;
    this.compactEl.style.height = `${shape === "notch" ? this.closedNotch.height : COMPACT_H}px`; }
    this.nat = { hidden, L, top, w, h, hit: h + (dockOn ? DOCK.gap * s + DOCK.h * s : 0), r, inset: shape !== "pill" ? Math.min(this.ea.value, w / 4, h / 2) : 0, pill: shape === "pill" };
    this.flushNative(false);
  }
  private auraKey = ""; private auraBox = "";
  /** Settings shows the light around the open island while it is being changed. */
  private glowShow = false;
  showGlow(on: boolean) { if (on !== this.glowShow) { this.glowShow = on; this.kick(); } }
  /** The light around the island: while you talk to it, and while something goes on (Settings > Glow). */
  private drawGlow(L: number, top: number, w: number, h: number) {
    const st = this.settings, open = this.machine.state === "open", talk = this.voice.k !== "idle" && !this.idling && st.glowVoice, show = this.glowShow && open;
    const has = (k: string) => this.live.has(k), why = this.mic && st.glowMic ? "mic" : has("music") && st.glowMusic ? "music" : has("agents") && st.glowAgents ? "agents" : has("timer") && st.glowTimer ? "timer" : "";
    const on = w > 1.5 && (talk || (st.glow !== "off" && (show || ((!!why || st.glowAlways) && (st.glowOpen || (!open && this.p.value < 0.2))))));
    const motion = this.motion() === "none" ? "still" : st.glowMotion, k = Math.min(1, st.glowStrength * (st.glow === "full" ? 1.6 : 1)), beat = st.glowReact && !talk && why === "music" && this.pill() === "music" && st.musicBars;
    const key = [on, talk, beat, k, motion, st.glowReact, st.glowSpeed, st.glowColor, st.glowPalette, st.glowMix, st.accent].join(), e = this.glowEl, g = e.style;
    if (key !== this.auraKey) {
      this.auraKey = key; const cl = e.classList, pace = st.glowSpeed * (talk ? 1.7 : 1);
      cl.toggle("on", on); cl.toggle("talk", talk); cl.toggle("beat", beat); cl.toggle("react", st.glowReact); cl.toggle("flow", motion === "flow"); cl.toggle("breathe", motion === "breathe");
      g.setProperty("--gk", String(k)); g.setProperty("--turn", `${(11 / pace).toFixed(2)}s`); g.setProperty("--swell", `${(4.4 / pace).toFixed(2)}s`);
      this.wrap.style.setProperty("--ring", ring(glowColours(st)));
    }
    if (!on) return;
    const pill = this.shape() === "pill", inset = pill ? 0 : Math.min(this.ea.value, w / 4, h / 2), u = snapUnit(devicePixelRatio), near = (n: number) => Math.round(n / u) * u, reach = near((talk ? 40 : 28) * st.glowSize), up = pill ? reach : 0;
    const x0 = near(L + inset), bw = Math.max(0, near(L + w - inset) - x0), bh = near(h), rad = near(this.r.value);
    g.transform = `translate(${x0 - reach}px,${top - up}px)`;
    const box = `${bw},${bh},${reach},${rad},${st.glowSoft},${st.glowPlace},${pill}`; if (box === this.auraBox) return; this.auraBox = box;
    const W = bw + 2 * reach, H = bh + reach + up, m = mask(bw, bh, reach, rad, st.glowSoft, st.glowPlace, pill);
    g.width = `${W}px`; g.height = `${H}px`; g.setProperty("-webkit-mask", m); g.setProperty("mask", m);
    // A small turning square stretched over the whole light: cheap to keep, and its colours move evenly along a wide shape.
    (e.firstElementChild as HTMLElement).style.transform = `translate(${W / 2}px,${up + bh / 2}px) scale(${(W * 1.5) / 128},${((bh / 2 + reach) * 3) / 128})`;
  }
  private nat = { hidden: true, L: 0, top: 0, w: 0, h: 0, hit: 0, r: 0, inset: 0, pill: false };
  private lastNat = 0;
  /** Tell the shell where the island is (click-through hit area and the glass blur). At most ~30 times a second while it
   *  moves, and always once when it stops, so the animation is never waiting on IPC. */
  private flushNative(force: boolean) {
    const n = this.nat, now = performance.now();
    if (!force && now - this.lastNat < 32) return;
    const rect = n.hidden ? "" : `${Math.round(n.L)},${n.top},${Math.round(n.w)},${Math.round(n.hit)}`;
    if (rect !== this.lastRect) { this.lastRect = rect; this.lastNat = now; bridge.setHitRect(n.hidden ? null : { x: n.L, y: n.top, w: n.w, h: n.hit }); } // the dock below the island is part of the hit area
    if (this.settings.surface === "glass" && this.hasBlur) {
      const g = n.hidden ? "" : `${Math.round(n.L)},${n.top},${Math.round(n.w)},${Math.round(n.h)},${Math.round(n.r)},${Math.round(n.inset)},${n.pill}`;
      if (g !== this.lastGlass) { this.lastGlass = g; this.lastNat = now; bridge.glass(n.hidden ? null : { x: n.L + n.inset, y: n.top, w: n.w - 2 * n.inset, h: n.h }, n.r, n.pill); }
    }
  }

  // ---- input ----
  private onPointer(x: number, y: number, inside: boolean, down = false) {
    if (this.covered && this.machine.state !== "open") inside = false;
    let hit = false;
    if (inside) {
      const s = this.shape() === "notch" ? 1 : this.settings.scale, open = this.machine.state === "open";
      const w = Math.max(this.w.value, open ? 0 : this.docked ? 230 : 160), h = Math.max(this.h.value + (open ? this.lay.below * s : 0), 10);
      const pad = this.machine.state === "open" ? 10 : 0;
      hit = Math.abs(x - STAGE.w / 2) <= w / 2 + pad && y <= h + 6 + pad;
    }
    const near = !hit && this.machine.state !== "open" && !this.pill() && this.shape() !== "notch" && this.settings.idleState === "sliver" && Math.abs(x - STAGE.w / 2) < 150 && y >= 0 && y < 64;
    if (near !== this.peek) { this.peek = near; if (this.machine.state !== "open") this.aim("rest", true, { response: 0.28, damping: 0.8 }); }
    if (this.answering) hit = false; // its buttons are what the pointer came for
    const lean = hit && this.machine.state !== "open";
    if (lean !== this.lean) { this.lean = lean; if (this.machine.state !== "open") this.aim("rest", true, { response: 0.22, damping: 0.78 }); }
    if (hit !== this.pointerInside) { this.pointerInside = hit; this.machine.pointer(hit); }
    if (hit && down && this.machine.state !== "open") this.machine.openNow(); // something is being carried to the island
  }

  // ---- header ----
  private startClock() {
    const tick = () => {
      const d = new Date();
      const day = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }), time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: this.settings.hour12 }).toLowerCase();
      if (this.dateEl.textContent !== day) this.dateEl.textContent = day;
      if (this.clockEl.textContent !== time) this.clockEl.textContent = time;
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
    // The taskbar strip is a lyrics view: turning it on opts in to lyrics, turning lyrics off turns it off.
    if (patch.taskbarLyrics && this.settings.lyrics !== "on") patch = { ...patch, lyrics: "on" };
    if (patch.glowMix && patch.glowPalette === undefined) patch = { ...patch, glowPalette: "mix" };
    if (patch.glowPalette && patch.glowColor === undefined) patch = { ...patch, glowColor: "" }; // the one chosen colour gives way to the palette
    if (patch.lyrics && patch.lyrics !== "on" && this.settings.taskbarLyrics && patch.taskbarLyrics === undefined) patch = { ...patch, taskbarLyrics: false };
    const strip = patch.taskbarLyrics;
    if (patch.pages) { const { pages, ...rest } = patch; patch = rest; screens.order(pages); } // which screens have tabs lives with the screens; the site and older callers still say it this way
    Object.assign(this.settings, patch);
    if (strip !== undefined) bridge.taskbarLyrics(strip).then((on) => { if (on !== strip) { this.settings.taskbarLyrics = on; saveSettings(this.settings); } });
    else if ("lyrics" in patch && patch.taskbarLyrics === false) void bridge.taskbarLyrics(false);
    saveSettings(this.settings);
    this.machine.cfg = this.settings;
    if ("display" in patch || "hideFull" in patch || "shape" in patch) this.place();
    if ("pinned" in patch) { this.pinRelease?.(); this.pinRelease = this.settings.pinned ? this.machine.hold() : null; }
    this.applyLook();
    if ("shape" in patch || "theme" in patch || "scale" in patch) { this.layoutHead(); this.drawCompact(); }
    if ("dockLabels" in patch) this.drawTabs(); else if ("layout" in patch) this.placeDock();
    if ("feel" in patch || "speed" in patch || "reduceMotion" in patch) this.applySpringCurve();
    this.measure();
    if (this.machine.state !== "open") this.aim("rest", true);
    this.kick();
  }
  /** Tells the window which screen it belongs on. */
  /** Beside a camera there is nothing to hide: the closed island is as black as the notch. On any other screen it would lie over a video or a game. */
  place() { this.placed = true; const s = this.settings, hide = s.hideFull || this.shape() === "pill"; bridge.setPlacement(s.display, hide); if (!hide) this.setCovered(false); }
  private pinRelease: (() => void) | null = null;
  private applyLook() {
    const st = this.settings, root = document.documentElement, d = root.style;
    const rgb = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); const n = m ? parseInt(m[1]!, 16) : 0; return `${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255}`; };
    // Glass needs the system to blur what is behind the window. Where it cannot (no native blur), it falls back to plain Black.
    const glass = st.surface === "glass" && this.hasBlur;
    const alpha = glass ? st.glassTint : 1;
    d.setProperty("--accent", st.accent); d.setProperty("--live", st.live);
    d.setProperty("--ink", st.ink); d.setProperty("--ink2", `rgba(${rgb(st.ink)}, .62)`); d.setProperty("--ink3", `rgba(${rgb(st.ink)}, .48)`);
    d.setProperty("--bg", alpha < 1 ? `rgba(${rgb(st.bgColor)}, ${alpha})` : st.bgColor);
    d.setProperty("--shadow", String(st.shadow));
    d.setProperty("--d", st.density === "compact" ? "0.82" : st.density === "comfortable" ? "1.18" : "1");
    root.dataset.theme = st.theme; root.dataset.icons = st.icons; if (st.icons === "system") void useSystemGlyphs(bridge).catch(() => {}); root.dataset.cover = st.playerStyle === "cover" && st.theme !== "pixel" && st.theme !== "harbour" ? "1" : "0"; root.dataset.glass = glass ? "1" : "0"; root.dataset.face = st.face; root.dataset.upper = st.statusUpper ? "1" : "0";
    if (!glass && this.lastGlass) { this.lastGlass = ""; bridge.glass(null, 0, false); }
    wearSky(st);
    this.syncBeat();
  }
}
