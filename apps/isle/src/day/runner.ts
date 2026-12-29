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
import { DAY_EVENT, calmUntil, dayNow, rules, setTasks, tasks } from "./store";
import { sayWhen } from "./when";

const LOOK = 30_000, FAR = 5 * 60_000;
export function startDay(ctx: PageCtx, act: (steps: Call[]) => Promise<string>) {
  const seen: Seen = { battery: new Set(), days: new Map() }; let next = 0, beat = 0;
  const say = (id: string, text: string, press: () => void) => {
    notices.add(text); if (ctx.settings.chime) void chime();
    ctx.glance?.({ id, icon: "bell", label: text, value: id === "remind" ? "Now" : undefined, text, ms: 12_000, loud: true, press });
  };
  // ---- reminders
  const remind = () => {
    clearTimeout(next); const now = Date.now(), l = tasks(), ready = l.filter((t) => t.at && !t.done && !t.told && t.at <= now), wait = Math.min(...l.filter((t) => t.at && !t.done && !t.told && t.at > now).map((t) => t.at!));
    if (ready.length) { setTasks(l.map((t) => (ready.includes(t) ? { ...t, told: true } : t))); say("remind", ready.length === 1 ? ready[0]!.text : `${ready.length} reminders`, () => ctx.goto("tasks")); return; } // setTasks brings us back here
    if (Number.isFinite(wait)) next = setTimeout(remind, Math.min(FAR, Math.max(250, wait - now))) as unknown as number; // a timer stands still while the computer sleeps
  };
  addEventListener("isle:tasks", remind);
  // ---- rules
  const fire = async (l: Rule[]) => { for (const r of l) { if (r.say) say("rule", r.say, () => ctx.goto("rules")); if (r.steps?.length) { const bad = await act(r.steps).catch((e) => String(e)); if (bad) say("rule", bad.slice(0, 120), () => ctx.goto("rules")); } } };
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
    checked = Date.now(); const s = short(await dayNow()); if (load("morning", "") === day) return; save("morning", day); if (s && !calmUntil()) ctx.glance?.({ id: "morning", icon: "sun", label: "Good morning", sub: s, text: `Good morning. ${s} today`, ms: 7000, loud: true, press: () => ctx.goto("day") });
  };
  bridge.onPointer((p) => { if (p.inside) void morning(); }); setTimeout(() => void morning(), 8000);
  // ---- files that finished downloading
  bridge.onDownload((f) => ctx.glance?.({ id: "download", icon: "receive", label: f.name, text: `${f.name} is downloaded`, ms: 6000, loud: true, press: () => bridge.reveal(f.path) }));
  remind(); plan();
}
export const remindText = (text: string, at: number, h12: boolean) => `${text}, ${sayWhen(at, Date.now(), h12)}`;
