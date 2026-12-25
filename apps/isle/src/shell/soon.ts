// Says in the closed notch that the next event is near, with a way to join its call.
import { bridge } from "../platform/bridge";
import type { PageCtx } from "../pages/types";
import { joinOf, moments, type Moment } from "../widgets/calendar-model";

const SHOWN = 6000, RECHECK = 5 * 6e4;

export function startSoon(ctx: PageCtx) {
  const told = new Map<string, number>(); let timer = 0, run = 0;
  const again = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void look(), ms) as unknown as number; };
  const press = (m: Moment) => {
    const url = m.events.length === 1 ? joinOf(m.events[0]!) : null;
    if (url) bridge.open(url); else { ctx.goto("calendar"); ctx.alert(m.text); } // alert is what opens a closed island
  };
  // One timer, set for the next moment. Never longer than a few minutes: a timer stands still while the computer sleeps.
  const look = async () => {
    const mine = ++run; clearTimeout(timer);
    if (!ctx.settings.calendarGlance) { again(6e4); return; }
    const list = await bridge.calendar(false).catch(() => null); if (mine !== run) return;
    if (!list || !ctx.settings.calendarGlance) { again(RECHECK); return; }
    const now = Date.now(), { say, next } = moments(list, now, ctx.settings.calendarLead, told);
    for (const [k, t] of told) if (now - t > 2 * 864e5) told.delete(k);
    if (say) {
      for (const k of say.keys) told.set(k, now);
      ctx.glance?.({ id: `calendar:${say.keys[0]}`, icon: say.events.some(joinOf) ? "video" : "calendar", label: say.what, value: say.when, text: say.text, ms: SHOWN, press: () => press(say), loud: true });
    }
    again(Math.min(RECHECK, Math.max(say ? SHOWN + 500 : 250, next === null ? RECHECK : next - now)));
  };
  bridge.onCalendarChange(() => void look());
  void look();
}
