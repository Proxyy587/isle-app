/** Drives the real app embedded on the landing page (public/app). It is the app's own island with sample data: nothing here records, sends or runs anything. */
export type Act = { text: string; state: "run" | "done" };
type Voice = { k: string; rest: boolean; dictate: boolean; handsFree: boolean; heard: string; say: string; acts: Act[]; ask: { text: string; yes: string; no: string } | null; ok: boolean; job: boolean; tell: boolean };
type Isle = {
  ctx: { update(p: object): void }; reveal(id?: string): void; close(): void; copied(what: string): void;
  setVoice(v: Voice): void; setVoiceLevel(l: number): void; onVoice: ((a: "yes" | "no" | "stop") => void) | null;
  showAsk(a: { id: string; tool: string; summary: string; cwd?: string }): void; askDone(id: string): void;
};
export type IsleWindow = Window & typeof globalThis & { isle?: Isle };
export type Said = { q: string; did: string[]; say: string; ask?: { text: string; yes: string; no: string }; after?: { yes: string; no: string } };
export type Part = "home" | "voice" | "copy" | "shelf" | "agent" | "timer" | "packs";

const IDLE: Voice = { k: "idle", rest: false, dictate: false, handsFree: false, heard: "", say: "", acts: [], ask: null, ok: true, job: false, tell: false };
export const ALL_PAGES = ["home", "clipboard", "shelf", "timer", "agents", "tools"];
const ASK = "site-ask";

export class Island {
  private turn = 0;
  private dropped = false;
  private timing = false;
  onAnswer: (a: "allow" | "deny" | null) => void = () => {};
  constructor(private frame: () => HTMLIFrameElement | null) {}

  private get win() { try { const w = this.frame()?.contentWindow as IsleWindow | null | undefined; return w?.isle ? w : null; } catch { return null; } }
  /** Resolves once the app has started. */
  async ready(): Promise<void> {
    while (!this.win) await new Promise((r) => setTimeout(r, 120));
    const w = this.win!, show = w.isle!.showAsk.bind(w.isle);
    // The app's demo asks a question of its own after a few seconds; here it asks only when the page gets there.
    w.isle!.showAsk = (a) => { if (a.id === ASK) show(a); };
    w.isle!.ctx.update({ voiceSize: "large" });
    w.document.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>("[data-a]"); if (b?.dataset.a === "allow" || b?.dataset.a === "deny") this.onAnswer(b.dataset.a); }, true);
    // With the pointer over the island the page still scrolls, unless a list under it has further to go.
    w.document.addEventListener("wheel", (e) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.stopPropagation();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
      for (let n = e.target as HTMLElement | null; n && n !== w.document.body; n = n.parentElement) {
        if (n.scrollHeight - n.clientHeight < 2 || !/auto|scroll/.test(w.getComputedStyle(n).overflowY)) continue;
        if (dy < 0 ? n.scrollTop > 0 : n.scrollTop < n.scrollHeight - n.clientHeight - 1) return;
      }
      e.preventDefault(); scrollBy({ top: dy, behavior: "instant" });
    }, { capture: true, passive: false });
  }
  /** Starts something new and forgets whatever was still on its way. `wait` answers false once a newer turn began. */
  private begin() { const me = ++this.turn; return (ms: number) => new Promise<boolean>((r) => setTimeout(() => r(me === this.turn), ms)); }
  private clear(i: Isle) { i.askDone(ASK); i.setVoice(IDLE); }
  private open(i: Isle, page: string) { i.ctx.update({ pinned: true }); i.reveal(page); }
  private shut(i: Isle) { i.ctx.update({ pinned: false }); i.close(); }

  async show(part: Part, said?: Said) {
    const w = this.win; if (!w) return;
    const i = w.isle!, wait = this.begin();
    this.clear(i);
    if (part !== "packs") i.ctx.update({ pages: ALL_PAGES });
    if (part === "home" || part === "packs") return this.open(i, "home");
    if (part === "voice") return said && this.talk(i, said, wait);
    if (part === "copy") { this.shut(i); if (!(await wait(650))) return; i.copied("Link"); if (!(await wait(2100))) return; return this.open(i, "clipboard"); }
    if (part === "shelf") { this.open(i, "shelf"); if (this.dropped || !(await wait(1100))) return; this.dropped = true; return this.drop(["Boarding pass.pdf"]); }
    if (part === "agent") { this.onAnswer(null); this.shut(i); if (!(await wait(750))) return; return i.showAsk({ id: ASK, tool: "Bash", summary: "bun test && git push", cwd: "Claude Code" }); }
    this.open(i, "timer");
    if (!(await wait(1300))) return;
    if (!this.timing) { this.timing = true; const q = (s: string) => w.document.querySelector<HTMLElement>(s); q("[data-s='1500']")?.click(); q("[data-go=timer]")?.click(); }
    if (await wait(2600)) this.shut(i);
  }
  private async talk(i: Isle, s: Said, wait: (ms: number) => Promise<boolean>) {
    this.shut(i);
    if (!(await wait(700))) return;
    const words = s.q.split(" ");
    for (let n = 1; n <= words.length; n++) { i.setVoice({ ...IDLE, k: "listening", heard: words.slice(0, n).join(" ") }); i.setVoiceLevel(0.45 + 0.5 * Math.abs(Math.sin(n * 2.3))); if (!(await wait(170))) return; }
    i.setVoiceLevel(0);
    if (!(await wait(420))) return;
    const acts: Act[] = [];
    for (const text of s.did) { acts.push({ text, state: "run" }); i.setVoice({ ...IDLE, k: "working", heard: s.q, acts: [...acts] }); if (!(await wait(820))) return; acts[acts.length - 1] = { text, state: "done" }; }
    if (s.ask && s.after) {
      const after = s.after;
      i.onVoice = (a) => { i.onVoice = null; if (a !== "stop") i.setVoice({ ...IDLE, k: "done", heard: s.q, say: after[a] }); else i.setVoice(IDLE); };
      return i.setVoice({ ...IDLE, k: "confirm", heard: s.q, acts, ask: s.ask });
    }
    i.setVoice({ ...IDLE, k: "working", heard: s.q, acts: [...acts] });
    if (!(await wait(1100))) return;
    i.setVoice({ ...IDLE, k: "done", heard: s.q, say: s.say });
  }
  /** Puts files on the island's Shelf. Only their names are used. */
  drop(names: string[]) {
    const w = this.win; if (!w) return;
    try { const d = new w.DataTransfer(); for (const n of names) d.items.add(new w.File([""], n)); w.dispatchEvent(new w.DragEvent("drop", { dataTransfer: d })); } catch { /* an old browser: the Shelf stays empty */ }
  }
  look(p: { theme?: string; accent?: string; pages?: string[] }) {
    const w = this.win; if (!w) return;
    if (p.theme) w.postMessage({ isle: "theme", id: p.theme }, "*");
    setTimeout(() => { if (p.accent || p.pages) w.isle!.ctx.update({ ...(p.accent && { accent: p.accent }), ...(p.pages && { pages: p.pages }) }); if (p.pages) w.isle!.reveal(p.pages[0]); }, 30);
  }
}
