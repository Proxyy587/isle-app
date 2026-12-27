// The island's three states and when they change. Pure: time comes in through `schedule`, so tests need no clocks.
//
//   hidden/compact --pointer in zone, after hoverIn--> open --pointer out, after hoverOut--> compact | hidden
//
// "compact" is the live-activity pill (music playing, timer running); with nothing live it falls back to "hidden".

export type IslandState = "hidden" | "compact" | "open";
export type Cancel = () => void;
export type Schedule = (fn: () => void, ms: number) => Cancel;

export interface MachineConfig {
  openOn: "hover" | "click" | "hover+click" | "hotkey";
  hoverInMs: number;
  hoverOutMs: number;
}

/** How long the island stays when it opened itself and the pointer never came. */
export const UNATTENDED_MS = 8000;

export class Machine {
  state: IslandState = "hidden";
  /** The pointer resting on it is what opened it (not a click, a key or Isle itself). */
  hovered = false;
  /** A person opened it (pointer, click or key), not Isle itself. */
  byHand = false;
  private inZone = false;
  private live = false;
  private holds = 0; // dragging, typing, pinned: while > 0 the island never closes
  private pending: Cancel | null = null;

  constructor(
    public cfg: MachineConfig,
    private schedule: Schedule,
    private onChange: (s: IslandState, from: IslandState) => void,
  ) {}

  /** Something is keeping the island open (typing, a pop-up, a pin). */
  get held() { return this.holds > 0; }

  private rest(): IslandState { return this.live ? "compact" : "hidden"; }

  private go(next: IslandState) {
    if (next === this.state) return;
    const from = this.state;
    this.state = next;
    this.onChange(next, from);
  }

  private openByHand() { this.byHand = true; this.go("open"); this.byHand = false; }

  private clear() { this.pending?.(); this.pending = null; }

  /** The pointer entered or left the island plus its hot zone. */
  pointer(inside: boolean) {
    if (inside === this.inZone) return;
    this.inZone = inside;
    this.clear();
    if (inside) {
      if (this.cfg.openOn === "hover" || this.cfg.openOn === "hover+click") {
        if (this.state !== "open") this.pending = this.schedule(() => { this.hovered = true; this.openByHand(); this.hovered = false; }, this.cfg.hoverInMs);
      }
    } else if (this.state === "open") {
      this.pending = this.schedule(() => this.closeNow(), Math.max(this.cfg.hoverOutMs, this.graceUntil - this.now()));
    }
  }

  private graceUntil = 0;
  /**
   * The island just changed size (a tab switch): the dock and the page move under a still pointer, so for a moment
   * "pointer left" only means the layout moved. Closing waits this long; coming back cancels it as usual.
   */
  settle(ms: number) {
    this.graceUntil = this.now() + ms;
    if (this.state === "open" && !this.inZone && this.pending && this.holds === 0) {
      this.clear();
      this.pending = this.schedule(() => this.closeNow(), Math.max(this.cfg.hoverOutMs, ms));
    }
  }
  private now() { return Date.now(); }

  click() {
    if (this.cfg.openOn === "hover" || this.cfg.openOn === "hotkey") return;
    this.clear();
    if (this.state !== "open") this.openByHand();
  }

  /** Fingers are moving on the closed island: do not open under them, wait until they rest. */
  defer(ms: number) {
    if (this.state === "open" || !this.inZone || !this.pending) return;
    this.clear(); this.pending = this.schedule(() => { this.hovered = true; this.openByHand(); this.hovered = false; }, Math.max(this.cfg.hoverInMs, ms));
  }

  /** Hotkey or menu: toggle regardless of mode. */
  toggle() { this.clear(); this.state === "open" ? this.closeNow(true) : this.openByHand(); }

  escape() { if (this.state === "open") this.closeNow(true); }

  /** Something live to show in the pill (music, timer). */
  setLive(live: boolean) {
    this.live = live;
    if (this.state !== "open") this.go(this.rest());
  }

  /** Keep the island open (drag in progress, text field focused, pinned). Returns a release function. */
  hold(): () => void {
    this.holds++;
    this.clear();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.holds--;
      if (this.holds === 0 && !this.inZone && this.state === "open") {
        this.pending = this.schedule(() => this.closeNow(), this.cfg.hoverOutMs);
      }
    };
  }

  /**
   * Isle opened itself (a file drag, an alarm, the tray menu): no delay. Nobody may be pointing at it, and then no
   * "pointer left" will ever come to close it, so it closes by itself after a while.
   */
  openNow() {
    this.clear(); this.go("open");
    if (!this.inZone && this.holds === 0) this.pending = this.schedule(() => this.closeNow(), UNATTENDED_MS);
  }

  private closeNow(force = false) {
    if (this.holds > 0 && !force) return;
    this.go(this.rest());
  }
}
