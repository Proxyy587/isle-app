import { describe, expect, test } from "bun:test";
import { addDays, addMonths, between, byNext, cash, clean, dayText, daysTo, dueSoon, homeOf, keepDay, money, month, nextOf, notice, perMonth, perYear, readDay, readLine, readPrice, soonText, sumText, total, year, type Sub } from "./model";

const sub = (o: Partial<Sub> = {}): Sub => ({ id: 1, name: "Netflix", price: 10, cur: "USD", every: 1, unit: "month", from: "2027-01-12", ...o });
const rates = { date: "2027-01-01", rates: { EUR: 1, USD: 1.25, GBP: 0.8, JPY: 160 } };

describe("days", () => {
  test("the 31st stays the 31st after a short month", () => {
    expect(between(sub({ from: "2027-01-31" }), "2027-01-01", "2027-07-31")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30", "2027-07-31"]);
    expect(nextOf(sub({ from: "2027-01-31" }), "2028-02-01")).toBe("2028-02-29");
    expect(between(sub({ from: "2027-02-28", dom: 31 }), "2027-02-28", "2027-04-30")).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
  });
  test("29 February comes back in a leap year", () => {
    const s = sub({ unit: "year", from: "2024-02-29" }); expect(["2025-01-01", "2027-02-28", "2027-03-01", "2028-02-29", "2028-03-01"].map((d) => nextOf(s, d))).toEqual(["2025-02-28", "2027-02-28", "2028-02-29", "2028-02-29", "2029-02-28"]);
    expect(nextOf(sub({ unit: "year", from: "2096-02-29" }), "2099-03-01")).toBe("2100-02-28"); // 2100 is none
  });
  test("weeks, days, quarters and long gaps", () => {
    expect(nextOf(sub({ unit: "week", every: 2, from: "2026-12-25" }), "2027-01-02")).toBe("2027-01-08");
    expect(nextOf(sub({ unit: "day", every: 28, from: "2027-01-01" }), "2027-01-02")).toBe("2027-01-29");
    expect(nextOf(sub({ every: 3, from: "2026-11-30" }), "2027-01-02")).toBe("2027-02-28"); expect(nextOf(sub({ every: 3, from: "2026-11-30" }), "2027-03-01")).toBe("2027-05-30");
    expect(nextOf(sub({ from: "2001-05-05" }), "2027-01-02")).toBe("2027-01-05");
  });
  test("today counts, and there is none before the first one", () => {
    expect(nextOf(sub(), "2027-01-12")).toBe("2027-01-12"); expect(nextOf(sub({ from: "2027-06-15" }), "2027-01-02")).toBe("2027-06-15"); expect(between(sub({ from: "2027-06-15" }), "2027-01-02", "2027-07-20")).toEqual(["2027-06-15", "2027-07-15"]);
  });
  test("every start and cycle agrees with counting one by one", () => {
    for (const unit of ["day", "week", "month", "year"] as const) for (const every of [1, 2, 3, 7]) for (const from of ["2024-02-29", "2026-12-31", "2027-01-30", "2028-03-01"]) for (const today of ["2023-12-31", "2027-01-02", "2028-02-29", "2031-10-31"]) {
      const s = sub({ unit, every, from }), n = nextOf(s, today), prev = between(s, addDays(today, -700), today).filter((d) => d < today); expect(n >= today).toBe(true);
      const all = between(s, prev.at(-1) ?? today, n); expect(all.at(-1)).toBe(n); expect(all.length).toBe(prev.length ? 2 : 1);
    }
  });
  test("summer time moves nothing", () => { expect(daysTo("2027-03-27", "2027-03-29")).toBe(2); expect(between(sub({ unit: "day", from: "2027-03-27" }), "2027-03-27", "2027-03-30").length).toBe(4); });
  test("months across a year", () => { expect(addMonths("2027-11-30", 3)).toBe("2028-02-29"); expect(addMonths("2027-01-31", -2)).toBe("2026-11-30"); });
  test("an edit that leaves the day alone keeps the 31st", () => {
    const s = sub({ from: "2027-01-31" }); expect(keepDay(s, "2027-02-28", "2027-02-28")).toEqual({ from: "2027-02-28", dom: 31 }); expect(keepDay(s, "2027-02-28", "2027-02-27")).toEqual({ from: "2027-02-27" }); expect(keepDay(null, "", "2027-02-28")).toEqual({ from: "2027-02-28" }); expect(keepDay(sub({ from: "2027-02-28", dom: 31 }), "2027-03-31", "2027-03-31")).toEqual({ from: "2027-03-31" });
  });
});

describe("money", () => {
  test("a month and a year", () => {
    expect(perMonth(sub({ unit: "year", price: 120 }))).toBeCloseTo(10, 10); expect(perYear(sub())).toBe(120); expect(perMonth(sub({ every: 3, price: 30 }))).toBeCloseTo(10, 10);
    expect(perYear(sub({ unit: "week" }))).toBeCloseTo(521.775, 3); expect(perMonth(sub({ unit: "week" }))).toBeCloseTo(43.481, 3); expect(perYear(sub({ unit: "day", every: 28 }))).toBeCloseTo(130.44, 2); expect(perYear(sub({ unit: "year", every: 2, price: 99 }))).toBe(49.5);
  });
  test("currencies are only added through a rate", () => {
    const l = [{ n: 10, cur: "USD" }, { n: 8, cur: "EUR" }, { n: 300, cur: "INR" }];
    expect(total(l, "USD", rates)).toEqual({ n: 20, cur: "USD", about: true, rest: [{ n: 300, cur: "INR" }] }); expect(total(l, "USD", null)).toEqual({ n: 10, cur: "USD", about: false, rest: [{ cur: "EUR", n: 8 }, { cur: "INR", n: 300 }] });
    expect(sumText(total(l, "USD", null))).toBe("$10 + €8 + ₹300"); expect(sumText(total(l.slice(0, 2), "USD", rates))).toBe("about $20"); expect(total([{ n: 5, cur: "INR" }], "USD", null)).toEqual({ n: 5, cur: "INR", about: false, rest: [] });
    expect(sumText(total([{ n: 0.1, cur: "USD" }, { n: 0.2, cur: "USD" }], "USD", null))).toBe("$0.30");
  });
  test("written", () => { expect(cash(15.99, "USD")).toBe("$15.99"); expect(cash(1499, "INR")).toBe("₹1,499"); expect(cash(980, "JPY")).toBe("¥980"); expect(cash(119.998, "USD")).toBe("$120"); expect(cash(12.5, "EUR")).toBe("€12.50"); expect(money(9.5, "CAD")).toBe("9.50 CAD"); expect(money(99, "SEK")).toBe("99 SEK"); });
  test("the currency of the sums", () => { const l = [sub(), sub({ cur: "EUR" }), sub({ cur: "EUR" })]; expect(homeOf(l, "")).toBe("EUR"); expect(homeOf(l, "USD")).toBe("USD"); expect(homeOf(l, "GBP")).toBe("EUR"); expect(homeOf([], "GBP")).toBe("GBP"); });
});

describe("the picture", () => {
  const l = [sub(), sub({ id: 2, name: "Gym", price: 40, from: "2027-01-12" }), sub({ id: 3, name: "Domain", unit: "year", price: 12, cur: "EUR", from: "2027-06-30" }), sub({ id: 4, name: "Paper", unit: "week", price: 2, from: "2027-01-02" })];
  test("thirty days, one island a day", () => {
    const m = month(l, "2027-01-02", "USD", rates); expect(m.map((i) => i.day)).toEqual(["2027-01-02", "2027-01-09", "2027-01-12", "2027-01-16", "2027-01-23", "2027-01-30"]); expect(m[2]!.subs.map((s) => s.name)).toEqual(["Gym", "Netflix"]); expect(m[2]!.sum.n).toBe(50); expect(m[2]!.size).toBe(1); expect(m[0]!.size).toBeCloseTo(0.2, 5); expect(m[0]!.x).toBe(0);
  });
  test("twelve months, this one from today", () => {
    const y = year(l, "2027-01-20", "USD", rates); expect(y.length).toBe(12); expect(y[0]!.sum.n).toBe(4); expect(y[1]!.sum.n).toBe(58); expect(y[5]!.sum.n).toBeCloseTo(50 + 8 + 15, 10); expect(y[11]!.day).toBe("2027-12-01"); // two Saturdays left in January
    expect(year([], "2027-01-20", "USD", null).every((i) => i.size === 0)).toBe(true);
  });
  test("what comes next", () => expect(byNext(l, "2027-01-10").map((x) => `${x.s.name} ${x.day}`)).toEqual(["Gym 2027-01-12", "Netflix 2027-01-12", "Paper 2027-01-16", "Domain 2027-06-30"]));
  test("in words", () => { expect(dayText("2027-01-12", "2027-01-02")).toBe("12 Jan"); expect(dayText("2027-12-30", "2027-01-02")).toBe("30 Dec 2027"); expect(["2027-01-02", "2027-01-03", "2027-01-09", "2027-04-02", "2027-12-31", "2029-01-02"].map((d) => soonText(d, "2027-01-02"))).toEqual(["today", "tomorrow", "in 7 days", "in 3 months", "in a year", "in 2 years"]); });
});

describe("the notice", () => {
  const l = [sub(), sub({ id: 2, name: "Gym", price: 40 }), sub({ id: 3, name: "Later", from: "2027-01-20" })];
  test("once for each renewal, and again the next time", () => {
    expect(dueSoon(l, "2027-01-10", 1, [])).toEqual([]); expect(dueSoon(l, "2027-01-11", 1, []).map((x) => x.s.name)).toEqual(["Gym", "Netflix"]); expect(dueSoon(l, "2027-01-12", 1, ["1:2027-01-12", "2:2027-01-12"])).toEqual([]); expect(dueSoon(l, "2027-02-11", 1, ["1:2027-01-12"]).length).toBe(2);
  });
  test("in words", () => {
    expect(notice(dueSoon(l, "2027-01-11", 1, []), "2027-01-11", "USD", null)).toEqual({ label: "Gym and Netflix, $50", value: "Tomorrow", text: "Gym and Netflix renew tomorrow, $50" }); expect(notice([{ s: l[0]!, day: "2027-01-12" }], "2027-01-12", "USD", null)?.text).toBe("Netflix renews today, $10"); expect(notice([], "2027-01-12", "USD", null)).toBeNull();
  });
});

describe("what is typed", () => {
  test("prices", () => {
    expect(["$15.99", "15.99", "12,50 €", "499 INR", "1,499.00", "1.499,50 EUR", "1,499", "€12", "0", "CA$9"].map(readPrice)).toEqual([{ n: 15.99, cur: "USD" }, { n: 15.99, cur: null }, { n: 12.5, cur: "EUR" }, { n: 499, cur: "INR" }, { n: 1499, cur: null }, { n: 1499.5, cur: "EUR" }, { n: 1499, cur: null }, { n: 12, cur: "EUR" }, { n: 0, cur: null }, { n: 9, cur: "CAD" }]);
    for (const s of ["", "abc", "$", "15 xyz", "-3", "$5 eur", "1e9"]) expect([s, readPrice(s)]).toEqual([s, null]);
  });
  test("days", () => {
    const t = "2027-01-15"; expect(["12 Jan", "20 jan", "Jan 20", "the 20th", "3", "31", "12 March 2028", "29 feb", "tomorrow", "in 5 days", "2027-02-01"].map((s) => readDay(s, t))).toEqual(["2028-01-12", "2027-01-20", "2027-01-20", "2027-01-20", "2027-02-03", "2027-01-31", "2028-03-12", "2028-02-29", "2027-01-16", "2027-01-20", "2027-02-01"]);
    expect(readDay("31", "2027-02-10")).toBe("2027-03-31"); for (const s of ["", "31 feb 2027", "45", "0", "banana", "12 foo", "2027-02-30"]) expect([s, readDay(s, t)]).toEqual([s, null]);
  });
  test("a whole line", () => {
    const r = (s: string) => readLine(s, "2027-01-02"), n = { name: "Netflix", price: 15, cur: "USD", every: 1, unit: "month", day: null };
    for (const s of ["Netflix 15 dollars a month", "Netflix, 15 dollars a month", "Netflix $15 monthly", "netflix for $15 per month", "Netflix $15/month", "$15 a month for Netflix"]) expect([s, { ...r(s), name: r(s)?.name.replace("netflix", "Netflix") }]).toEqual([s, n as never]);
    expect(r("iCloud 2.99 every month from 12 January")).toEqual({ name: "iCloud", price: 2.99, cur: null, every: 1, unit: "month", day: "2027-01-12" }); expect(r("Gym €90 every 3 months on the 5th")).toEqual({ name: "Gym", price: 90, cur: "EUR", every: 3, unit: "month", day: "2027-01-05" }); expect(r("Domain 12 a year")).toMatchObject({ name: "Domain", price: 12, unit: "year" }); expect(r("Apple One 19.95 monthly")).toMatchObject({ name: "Apple One", price: 19.95 });
    for (const s of ["Netflix", "Netflix 15", "15 a month", "a month", "", "Netflix a month"]) expect([s, r(s)]).toEqual([s, null]);
  });
  test("what is stored is checked", () => {
    expect(clean(sub())).toEqual(sub()); expect(clean({ ...sub(), name: "  A  b " })?.name).toBe("A b"); expect(clean({ ...sub(), every: 0 })?.every).toBe(1); expect(clean(sub({ from: "2027-02-28", dom: 31 }))?.dom).toBe(31);
    for (const bad of [null, 4, {}, { ...sub(), price: NaN }, { ...sub(), price: -1 }, { ...sub(), from: "2027-02-30" }, { ...sub(), cur: "XXX" }, { ...sub(), unit: "moon" }, { ...sub(), name: " " }]) expect(clean(bad)).toBeNull();
  });
});

test("the day, the price and the name come in any order, and some names have numbers", () => {
  const r = (s: string, loose = false) => { const x = readLine(s, "2027-01-02", loose); return x && [x.name, x.price, x.cur, x.every, x.unit, x.day]; };
  for (const s of ["netflix from 14th jan 300rs", "netflix 300rs from 14th jan", "netflix 300 rs 14 jan", "netflix rs 300 on jan 14", "300rs netflix on the 14th", "netflix ₹300 from 14 January 2027", "netflix from 14 jan 2027 300 rupees"]) expect([s, r(s, true)]).toEqual([s, ["netflix", 300, "INR", 1, "month", "2027-01-14"]]);
  expect(r("netflix from 14th jan 300rs")).toBeNull(); // said aloud, it has to be clear that it is a subscription
  expect(r("rent from 14 jan 2000 rupees", true)).toEqual(["rent", 2000, "INR", 1, "month", "2027-01-14"]);
  expect(r("netflix from 14 jan 300rs a year", true)).toEqual(["netflix", 300, "INR", 1, "year", "2027-01-14"]);
  expect(r("1Password 3 dollars a month")).toEqual(["1Password", 3, "USD", 1, "month", null]);
  expect(r("Office 365 10 a month")).toEqual(["Office 365", 10, null, 1, "month", null]);
  expect(r("Canal 4K, 20 eur every 2 weeks")).toEqual(["Canal 4K", 20, "EUR", 2, "week", null]);
  for (const s of ["gym 20$ a month", "gym 20 $ monthly", "gym 20$/month", "gym 20$", "20$ gym", "gym, $20"]) expect([s, r(s, true)]).toEqual([s, ["gym", 20, "USD", 1, "month", null]]);
  expect(r("gym 100$ every 3 months from 12 feb")).toEqual(["gym", 100, "USD", 3, "month", "2027-02-12"]);
  for (const s of ["Office 365", "1Password", "Netflix", "Studio 54 club", "May 7 club"]) expect([s, r(s, true)]).toEqual([s, null]); // names stay names
});
