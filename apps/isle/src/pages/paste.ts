// Smart paste: a shortcut in any text field, and the copy that belongs there goes in. Isle looks at the window only when the
// shortcut is pressed. When it is not sure it shows a short list in the notch, and the cursor stays in the field meanwhile.
import { bridge } from "../platform/bridge";
import type { PasteField, PasteKey } from "../platform/paste";
import type { Provider } from "../platform/assist";
import { isoDay } from "../platform/assist";
import type { Settings } from "../shell/settings";
import { glyph, type GlyphName } from "../shell/glyphs";
import { esc } from "../shell/ui";
import { ago } from "./clipboard-model";
import { clipItems, pngOf } from "./clipboard";
import { ROWS, SYSTEM, WHY, answer, copies, masked, names, obvious, oneLine, question, ranked, wants, type Copy } from "./paste-model";
import type { Glance, Page } from "./types";

export interface PasteHost {
  readonly settings: Settings; update(p: Partial<Settings>): void;
  isOpen(): boolean; page(): string; reveal(id: string): void; goto(id: string): void; close(): void; glance(g: Glance): void; endGlance(id: string): void; haptic(k: "tick" | "snap" | "success"): void; hold(): () => void;
}
interface Pic { img: string; at: number; /** Still on the clipboard, in full size. */ now: boolean }
type View =
  | { k: "ask"; name: string }
  | { k: "allow" }
  | { k: "list"; why: string; rows: { i: number; c: Copy }[] }
  | { k: "pics"; pics: Pic[] };

/** What the page shows. It is only ever open while this is set. */
let view: View | null = null, sel = 0, press: (n: number) => void = () => {}, quit: () => void = () => {}, redraw: () => void = () => {};
const size = () => (!view || view.k === "allow" ? 1 : view.k === "ask" ? 2 : view.k === "list" ? view.rows.length : view.pics.length);
const KIND: Record<Copy["kind"], GlyphName> = { link: "link", color: "colour", code: "code", text: "notes", image: "clipboard" };

export const pastePage: Page = {
  id: "paste", name: "Smart paste", icon: "clipboard", width: 430, alone: true,
  mount(el) {
    let shown: View | null = null;
    const draw = () => {
      if (!view) return;
      if (shown === view) { el.querySelectorAll<HTMLElement>("[data-n]").forEach((b) => b.setAttribute("aria-selected", String(Number(b.dataset.n) === sel))); return; }
      shown = view; const v = view;
      const head = (t: string, s: string) => `<header class="sp-hd"><div><b>${t}</b><span>${s}</span></div><button type="button" class="ibtn" data-close aria-label="Close" title="Close (Esc)">${glyph("x")}</button></header>`;
      const pick = (n: number, inner: string, cls = "") => `<button type="button" class="${cls}" role="option" data-n="${n}" aria-selected="${n === sel}">${inner}<kbd>${n + 1}</kbd></button>`;
      el.innerHTML = `<div class="sp" role="dialog" aria-label="Smart paste">${v.k === "ask"
        ? head("Who picks the right copy?", "You can change this in Settings, Clipboard") + `<div class="sp-l" role="listbox" aria-label="Who picks">${pick(0, `<i>${glyph("agents")}</i><span><b>${esc(v.name)}</b><small>Sees the field, the text around it and your last copies, only when you press the shortcut. Passwords, keys and card numbers are left out</small></span>`, "sp-r two")}${pick(1, `<i>${glyph("computer")}</i><span><b>Only this computer</b><small>Nothing leaves it. Plain cases go in by themselves; otherwise you pick from a list</small></span>`, "sp-r two")}</div>`
        : v.k === "allow" ? head("Isle needs your permission", "It has to see where your cursor is, and press Paste for you") + `<div class="sp-go"><button type="button" class="chip pri" data-n="0">Open System Settings</button><span>Turn Isle on under Accessibility</span></div>`
        : v.k === "list" ? head("Which one goes here?", esc(v.why)) + `<div class="sp-l" role="listbox" aria-label="Recent copies">${v.rows.map(({ c }, n) => pick(n, `<i>${c.kind === "color" ? `<em style="background:${esc(c.text.trim())}"></em>` : glyph(KIND[c.kind])}</i><span><b>${esc(oneLine(c))}</b>${c.secret ? `<small>${WHY[c.secret]}</small>` : ""}</span><time class="tnum">${ago(c.at)}</time>`, "sp-r")).join("")}</div>`
        : head("Which picture goes here?", "Your last copied pictures") + `<div class="sp-p" role="listbox" aria-label="Recent pictures">${v.pics.map((p, n) => pick(n, `<img alt="Picture copied ${ago(p.at)}" src="${esc(p.img)}">`)).join("")}</div>`}</div>`;
    };
    redraw = draw; draw();
    const click = (e: Event) => { const t = e.target as HTMLElement, b = t.closest<HTMLElement>("[data-n]"); if (t.closest("[data-close]")) quit(); else if (b) press(Number(b.dataset.n)); };
    const over = (e: Event) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-n]"); if (b && Number(b.dataset.n) !== sel) { sel = Number(b.dataset.n); draw(); } };
    el.addEventListener("click", click); el.addEventListener("pointermove", over);
    return () => { if (redraw === draw) redraw = () => {}; };
  },
};

export class SmartPaste {
  private run = 0; private busy = false; private back = ""; private wasOpen = false; private free: () => void = () => {}; private timer = 0; private watch = 0;
  private asks = new Map<string, (e: { t: string; text?: string }) => void>(); private providers: Provider[] = [];
  constructor(private host: PasteHost) {
    bridge.assist.onBrain((e) => this.asks.get(e.id)?.(e as { t: string; text?: string }));
    bridge.paste.onKey((k) => this.key(k)); bridge.paste.keys(host.settings.paste, false);
    quit = () => this.end();
    // While Isle itself has the keyboard, as in the browser demo.
    window.addEventListener("keydown", (e) => {
      if (!view || !host.isOpen() || e.altKey || e.ctrlKey || e.metaKey) return;
      const k = ({ Enter: "enter", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Escape: "escape" } as Record<string, PasteKey>)[e.key] ?? (/^[1-6]$/.test(e.key) ? (e.key as PasteKey) : null);
      if (k) { e.preventDefault(); e.stopImmediatePropagation(); this.key(k); }
    }, true);
  }

  key(k: PasteKey) {
    if (k === "text" || k === "image") {
      if (view) { this.end(); return; } // pressed again: never mind
      if (this.busy || !this.host.settings.paste) return;
      void (k === "text" ? this.text() : this.image()).catch((e) => this.say(e)).finally(() => { this.busy = false; }); return;
    }
    if (!view) { if (k === "escape" && this.busy) { this.run++; this.host.endGlance("paste"); } return; }
    if (k === "escape") return this.end();
    if (k === "enter") return press(sel);
    if (/\d/.test(k)) { const n = Number(k) - 1; if (n < size()) press(n); return; }
    const cols = view.k === "pics" ? 3 : 1, by = k === "up" ? -cols : k === "down" ? cols : view.k === "pics" ? (k === "left" ? -1 : 1) : 0, to = sel + by;
    if (by && to >= 0 && to < size()) { sel = to; this.host.haptic("tick"); redraw(); }
  }

  /** The text shortcut: look, choose, paste. */
  private async text() {
    this.busy = true; const run = ++this.run;
    const { pasteBy, voiceBrain, voiceFastModel } = this.host.settings, was = this.providers.find((p) => p.ready && p.id === voiceBrain);
    if (pasteBy === "model" && was) bridge.assist.warm(was.id, voiceFastModel || was.models[0] || "", SYSTEM); // it gets ready while Isle looks at the field; nothing is sent yet
    let f: PasteField; try { f = await bridge.paste.field(); } catch (e) { return this.stuck(e); }
    if (run !== this.run) return;
    if (f.secure) return this.say("Password fields are left alone");
    const list = copies([...clipItems()], f.clip); if (!list.length) return this.say("Nothing copied yet");
    const plain = obvious(f, list); if (plain !== null) return this.put(list[plain]!, run);
    if (list.length === 1 && !list[0]!.secret) return this.put(list[0]!, run);
    if (wants(f) === "secret" || list.every((c) => c.secret)) return this.pick(f, list, ranked(f, list), "Isle leaves passwords and keys to you");
    const by = this.host.settings.pasteBy === "here" ? null : await this.model(); if (run !== this.run) return;
    if (!by) return this.pick(f, list, ranked(f, list), "Your last copies");
    if (!this.host.settings.pasteBy) return this.show({ k: "ask", name: by.p.name }, (n) => {
      this.host.update({ pasteBy: n ? "here" : "model", ...(n || this.host.settings.voiceBrain ? {} : { voiceBrain: by.p.id }) }); this.end();
      this.busy = true; const next = ++this.run; void (n ? Promise.resolve(this.pick(f, list, ranked(f, list), "Your last copies")) : this.think(f, list, by, next)).catch((e) => this.say(e)).finally(() => { this.busy = false; });
    });
    await this.think(f, list, by, run);
  }

  /** The quick model of the one the person uses for Skipper, or the first that is ready: that one is asked about by name. */
  private async model(): Promise<{ p: Provider; model: string } | null> {
    const s = this.host.settings, right = () => (s.voiceBrain === "none" ? undefined : this.providers.find((p) => p.ready && (!s.voiceBrain || p.id === s.voiceBrain)));
    if (!right()) this.providers = await bridge.assist.providers().catch(() => []);
    const p = right(); return p ? { p, model: (s.voiceBrain && s.voiceFastModel) || p.models[0] || "" } : null;
  }

  private async think(f: PasteField, list: Copy[], by: { p: Provider; model: string }, run: number) {
    this.host.glance({ id: "paste", icon: "search", label: "Finding", sub: "the right copy", ms: 16_000 });
    const id = `v${run}-${Math.random().toString(36).slice(2, 8)}`, called = names(); let raw = "";
    const ok = await new Promise<boolean>((res) => {
      const done = (yes: boolean) => { clearTimeout(t); clearInterval(w); this.asks.delete(id); res(yes); };
      const stop = () => { bridge.assist.cancel(id); done(false); }, t = setTimeout(stop, 15_000), w = setInterval(() => { if (run !== this.run) stop(); }, 150);
      this.asks.set(id, (e) => { if (e.t === "delta") raw += e.text ?? ""; else if (e.t === "done" || e.t === "error") done(e.t === "done"); });
      bridge.assist.ask({ id, provider: by.p.id, model: by.model, system: SYSTEM, turns: [{ role: "user", text: question(f, list, called) }], max_tokens: 200, what: "ask", day: isoDay(), hour: new Date().getHours() }).catch(() => done(false));
    });
    if (run !== this.run) return;
    this.host.endGlance("paste");
    const a = ok ? answer(raw, list, called) : { sure: false, picks: [] };
    if (a.sure) return this.put(list[a.picks[0]!]!, run);
    this.pick(f, list, [...new Set([...a.picks, ...ranked(f, list)])], !ok ? `${by.p.name} did not answer in time` : a.picks.length ? "Best guess first" : "None of them is a clear match");
  }

  private pick(f: PasteField, list: Copy[], order: number[], why: string) {
    const rows = order.slice(0, ROWS).map((i) => ({ i, c: list[i]! })), name = f.name.trim();
    this.show({ k: "list", rows, why: name && name.length < 40 ? `${why} · ${name}` : why }, (n) => { const r = rows[n]; if (!r) return; this.end(); void this.put(r.c, ++this.run).catch((e) => this.say(e)); });
  }

  private async put(c: Copy, run: number) {
    if (run !== this.run) return;
    await bridge.paste.put({ text: c.text });
    this.done(c.secret ? masked(c.text) : c.text.trim().replace(/\s+/g, " "));
  }

  /** The picture shortcut. One picture goes in at once; of several the person picks. No model sees any of them. */
  private async image() {
    this.busy = true; ++this.run;
    const all = [...clipItems()].sort((a, b) => b.at - a.at), pics = all.filter((i) => i.img).slice(0, ROWS).map((i): Pic => ({ img: i.img!, at: i.at, now: i === all[0] }));
    if (!pics.length) return this.say("No picture copied yet");
    const go = async (p: Pic) => {
      let sent = false;
      if (p.now) try { await bridge.paste.put({}); sent = true; } catch (e) { if (!/no picture/i.test(String(e))) throw e; } // something else is on the clipboard by now
      if (!sent) await bridge.paste.put({ png: await pngOf(p.img) });
      this.done("picture");
    };
    try { await bridge.paste.field(); } catch (e) { return this.stuck(e); } // remembers where the cursor is
    if (pics.length === 1) return go(pics[0]!);
    this.show({ k: "pics", pics }, (n) => { const p = pics[n]; if (!p) return; this.end(); void go(p).catch((e) => this.say(e)); });
  }

  // ---- what is seen ----
  private stuck(e: unknown) {
    if (!/not allowed to/i.test(String(e))) return this.say(e);
    this.show({ k: "allow" }, () => { this.end(); void bridge.assist.allowed(true).catch(() => {}); });
  }
  private done(what: string) { this.host.haptic("success"); this.host.glance({ id: "paste", icon: "check", tone: "ok", label: "Pasted", sub: what.length > 18 ? `${what.slice(0, 17)}…` : what, text: "Pasted", loud: true, ms: 1700 }); }
  private say(e: unknown) {
    const t = String(e instanceof Error ? e.message : e); this.host.endGlance("paste");
    const short: [RegExp, string, string][] = [[/password/i, "Password field", "left alone"], [/somewhere else/i, "Not pasted", "the cursor moved"], [/nothing copied/i, "Smart paste", "nothing copied"], [/no picture/i, "Smart paste", "no picture yet"]];
    const s = short.find(([re]) => re.test(t)); this.host.glance({ id: "paste", icon: "alert", tone: "warn", label: s?.[1] ?? "Not pasted", sub: s?.[2] ?? t.slice(0, 26), text: t, loud: true, ms: 2600 });
  }
  private show(v: View, on: (n: number) => void) {
    const h = this.host; h.endGlance("paste"); view = v; sel = 0; press = on;
    this.wasOpen = h.isOpen(); if (h.page() !== "paste") this.back = h.page();
    h.reveal("paste"); redraw(); this.free(); this.free = h.hold(); bridge.paste.keys(h.settings.paste, true);
    clearTimeout(this.timer); clearInterval(this.watch);
    this.timer = setTimeout(() => this.end(), 30_000) as unknown as number; // as long as the keys are taken
    this.watch = setInterval(() => { if (!h.isOpen() || h.page() !== "paste") this.end(); }, 400) as unknown as number; // closed some other way
  }
  private end() {
    if (!view) return; const h = this.host, there = h.page() === "paste", back = this.back && this.back !== "paste" ? this.back : "home";
    view = null; press = () => {}; this.free(); clearTimeout(this.timer); clearInterval(this.watch); bridge.paste.keys(h.settings.paste, false);
    if (!there) return;
    if (this.wasOpen) return h.goto(back);
    h.close(); setTimeout(() => { if (!view && !h.isOpen() && h.page() === "paste") h.goto(back); }, 500); // the page fades with the notch, then makes room
  }
}
