// The coming renewals as a picture of Isle's own: the time ahead is a line of water, and every renewal is an island on it. The
// taller the island, the more it costs. Thirty days at a time, or twelve months.
import { esc } from "../../shell/ui";
import { AHEAD, MONTH_NAMES, addDays, dayText, hueOf, soonText, sumText, type Isle } from "./model";

export type Span = "month" | "year";
/** Three silhouettes, so that no two beside each other look stamped. All stand on y = 24, in a box of 48 by 24. */
const LAND = ["M0 24C4 23.500 5 17 9 11C13 4.500 19 0 25 1C33 2.500 35 11 40 17C43 21.500 45 24 48 24Z", "M0 24C3 24 5 20 8 15C12 8 15 7 19 7C23 7 24 1 30 0.500C37 0 39 10 42 16C44 21 45 24 48 24Z", "M0 24C3 24 4 17 7 10C10 2 17 -1 23 2C27 4 29 9 34 11C40 13.500 43 23 48 24Z"];
export const names = (i: Isle) => (i.subs.length > 2 ? `${i.subs[0]!.name} and ${i.subs.length - 1} more` : i.subs.map((s) => s.name).join(" and "));
export const tip = (i: Isle, span: Span, today: string) => (span === "year" ? `${MONTH_NAMES[Number(i.day.slice(5, 7)) - 1]}${i.day < today ? ", from today" : ""}: ${i.subs.length ? sumText(i.sum) : "nothing"}` : `${dayText(i.day, today)}: ${names(i)}, ${sumText(i.sum)}`);

function ticks(span: Span, today: string, l: Isle[]): string {
  if (span === "year") return l.map((i) => `<span style="left:${i.x * 100}%">${MONTH_NAMES[Number(i.day.slice(5, 7)) - 1]![0]}</span>`).join("");
  return [0, 7, 14, 21, 28].map((n) => { const d = addDays(today, n), t = dayText(d, today); return `<span style="left:${(n / AHEAD) * 100}%">${n ? (Number(d.slice(8)) <= 7 || n === 7 ? t : t.split(" ")[0]) : "Today"}</span>`; }).join("");
}
/** `rise`: the islands come up out of the water, once. */
export function water(l: Isle[], span: Span, today: string, rise: boolean): string {
  const first = l.findIndex((i) => i.subs.length);
  return `<div class="sb-w${rise ? " rise" : ""}" data-span="${span}" role="group" aria-label="${span === "month" ? "The next 30 days" : "The next 12 months"}"><div class="sb-sea"><i></i><i></i><i></i></div>${l.map((i, n) => {
    if (!i.subs.length) return ""; const d = LAND[(Number(i.day.slice(8)) + Number(i.day.slice(5, 7)) * (span === "year" ? 1 : 2)) % 3]!, k = Math.max(0.16, i.size);
    return `<button class="sb-i${n === first && span === "month" ? " next" : ""}" data-i="${n}" tabindex="${n === first ? 0 : -1}" style="left:${i.x * 100}%;--k:${k.toFixed(3)};--n:${n};--hue:${hueOf(i.subs[0]!.name)}" aria-label="${esc(`${tip(i, span, today)}${span === "month" ? `, ${soonText(i.day, today)}` : ""}`)}"><svg viewBox="0 0 48 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg><svg class="re" viewBox="0 0 48 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg></button>`;
  }).join("")}<div class="sb-t tnum" aria-hidden="true">${ticks(span, today, l)}</div></div>`;
}
