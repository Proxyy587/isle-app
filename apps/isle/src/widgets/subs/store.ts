// The subscriptions of this computer, the rates to add them up with, and the word in the closed notch before one renews.
// Nothing here leaves the computer: with more than one currency the day's table of rates is fetched, and that is all.
import type { PageCtx } from "../../pages/types";
import type { Rates } from "../../day/money";
import { calmUntil, lastRates, ratesToday } from "../../day/store";
import { notices } from "../../shell/notices";
import { load, save } from "../../shell/store";
import { MOST, addDays, byNext, clean, dayOf, daysTo, dueSoon, everyText, homeOf, keepDay, mixed, money, nextOf, notice, perMonth, perYear, soonText, sumText, total, type Sub, type Unit } from "./model";

export const SUBS_EVENT = "isle:subs", KEY = "subs";
const tell = () => window.dispatchEvent(new Event(SUBS_EVENT));
export const today = () => dayOf(new Date());
export const subs = (): Sub[] => { const l = load<unknown>(KEY, []); return Array.isArray(l) ? l.map(clean).filter((s): s is Sub => !!s) : []; };
export function setSubs(l: Sub[]): boolean { const ok = save(KEY, l); tell(); return ok; }
/** A new one, or a changed one under its id. False when there is no room. */
export function putSub(s: Sub): boolean {
  const l = subs(), i = l.findIndex((x) => x.id === s.id); if (i < 0 && l.length >= MOST) return false; return setSubs(i < 0 ? [...l, s] : l.map((x) => (x.id === s.id ? s : x)));
}
/** Two that are added in the same moment still get ids of their own. */
export const newId = () => Math.max(Date.now(), ...subs().map((s) => s.id + 1));

// ---- currencies
const LAND: Record<string, string> = { US: "USD", GB: "GBP", IN: "INR", JP: "JPY", CN: "CNY", KR: "KRW", CA: "CAD", AU: "AUD", NZ: "NZD", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", IS: "ISK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", TR: "TRY", IL: "ILS", ZA: "ZAR", BR: "BRL", MX: "MXN", SG: "SGD", HK: "HKD", TH: "THB", MY: "MYR", ID: "IDR", PH: "PHP" };
const EURO = "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ");
/** The one of the country this computer is set to. */
function landCur(): string {
  const land = navigator.language?.split("-").find((p) => /^[A-Z]{2}$/.test(p)) ?? ""; return LAND[land] ?? (EURO.includes(land) ? "EUR" : "USD");
}
/** What the sums are in, and a price without a currency. */
export const home = (l = subs()) => { const c = load<unknown>("subs.home", ""); return l.length ? homeOf(l, typeof c === "string" ? c : "") : landCur(); };
export const ownCur = () => home();
export const setHome = (c: string) => { save("subs.home", c); tell(); };
export const rates = (): Rates | null => lastRates();
let asked = 0;
/** Only when there is something to convert, and not again and again while it does not work. */
export async function freshRates(l = subs()): Promise<void> {
  if (!mixed(l) || Date.now() - asked < 30 * 6e4) return; asked = Date.now(); const was = JSON.stringify(lastRates()), r = await ratesToday(); if (JSON.stringify(r) !== was) tell();
}

// ---- the notice
const LOOK = 5 * 6e4, FROM = 9, TO = 22;
/** Once, at the start. `open` opens the notch where the subscriptions are. */
export function startSubs(ctx: PageCtx, open: () => void) {
  const look = () => {
    const now = new Date(), h = now.getHours(); if (!ctx.settings.subsGlance || h < FROM || h >= TO || calmUntil()) return; // it waits for the end of quiet time
    const l = subs(); if (!l.length) return; const day = dayOf(now), had = load<unknown>("subs.told", []), told = (Array.isArray(had) ? had : []).filter((t): t is string => typeof t === "string");
    const due = dueSoon(l, day, ctx.settings.subsLead, told), n = notice(due, day, home(l), rates()); if (!n) return;
    const now1 = due.filter((x) => x.day === due[0]!.day); save("subs.told", [...told.filter((t) => daysTo(t.split(":")[1] ?? day, day) <= 1), ...now1.map((x) => `${x.s.id}:${x.day}`)]);
    notices.add(n.text); ctx.glance?.({ id: "subs", icon: "card", label: n.label, value: n.value, text: n.text, ms: 8000, loud: true, press: open });
  };
  setTimeout(look, 12_000); setInterval(look, LOOK);
}

// ---- for Skipper
/** Added, or the price and cycle of one with that name changed. Without a day it renews one cycle from today. */
export function addSaid(a: { name: string; price: number; cur?: string | null; every?: number; unit?: Unit; day?: string | null }): { s: Sub; isNew: boolean } | null {
  const l = subs(), t = today(), had = l.find((s) => same(s.name, a.name)), unit = a.unit ?? had?.unit ?? "month", every = a.every ?? (a.unit ? 1 : had?.every ?? 1), id = had?.id ?? newId();
  const at = a.day ? { from: a.day } : had ? keepDay(had, nextOf(had, t), nextOf(had, t)) : { from: nextOf({ id, name: a.name, price: 0, cur: "USD", every, unit, from: t }, addDays(t, 1)) };
  const s = clean({ id, name: had?.name ?? a.name, price: a.price, cur: a.cur || had?.cur || ownCur(), every, unit, ...at }); if (!s || !putSub(s)) return null; void freshRates(); return { s, isNew: !had };
}
const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim(), same = (a: string, b: string) => plain(a) === plain(b);
export function dropSaid(name: string): Sub | null { const l = subs(), n = plain(name), s = n ? l.find((x) => plain(x.name) === n) ?? (l.filter((x) => plain(x.name).includes(n)).length === 1 ? l.find((x) => plain(x.name).includes(n))! : null) : null; if (!s) return null; setSubs(l.filter((x) => x !== s)); return s; }
/** All of them in words, and what they come to. */
export async function saySubs(): Promise<{ say: string; data: string } | null> {
  const l = subs(), t = today(); if (!l.length) return null; await freshRates(l); const h = home(l), r = rates(), a = byNext(l, t)[0]!;
  const m = sumText(total(l.map((s) => ({ n: perMonth(s), cur: s.cur })), h, r)), y = sumText(total(l.map((s) => ({ n: perYear(s), cur: s.cur })), h, r), true);
  return { say: `Your subscriptions cost ${m} a month, ${y} a year. ${a.s.name} is next, ${soonText(a.day, t)}.`, data: [`${m} a month, ${y} a year`, ...byNext(l, t).map((x) => `${x.s.name}: ${money(x.s.price, x.s.cur)} ${everyText(x.s)}, next ${x.day}`)].join("\n") };
}
