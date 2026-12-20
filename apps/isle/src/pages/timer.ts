import { icons } from "../shell/icons";
import { load, save } from "../shell/store";
import { seg } from "../shell/ui";
import type { Page } from "./types";

// Timer, stopwatch and alarm. Their state lives at module level so a running timer keeps counting (and keeps the pill
// live) while you are on another tab. One 250 ms interval exists only while something runs; the alarm check (15 s)
// only while the alarm is on.
class Counter {
  running = false; startedAt = 0; base = 0; left: number; elapsed = 0;
  constructor(public down: boolean, public len = 300) { this.left = len; }
  value() {
    if (!this.running) return this.down ? this.left : this.elapsed;
    const dt = (performance.now() - this.startedAt) / 1000;
    return this.down ? Math.max(0, this.base - dt) : this.base + dt;
  }
  toggle() {
    if (this.running) { const v = this.value(); this.running = false; if (this.down) this.left = v; else this.elapsed = v; return; }
    if (this.down && this.left <= 0) this.left = this.len;
    this.base = this.down ? this.left : this.elapsed; this.startedAt = performance.now(); this.running = true;
  }
  reset() { this.running = false; this.left = this.len; this.elapsed = 0; }
  set(s: number) { this.len = this.left = s; }
}
const timerC = new Counter(true), stopC = new Counter(false);
const alarm = load<{ time: string; on: boolean; firedOn: string }>("alarm", { time: "07:00", on: false, firedOn: "" });
let handle: number | undefined, alarmHandle: number | undefined;
let notify: (() => void) | null = null, liveCb: ((on: boolean, text: string) => void) | null = null, fire: ((t: string) => void) | null = null;

const fmt = (s: number, ms = false) => {
  const t = ms ? Math.floor(s) : Math.ceil(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const mm = String(m).padStart(2, "0"), ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};
/** Text for the pill and the Home view, or "" when nothing runs. */
export function timerSummary(): string { return timerC.running ? fmt(timerC.value()) : stopC.running ? fmt(stopC.value(), true) : ""; }

function pump() {
  const any = timerC.running || stopC.running;
  if (any && handle === undefined) handle = setInterval(tickAll, 250) as unknown as number;
  if (!any && handle !== undefined) { clearInterval(handle); handle = undefined; }
  notify?.(); liveCb?.(any, timerSummary());
}
function tickAll() {
  if (timerC.running && timerC.value() <= 0) { timerC.running = false; timerC.left = 0; fire?.("Timer done"); pump(); return; }
  notify?.(); liveCb?.(timerC.running || stopC.running, timerSummary());
}
function armAlarm() {
  clearInterval(alarmHandle); alarmHandle = undefined; save("alarm", alarm);
  if (!alarm.on) return;
  alarmHandle = setInterval(() => {
    const d = new Date(), hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, day = d.toDateString();
    if (hm === alarm.time && alarm.firedOn !== day) { alarm.firedOn = day; save("alarm", alarm); fire?.(`Alarm ${alarm.time}`); }
  }, 15_000) as unknown as number;
}
/** Voice (and anything else outside the page) drives the timer through this. The pill stays live even if the Timer page was never opened. */
export function startTimerLive(cb: (on: boolean, text: string) => void) { liveCb = cb; }
export const timerControl = {
  start(seconds?: number) {
    if (seconds) { timerC.running = false; timerC.set(seconds); }
    if (!timerC.running) timerC.toggle();
    pump(); return timerC.len;
  },
  pause() { if (timerC.running) timerC.toggle(); pump(); },
  reset() { timerC.reset(); pump(); },
  add(seconds: number) { if (timerC.running) timerC.base += seconds; else timerC.set(timerC.left + seconds); pump(); },
  left(): { running: boolean; seconds: number } { return { running: timerC.running, seconds: timerC.value() }; },
  stopwatch(cmd: "start" | "stop" | "reset") { if (cmd === "reset") stopC.reset(); else if ((cmd === "start") !== stopC.running) stopC.toggle(); pump(); },
  setAlarm(time: string) { alarm.time = time; alarm.on = true; alarm.firedOn = ""; armAlarm(); notify?.(); },
  alarmOff() { alarm.on = false; armAlarm(); notify?.(); },
};
export function startAlarm(f: (t: string) => void) { fire = f; armAlarm(); }

const shiftAlarm = (mins: number) => {
  const [h, m] = alarm.time.split(":").map(Number) as [number, number];
  const t = (((h * 60 + m + mins) % 1440) + 1440) % 1440;
  alarm.time = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; alarm.firedOn = ""; armAlarm();
};
const showTime = (hm: string, h12: boolean) => { const [h, m] = hm.split(":").map(Number) as [number, number]; return h12 ? `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}` : hm; };
const untilRing = () => {
  const [h, m] = alarm.time.split(":").map(Number) as [number, number], n = new Date(), t = new Date(n); t.setHours(h, m, 0, 0);
  if (t <= n) t.setDate(t.getDate() + 1);
  const mins = Math.round((t.getTime() - n.getTime()) / 60000); return mins >= 60 ? `in ${Math.floor(mins / 60)} h ${mins % 60} min` : `in ${mins} min`;
};

export const timer: Page = {
  id: "timer", name: "Timer", icon: "timer", width: 380, xl: 680,
  mount(el, ctx) {
    let mode = "timer";
    const steps = [[60, "1m"], [300, "5m"], [600, "10m"], [1500, "25m"]].map(([s, l]) => `<button class="chip sm" data-s="${s}">${l}</button>`).join("") + `<button class="chip sm" data-add>+1m</button>`;
    const ring = (k: string) => `<div class="ring" data-ring="${k}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="trk" cx="60" cy="60" r="54" /><circle class="arc" data-arc="${k}" cx="60" cy="60" r="54" pathLength="100" /></svg><div class="rin"><div class="big" data-big="${k}"></div><span class="rsub" data-sub="${k}"></span></div></div>`;
    el.innerHTML = `<div class="timer"><div data-seg style="justify-self:center"></div>
      <div class="tcard main" data-card="timer"><span class="label">Timer</span><div class="tbody">${ring("timer")}<div class="tside"><div class="steps">${steps}</div><div class="ctl"><button class="chip sm" data-reset="timer">Reset</button><button class="play" data-go="timer" aria-label="Start or pause timer"></button></div></div></div></div>
      <div class="tcard" data-card="stopwatch"><span class="label">Stopwatch</span><div class="tbody">${ring("stopwatch")}<div class="tside"><div class="ctl"><button class="chip sm" data-reset="stopwatch">Reset</button><button class="play" data-go="stopwatch" aria-label="Start or pause stopwatch"></button></div></div></div></div>
      <div class="tcard alarm" data-card="alarm"><span class="label">Alarm</span><div class="tbody"><div class="aface"><div class="big" data-big="alarm"></div><span class="rsub" data-anote></span></div><div class="tside"><div class="steps"><button class="chip sm" data-a="-60">−1 h</button><button class="chip sm" data-a="60">+1 h</button><button class="chip sm" data-a="-5">−5 m</button><button class="chip sm" data-a="5">+5 m</button></div><div class="ctl"><button class="sw" role="switch" data-sw aria-label="Alarm on"></button></div></div></div></div></div>`;
    const all = <T extends HTMLElement>(s: string) => [...el.querySelectorAll<T>(s)];
    const modeSeg = seg([{ id: "timer", label: "Timer" }, { id: "stopwatch", label: "Stopwatch" }, { id: "alarm", label: "Alarm" }], mode, (id) => { mode = id; ctx.haptic("tick"); modeSeg.set(id); draw(); });
    el.querySelector("[data-seg]")!.replaceWith(modeSeg.el);
    const draw = () => {
      const x = ctx.expanded();
      modeSeg.el.hidden = x;
      all("[data-card]").forEach((c) => { c.hidden = !x && c.dataset.card !== mode; });
      const tv = timerC.value(), sv = stopC.value();
      const txt = (k: string, v: string) => { const n = el.querySelector<HTMLElement>(`[data-big=${k}]`)!; if (n.textContent !== v) n.textContent = v; n.classList.toggle("long", v.length > 5); };
      txt("timer", fmt(tv)); txt("stopwatch", fmt(sv, true)); txt("alarm", showTime(alarm.time, ctx.settings.hour12));
      const arc = (k: string, frac: number) => el.querySelector<SVGElement>(`[data-arc=${k}]`)!.style.strokeDasharray = `${Math.max(0, Math.min(1, frac)) * 100} 100`;
      arc("timer", timerC.len ? tv / timerC.len : 0); arc("stopwatch", stopC.running || sv > 0 ? ((sv % 60) / 60) || 0.0001 : 0);
      el.querySelector<HTMLElement>("[data-ring=timer]")!.classList.toggle("live", timerC.running);
      el.querySelector<HTMLElement>("[data-ring=stopwatch]")!.classList.toggle("live", stopC.running);
      el.querySelector("[data-sub=timer]")!.textContent = timerC.running ? "left" : tv <= 0 ? "done" : tv === timerC.len ? `of ${fmt(timerC.len)}` : "paused";
      el.querySelector("[data-sub=stopwatch]")!.textContent = stopC.running ? "running" : sv > 0 ? "paused" : "ready";
      el.querySelector("[data-big=timer]")!.classList.toggle("dimmed", !timerC.running && tv === timerC.len);
      el.querySelector("[data-go=timer]")!.innerHTML = timerC.running ? icons.pause : icons.play;
      el.querySelector("[data-go=stopwatch]")!.innerHTML = stopC.running ? icons.pause : icons.play;
      el.querySelector("[data-sw]")!.setAttribute("aria-checked", String(alarm.on));
      el.querySelector("[data-anote]")!.textContent = alarm.on ? `Rings daily, ${untilRing()}` : "Off";
      all("[data-s]").forEach((b) => b.setAttribute("aria-pressed", String(!timerC.running && Number(b.dataset.s) === timerC.len)));
    };
    notify = draw; liveCb = (on, text) => ctx.live("timer", on, text); draw();
    const off = ctx.onExpand(() => { draw(); modeSeg.place(); });
    el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!b) return;
      const d = b.dataset;
      if (d.go) { (d.go === "timer" ? timerC : stopC).toggle(); ctx.haptic("snap"); pump(); }
      else if (d.reset) { (d.reset === "timer" ? timerC : stopC).reset(); pump(); }
      else if (d.s) { if (!timerC.running) { timerC.set(Number(d.s)); ctx.haptic("tick"); draw(); } }
      else if ("add" in d) { if (timerC.running) timerC.base += 60; else timerC.set(timerC.left + 60); draw(); }
      else if (d.a) { shiftAlarm(Number(d.a)); ctx.haptic("tick"); draw(); }
      else if ("sw" in d) { alarm.on = !alarm.on; alarm.firedOn = ""; armAlarm(); ctx.haptic("snap"); draw(); }
    });
    return () => { notify = null; off(); };
  },
};
