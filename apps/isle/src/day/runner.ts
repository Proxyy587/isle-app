// Watches the clock, the battery and the devices, and says or does what was asked for. It sleeps while there is nothing to
// wait for: one timer for the next reminder, and a look every half minute only while a rule needs one.
import { bridge } from "../platform/bridge";
import type { PageCtx } from "../pages/types";
import { chime } from "../shell/chime";
import { notices } from "../shell/notices";
import { load, save } from "../shell/store";
import type { Call } from "../voice/lines";
import { short } from "./brief";
import { due, hits, low, type Rule, type Seen } from "./rules";
import { AGAIN, later, looked, waiting, words } from "./waiting";
import { DAY_EVENT, calmUntil, dayNow, rules, setTasks, tasks } from "./store";
import { clock } from "../widgets/calendar-model";
import { sayWhen } from "./when";

const LOOK = 30_000, FAR = 5 * 60_000;
export function startDay(ctx: PageCtx, act: (steps: Call[]) => Promise<string>, /** Opens the island there; ctx.goto only turns the page. */ show: (id: string) => void) {
  const seen: Seen = { battery: new Set(), days: new Map() }; let next = 0, beat = 0;
  const say = (id: string, text: string, press: () => void) => {
    notices.add(text); if (ctx.settings.chime) void chime();
    ctx.glance?.({ id, icon: "bell", label: text, text, ms: 12_000, loud: true, press });
  };
  // ---- reminders: one stays in the notch until it is looked at, and the bell rings again for one that is not
  let shown = false, again = 0;
  const ring = (n: number, quiet = false) => {
    const l = waiting(tasks()); clearTimeout(again); if (!l.length) return; shown = true; if (ctx.settings.chime && !quiet) void chime(0.24);
    const text = words(l), at = Math.max(...l.map((t) => t.at!));
    ctx.glance?.({ id: "remind", icon: "bell", label: text, value: Date.now() - at < 50_000 ? "Now" : clock(at, ctx.settings.hour12), text, ms: 12_000, loud: true, stay: true, press: () => { setTasks(looked(tasks())); show("tasks"); },
      acts: [{ label: "Done", run: () => setTasks(tasks().map((t) => (l.some((x) => x.id === t.id) ? { ...t, done: true, doneAt: Date.now(), seen: true } : t))) }, { label: "In 10 min", run: () => setTasks(l.reduce((all, t) => later(all, t.id, Date.now()), tasks())) }] });
    const wait = AGAIN[n]; if (wait) again = setTimeout(() => ring(n + 1), n ? wait - AGAIN[n - 1]! : wait) as unknown as number;
  };
  const remind = () => {
    clearTimeout(next); const now = Date.now(), l = tasks(), ready = l.filter((t) => t.at && !t.done && !t.told && t.at <= now), wait = Math.min(...l.filter((t) => t.at && !t.done && !t.told && t.at > now).map((t) => t.at!));
    if (ready.length) { setTasks(l.map((t) => (ready.includes(t) ? { ...t, told: true } : t))); notices.add(words(ready)); ring(0); return; }
    if (shown && !waiting(l).length) { shown = false; clearTimeout(again); ctx.endGlance?.("remind"); } // done, moved or removed in the list // setTasks brings us back here
    if (Number.isFinite(wait)) next = setTimeout(remind, Math.min(FAR, Math.max(250, wait - now))) as unknown as number; // a timer stands still while the computer sleeps
  };
  addEventListener("isle:tasks", remind);
  // ---- rules
  const fire = async (l: Rule[]) => { for (const r of l) { if (r.say) say("rule", r.say, () => show("rules")); if (r.steps?.length) { const bad = await act(r.steps).catch((e) => String(e)); if (bad) say("rule", bad.slice(0, 120), () => show("rules")); } } };
  const look = async () => {
    const l = rules(); void fire(due(l, new Date(), seen));
    if (l.some((r) => !r.off && r.when.on === "battery")) { const b = await bridge.battery().catch(() => null); if (b) void fire(low(l, Math.round(b.percent), b.charging, seen)); }
  };
  const plan = () => { clearInterval(beat); beat = 0; if (rules().some((r) => !r.off && (r.when.on === "time" || r.when.on === "battery"))) { beat = setInterval(() => void look(), LOOK) as unknown as number; void look(); } };
  addEventListener(DAY_EVENT, plan); bridge.onSystem((e) => { const l = hits(rules(), e); if (l.length) void fire(l); });
  // ---- the morning: once a day, when the computer is first used after five, and only when there is something to say
  let checked = 0;
  const morning = async () => {
    const now = new Date(), day = now.toDateString(); if (!ctx.settings.morningBrief || now.getHours() < 5 || now.getHours() >= 12 || load("morning", "") === day || Date.now() - checked < 60_000) return;
    checked = Date.now(); const s = short(await dayNow()); if (load("morning", "") === day) return; save("morning", day); if (s && !calmUntil()) ctx.glance?.({ id: "morning", icon: "sun", label: "Good morning", sub: s, text: `Good morning. ${s} today`, ms: 7000, loud: true, press: () => show("day") });
  };
  bridge.onPointer((p) => { if (p.inside) void morning(); }); setTimeout(() => void morning(), 8000);
  // ---- files that finished downloading
  bridge.onDownload((f) => ctx.glance?.({ id: "download", icon: "receive", label: f.name, text: `${f.name} is downloaded`, ms: 6000, loud: true, press: () => bridge.reveal(f.path) }));
  ring(AGAIN.length, true); remind(); plan(); // one that was waiting when Isle closed still is
}
export const remindText = (text: string, at: number, h12: boolean) => `${text}, ${sayWhen(at, Date.now(), h12)}`;
