// Subscriptions as plain rules: when each one renews, and what they cost. Days are "2027-01-31" and are counted in UTC, so a
// change to summer time never moves one. Different currencies are only ever added up through a rate. No DOM, no storage.
import { CODES, type Rates } from "../../day/money";

export type Unit = "day" | "week" | "month" | "year";
export const UNITS: Unit[] = ["week", "month", "year", "day"];
export interface Sub {
  id: number; name: string; price: number; cur: string;
  every: number; unit: Unit;
  /** A day it renews on. The later ones are counted from here, and there are none before it. */
  from: string;
  /** The day of the month it is meant to be on, when `from` is in a month too short for it: 31, 30 or 29. */
  dom?: number;
}
export const MOST = 100, MAX_PRICE = 1e9;
const MAX_EVERY: Record<Unit, number> = { day: 3650, week: 520, month: 120, year: 10 };

// ---- days
const DAY = 864e5, pad = (n: number) => String(n).padStart(2, "0");
const ms = (day: string) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y!, m! - 1, d!); };
const iso = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const isDay = (v: unknown): v is string => typeof v === "string" && /^(?:19|20|21)\d\d-\d\d-\d\d$/.test(v) && iso(ms(v)) === v;
/** The day it is where the person is. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (day: string, n: number) => iso(ms(day) + n * DAY);
export const daysTo = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);
const monthDays = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const parts = (day: string) => day.split("-").map(Number) as [number, number, number];
/** `n` months on, on the day it is meant to be or the last one of a shorter month. */
export function addMonths(day: string, n: number, dom = parts(day)[2]): string {
  const [y, m] = parts(day), k = y * 12 + (m - 1) + n, yy = Math.floor(k / 12), mm = k - yy * 12; return `${yy}-${pad(mm + 1)}-${pad(Math.min(dom, monthDays(yy, mm)))}`;
}
/** The k-th renewal counted from `from`. Always from there, so a short month never pulls the later ones forward. */
const at = (s: Sub, k: number) => (s.unit === "day" ? addDays(s.from, k * s.every) : s.unit === "week" ? addDays(s.from, k * s.every * 7) : addMonths(s.from, k * s.every * (s.unit === "year" ? 12 : 1), s.dom));
const firstK = (s: Sub, day: string) => {
  // a guess that is never too late, and never before the day it begins
  let k = Math.max(0, Math.floor(daysTo(s.from, day) / (s.every * { day: 1, week: 7, month: 31, year: 366 }[s.unit]))); while (at(s, k) < day) k++; return k;
};
/** The first renewal on or after that day. */
export const nextOf = (s: Sub, today: string) => at(s, firstK(s, today));
/** Every renewal from `a` up to and with `b`. */
export function between(s: Sub, a: string, b: string): string[] { const out: string[] = []; for (let k = firstK(s, a), d = at(s, k); d <= b && out.length < 800; d = at(s, ++k)) out.push(d); return out; }
export const byNext = (l: Sub[], today: string) => l.map((s) => ({ s, day: nextOf(s, today) })).sort((a, b) => a.day.localeCompare(b.day) || b.s.price - a.s.price || a.s.name.localeCompare(b.s.name));

// ---- money
/** How often in an average year, leap years counted in. */
const PER_YEAR: Record<Unit, number> = { day: 365.2425, week: 365.2425 / 7, month: 12, year: 1 };
export const perYear = (s: Sub) => (s.price * PER_YEAR[s.unit]) / s.every;
export const perMonth = (s: Sub) => perYear(s) / 12;
export const change = (n: number, from: string, to: string, r: Rates | null): number | null => { if (from === to) return n; const a = r?.rates[from], b = r?.rates[to]; return a && b ? (n / a) * b : null; };
/** A sum in one currency, and next to it what there is no rate for, each in its own. */
export interface Sum { n: number; cur: string; /** Something in it was converted. */ about: boolean; rest: { n: number; cur: string }[] }
export function total(l: { n: number; cur: string }[], home: string, r: Rates | null): Sum {
  const rest = new Map<string, number>(); let n = 0, about = false;
  for (const x of l) { const v = change(x.n, x.cur, home, r); if (v === null) rest.set(x.cur, (rest.get(x.cur) ?? 0) + x.n); else { n += v; about ||= x.cur !== home; } }
  const more = [...rest].map(([cur, v]) => ({ cur, n: v }));
  return !n && !l.some((x) => x.cur === home) && more.length ? { ...more[0]!, about: false, rest: more.slice(1) } : { n, cur: home, about, rest: more };
}
/** The currency the sums are in: the one chosen, as long as it is used; else the one most of them have. */
export function homeOf(l: Sub[], chosen: string): string {
  if (chosen && l.some((s) => s.cur === chosen)) return chosen; const n = new Map<string, number>(); for (const s of l) n.set(s.cur, (n.get(s.cur) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (CODES.includes(chosen) ? chosen : "USD");
}
export const mixed = (l: Sub[]) => new Set(l.map((s) => s.cur)).size > 1;
/** "$15.99", "€12", "₹1,499". Cents only when there are any. */
export function cash(n: number, cur: string, whole = false): string {
  const none = whole || Math.abs(n - Math.round(n)) < 0.005;
  try { return new Intl.NumberFormat("en", { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", ...(none ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) }).format(n); } catch { return `${n.toFixed(none ? 0 : 2)} ${cur}`; }
}
/** With the sign of dollars that are not those of the United States, and crowns that are not all the same, told apart. */
const SAME = new Set(["AUD", "CAD", "HKD", "MXN", "NZD", "SGD", "DKK", "NOK", "SEK", "ISK", "CNY"]);
export const money = (n: number, cur: string, whole = false) => (SAME.has(cur) ? `${new Intl.NumberFormat("en", n % 1 && !whole ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }).format(n)} ${cur}` : cash(n, cur, whole));
export const sumText = (s: Sum, whole = false) => [`${s.about ? "about " : ""}${money(s.n, s.cur, whole)}`, ...s.rest.map((x) => money(x.n, x.cur, whole))].join(" + ");

// ---- words
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "12 Jan", and the year when it is not this one's next twelve months. */
export const dayText = (day: string, today: string) => { const [y, m, d] = parts(day), far = daysTo(today, day); return `${d} ${MONTHS[m - 1]}${far < 0 || far > 330 ? ` ${y}` : ""}`; };
export const soonText = (day: string, today: string) => { const n = daysTo(today, day); return n === 0 ? "today" : n === 1 ? "tomorrow" : n < 60 ? `in ${n} days` : n < 335 ? `in ${Math.round(n / 30.44)} months` : n < 550 ? "in a year" : `in ${Math.round(n / 365.25)} years`; };
export const everyText = (s: { every: number; unit: Unit }) => (s.every === 1 ? `every ${s.unit}` : `every ${s.every} ${s.unit}s`);

// ---- what the picture shows
export interface Isle { /** 0 to 1 along the line. */ x: number; day: string; subs: Sub[]; sum: Sum; /** 0 to 1, by what it costs. */ size: number }
/** Single charges differ a lot, so those are drawn closer together; whole months are in proportion. */
const sized = (l: Omit<Isle, "size">[], shape = Math.sqrt): Isle[] => { const top = Math.max(...l.map((i) => i.sum.n), 0); return l.map((i) => ({ ...i, size: top > 0 ? shape(i.sum.n / top) : 0 })); };
export const AHEAD = 30;
/** The next thirty days: one island for each day something renews. */
export function month(l: Sub[], today: string, home: string, r: Rates | null): Isle[] {
  const by = new Map<string, Sub[]>(), end = addDays(today, AHEAD); for (const s of l) for (const d of between(s, today, end)) by.set(d, [...(by.get(d) ?? []), s]);
  return sized([...by].sort(([a], [b]) => a.localeCompare(b)).map(([day, subs]) => ({ x: daysTo(today, day) / AHEAD, day, subs: [...subs].sort((a, b) => (change(b.price, b.cur, home, r) ?? 0) - (change(a.price, a.cur, home, r) ?? 0)), sum: total(subs.map((s) => ({ n: s.price, cur: s.cur })), home, r) })));
}
/** Twelve months from this one on; this one only from today. `day` is the first of each. */
export function year(l: Sub[], today: string, home: string, r: Rates | null): Isle[] {
  const first = `${today.slice(0, 7)}-01`;
  return sized(Array.from({ length: 12 }, (_, i) => {
    const day = addMonths(first, i), last = addDays(addMonths(first, i + 1), -1), hits = l.map((s) => ({ s, n: between(s, i ? day : today, last).length })).filter((x) => x.n);
    return { x: (i + 0.5) / 12, day, subs: hits.map((h) => h.s), sum: total(hits.map((h) => ({ n: h.s.price * h.n, cur: h.s.cur })), home, r) };
  }), (x) => x);
}

// ---- what to say before one renews
/** Those renewing in exactly this many days or less that were not told yet. `told` holds "id:day". */
export const dueSoon = (l: Sub[], today: string, lead: number, told: string[]) => byNext(l, today).filter((x) => daysTo(today, x.day) <= lead && !told.includes(`${x.s.id}:${x.day}`));
export function notice(l: { s: Sub; day: string }[], today: string, home: string, r: Rates | null): { label: string; value: string; text: string } | null {
  const a = l[0]; if (!a) return null; const same = l.filter((x) => x.day === a.day), when = soonText(a.day, today), names = same.length === 1 ? a.s.name : same.length === 2 ? `${a.s.name} and ${same[1]!.s.name}` : `${a.s.name} and ${same.length - 1} more`, sum = sumText(total(same.map((x) => ({ n: x.s.price, cur: x.s.cur })), home, r));
  return { label: `${names}, ${sum}`, value: when[0]!.toUpperCase() + when.slice(1), text: `${names} ${same.length === 1 ? "renews" : "renew"} ${when}, ${sum}` };
}

// ---- reading what was typed
const SIGNS: [RegExp, string][] = [[/^(?:us\$|\$)$/i, "USD"], [/^€$/, "EUR"], [/^£$/, "GBP"], [/^₹$/, "INR"], [/^¥$/, "JPY"], [/^₩$/, "KRW"], [/^(?:c\$|ca\$)$/i, "CAD"], [/^(?:a\$|au\$)$/i, "AUD"], [/^r\$$/i, "BRL"], [/^(?:dollars?|bucks?)$/i, "USD"], [/^euros?$/i, "EUR"], [/^(?:pounds?|quid)$/i, "GBP"], [/^(?:rupees?|rs\.?)$/i, "INR"], [/^yen$/i, "JPY"], [/^zł$/i, "PLN"]];
export const curOf = (t: string): string | null => { const s = t.trim(); return SIGNS.find(([r]) => r.test(s))?.[1] ?? (CODES.includes(s.toUpperCase()) ? s.toUpperCase() : null); };
/** 1,499.50 and 1.499,50 and 12,99. */
function figure(t: string): number | null {
  const s = t.replace(/[\s']/g, ""); if (!/^\d[\d.,]*$/.test(s)) return null; const c = s.lastIndexOf(","), d = s.lastIndexOf("."), mark = c >= 0 && d >= 0 ? Math.max(c, d) : c >= 0 ? (/,\d{3}$/.test(s) ? -1 : c) : d >= 0 && /^\d{1,3}(?:\.\d{3}){2,}$/.test(s) ? -1 : d;
  const n = Number(mark < 0 ? s.replace(/[.,]/g, "") : `${s.slice(0, mark).replace(/[.,]/g, "") || "0"}.${s.slice(mark + 1)}`); return Number.isFinite(n) && n <= MAX_PRICE ? n : null;
}
/** "$15.99", "12,50 €", "499 INR", "15". */
export function readPrice(t: string): { n: number; cur: string | null } | null {
  const m = t.trim().match(/^([^\d\s.,]{0,4})\s*(\d[\d.,']*)\s*([^\d\s]{0,8})$/); if (!m || (m[1] && m[3])) return null; const sign = m[1] || m[3], cur = sign ? curOf(sign) : null, n = figure(m[2]!); return n === null || (sign && !cur) ? null : { n, cur };
}
const monthOf = (t: string) => { const s = t.toLowerCase(); return s.length < 3 ? -1 : MONTH_NAMES.findIndex((m) => m.toLowerCase().startsWith(s) || (s === "sept" && m === "September")); };
/** "12 Jan", "jan 12 2027", "the 12th", "tomorrow", "in 5 days", "2027-01-12". A day without its year is the next one there is. */
export function readDay(t: string, today: string): string | null {
  const s = t.trim().toLowerCase().replace(/^(?:on |from |the |next )+/, "").replace(/(\d)(?:st|nd|rd|th)\b/g, "$1").replace(/\bof\b|,/g, " ").replace(/\s+/g, " ").trim(); let m: RegExpMatchArray | null;
  if (isDay(s as unknown)) return s; if (s === "today") return today; if (s === "tomorrow") return addDays(today, 1);
  if ((m = s.match(/^in (\d{1,3}) days?$/))) return addDays(today, Number(m[1]));
  const [y, mo] = parts(today), make = (yy: number, mm: number, d: number) => { const v = `${yy}-${pad(mm + 1)}-${pad(d)}`; return isDay(v) ? v : null; };
  if ((m = s.match(/^(\d{1,2})$/))) { for (let i = 0; i < 3; i++) { const k = mo - 1 + i, v = make(y + Math.floor(k / 12), k % 12, Number(m[1])); if (v && v >= today) return v; } return null; }
  m = s.match(/^(\d{1,2}) ([a-z]{3,9})\.?(?: (\d{4}))?$/) ?? (() => { const x = s.match(/^([a-z]{3,9})\.? (\d{1,2})(?: (\d{4}))?$/); return x ? ([x[0], x[2], x[1], x[3]] as unknown as RegExpMatchArray) : null; })(); if (!m) return null;
  const mm = monthOf(m[2]!), d = Number(m[1]); if (mm < 0) return null; if (m[3]) return make(Number(m[3]), mm, d);
  for (let i = 0; i < 9; i++) { const v = make(y + i, mm, d); if (v && v >= today) return v; } return null;
}
const WORD_N: Record<string, number> = { a: 1, an: 1, one: 1, per: 1, each: 1, every: 1, two: 2, other: 2, second: 2, three: 3, third: 3, four: 4, six: 6, ten: 10, twelve: 12 };
const ONE: Record<string, [number, Unit]> = { daily: [1, "day"], weekly: [1, "week"], fortnightly: [2, "week"], biweekly: [2, "week"], monthly: [1, "month"], quarterly: [3, "month"], yearly: [1, "year"], annually: [1, "year"], annual: [1, "year"] };
const CYCLE = /(?:\b|(?=\/))(?:(daily|weekly|fortnightly|biweekly|monthly|quarterly|yearly|annually|annual)|(?:(?:a|an|per|each|every|\/)\s?)(?:(\d{1,3}|other|second|third|two|three|four|six|ten|twelve)\s)?(day|week|month|mo|year|yr)s?)\b/i;
const CUR = String.raw`[$€£₹¥₩]|zł|rs\b\.?|[a-z]{3,7}\b`, FIG = String.raw`\d[\d.,]*\d|\d`;
const PRICE = new RegExp(String.raw`(?<![\p{L}\d.,])(?:([$€£₹¥₩]|[ACR]\$|CA\$|AU\$|US\$|rs\.?)\s?(${FIG})|(${FIG})(?:\s?(${CUR}))?)(?![\p{L}\d])`, "giu");
const MON = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)", YEAR = String.raw`(?:,? 20\d\d(?!\s?(?:€|£|₹|rs\b|rupees?|dollars?|euros?|pounds?|yen|usd|eur|gbp|inr|jpy)))?`, LEAD = String.raw`(?:(?:starting|renews?|renewing|next|due|from|on|since)\s+)`;
/** A day with its month is known anywhere in the line; one without it only after a word such as "from". */
const WHEN = new RegExp(String.raw`\s(?:${LEAD}*(?:the )?(\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MON}\b${YEAR}|${MON}\.? \d{1,2}(?:st|nd|rd|th)?\b(?![.,]\d)${YEAR})|${LEAD}+(?:the )?(\d{4}-\d\d-\d\d|\d{1,2}(?:st|nd|rd|th)|today|tomorrow|in \d{1,3} days?))(?=[\s,])`, "i");
export interface Said { name: string; price: number; cur: string | null; every: number; unit: Unit; day: string | null }
/** "Netflix, 15 dollars a month from 12 January", in any order. Null unless a name, a price and how often are all there. With `loose`
 *  a price that says its currency is enough, and it is every month: "Netflix from 14th jan 300rs". */
export function readLine(t: string, today: string, loose = false): Said | null {
  let s = ` ${t.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "")} `, day: string | null = null;
  const c = s.match(CYCLE); if (!c && !loose) return null; const [every, unit]: [number, Unit] = !c ? [1, "month"] : c[1] ? ONE[c[1].toLowerCase()]! : [c[2] ? WORD_N[c[2].toLowerCase()] ?? Number(c[2]) : 1, ({ mo: "month", yr: "year" } as Record<string, Unit>)[c[3]!.toLowerCase()] ?? (c[3]!.toLowerCase() as Unit)];
  if (c) s = s.replace(c[0], " ¦ ");
  const w = s.match(WHEN); if (w && (day = readDay((w[1] ?? w[2])!, today))) s = s.replace(w[0], " ¦");
  else { const on = s.match(/\b(?:(?:starting|renews?|renewing|next|due|from|on|since)\s+)+((?:the )?[\w ,-]{1,24}?)\s*$/i) ?? s.match(/\s(tomorrow|today)\s*$/i); if (on) { day = readDay(on[1]!, today); if (!day) return null; s = s.slice(0, on.index); } }
  // the number that says its currency; else the last one that stands alone, as in "Office 365, 10 a month"
  const all = [...s.matchAll(PRICE)], own = (m: RegExpMatchArray) => (m[1] ? curOf(m[1]) : m[4] ? curOf(m[4]) : null), p = all.find(own) ?? (c ? all.filter((m) => !m[1]).pop() : undefined); if (!p) return null;
  const cur = own(p), price = figure(p[2] ?? p[3]!); if (price === null) return null;
  const end = p.index + (cur || !p[4] ? p[0].length : p[3]!.length); s = `${s.slice(0, p.index)} ¦ ${s.slice(end)}`;
  const name = s.replace(/¦/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:(?:for|at|of|is)\b|,|-)\s*|\s*(?:,|-|:|\b(?:for|at|is|costs?|of|and|which|that))*\s*$/gi, "").replace(/\s*,\s*,?\s*/g, " ").trim();
  return name && /\p{L}|\d/u.test(name) ? { name: name.slice(0, 60), price, cur, every, unit, day } : null;
}

// ---- made safe
export const clampEvery = (n: number, unit: Unit) => Math.min(MAX_EVERY[unit], Math.max(1, Math.round(n) || 1));
/** What was stored or given, as a subscription, or null when it is none. */
export function clean(v: unknown): Sub | null {
  const o = v as Partial<Sub> | null; if (!o || typeof o !== "object" || typeof o.name !== "string" || typeof o.price !== "number" || !Number.isFinite(o.price) || o.price < 0 || o.price > MAX_PRICE || !isDay(o.from) || !UNITS.includes(o.unit as Unit) || typeof o.id !== "number" || !CODES.includes(o.cur as string)) return null;
  const name = o.name.replace(/\s+/g, " ").trim().slice(0, 60), d = parts(o.from)[2]; if (!name) return null;
  return { id: o.id, name, price: o.price, cur: o.cur!, every: clampEvery(Number(o.every), o.unit!), unit: o.unit!, from: o.from, ...(typeof o.dom === "number" && o.dom > d && o.dom <= 31 ? { dom: Math.floor(o.dom) } : {}) };
}
/** After an edit. When the day was left as it was shown, one that belongs on the 31st still does. */
export function keepDay(was: Sub | null, shown: string, day: string): { from: string; dom?: number } {
  const d = was && shown === day && (was.unit === "month" || was.unit === "year") ? Math.max(was.dom ?? 0, parts(was.from)[2]) : 0; return d > parts(day)[2] && parts(day)[2] === monthDays(parts(day)[0], parts(day)[1] - 1) ? { from: day, dom: d } : { from: day };
}
/** Always the same colour for the same name. */
export const HUES = [8, 28, 46, 92, 150, 176, 202, 224, 258, 292, 328];
export const hueOf = (name: string) => { let h = 7; for (const c of name.toLowerCase()) h = (h * 31 + c.codePointAt(0)!) >>> 0; return HUES[h % HUES.length]!; };
export const initial = (name: string) => ([...name.replace(/^[^\p{L}\d]+/u, "")][0] ?? "•").toUpperCase();
