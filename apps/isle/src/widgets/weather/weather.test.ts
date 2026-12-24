import { describe, expect, test } from "bun:test";
import { heightAt, heights, range } from "./plain";
import { digitsWidth, paint, Scene, type Shot } from "./scene";
import { degrees, hourName, isDay, kindOf, lightAt, markAt, moodAt, nowThere, paletteAt, parseDay, sampleDay, words, type Day, type Kind } from "./sky";

const day = sampleDay(0), all = (kind: Kind): Day => ({ ...day, hours: day.hours.map((h) => ({ ...h, kind })) });
const shot = (d: Day, hour: number, more: Partial<Shot> = {}): Shot => ({ t: 3, hour, rise: d.rise, set: d.set, mood: moodAt(d, hour), light: lightAt(d, hour), ground: 20, ...more });
const lum = (c: readonly number[]) => 0.2126 * (c[0]! / 255) ** 2.2 + 0.7152 * (c[1]! / 255) ** 2.2 + 0.0722 * (c[2]! / 255) ** 2.2;

describe("the day", () => {
  test("a forecast becomes 24 hours, and half a one is refused", () => {
    const f = <T,>(v: T) => Array.from({ length: 24 }, () => v), raw = { utc_offset_seconds: 7200, hourly: { temperature_2m: f(4.6), weather_code: f(95), cloud_cover: f(100), wind_speed_10m: f(30), precipitation_probability: f(80) }, daily: { sunrise: ["2026-12-24T07:30"], sunset: ["2026-12-24T16:15"] } };
    const d = parseDay(raw)!; expect([d.hours.length, d.hours[3]!.kind, d.rise, d.set, d.zone]).toEqual([24, "storm", 7.5, 16.25, 7200]);
    expect(parseDay({ ...raw, hourly: { ...raw.hourly, temperature_2m: [1, 2] } })).toBeNull(); expect(parseDay({ ...raw, hourly: { ...raw.hourly, temperature_2m: f(null) } })).toBeNull(); expect(parseDay(null)).toBeNull(); expect(parseDay("no")).toBeNull();
  });
  test("polar night and midnight sun still give a day with light and dark", () => { const f = Array.from({ length: 24 }, () => 1); for (const daily of [{ sunrise: ["2026-12-24T00:00"], sunset: ["2026-12-24T00:00"] }, { sunrise: [null], sunset: [null] }, undefined]) { const d = parseDay({ hourly: { temperature_2m: f }, daily })!; expect([d.rise, d.set]).toEqual([6, 18]); } });
  test("weather codes", () => { expect([0, 2, 3, 45, 51, 61, 65, 71, 80, 82, 86, 95, 99].map((c) => kindOf(c))).toEqual(["clear", "partly", "cloudy", "fog", "rain", "rain", "heavy", "snow", "rain", "heavy", "snow", "storm", "storm"]); });
  test("words and marks", () => {
    expect([words(day, 6.5), words(day, 9), words(day, 15.2), words(day, 23), words(day, 19.2, false)]).toEqual(["Fog", "Sunny", "Thunderstorm", "Clear night", "Sunset 19:36"]);
    expect([9, 23, 14.5, 15.5, 13.5].map((h) => markAt(day, h))).toEqual(["sun", "moon", "drop", "bolt", "cloud"]); expect(isDay(day, 3)).toBe(false);
    expect([hourName(0), hourName(12.5), hourName(18), hourName(18, false)]).toEqual(["12 am", "Noon", "6 pm", "18:00"]);
  });
  test("the clock is the town's, and degrees never read minus zero", () => { expect(nowThere({ ...day, zone: 3600 }, 23.5 * 3600_000)).toBeCloseTo(0.5, 5); expect(nowThere({ ...day, zone: -7200 }, 3600_000)).toBeCloseTo(23, 5); expect([degrees(0, "f"), degrees(-0.3, "c"), degrees(20, "f")]).toEqual([32, 0, 68]); expect(Object.is(degrees(-0.3, "c"), 0)).toBe(true); });
  test("the light always adds up to one", () => { for (let h = 0; h < 24; h += 0.25) { const l = lightAt(day, h); expect(l.night + l.dawn + l.day + l.dusk).toBeCloseTo(1, 5); expect(Math.min(l.night, l.dawn, l.day, l.dusk)).toBeGreaterThanOrEqual(0); } });
  test("words stay readable on the ground, whatever the hour and the weather", () => {
    for (const k of ["clear", "partly", "cloudy", "fog", "rain", "heavy", "snow", "storm"] as Kind[]) for (let h = 0; h < 24; h += 0.5) { const d = all(k), p = paletteAt(lightAt(d, h), moodAt(d, h)); expect((lum(p[3]) + 0.05) / (lum(p[0]) + 0.05)).toBeGreaterThan(7); expect(lum(p[1])).toBeGreaterThan(lum(p[0])); expect(lum(p[2])).toBeGreaterThan(lum(p[1])); }
  });
});

describe("the picture", () => {
  test("every weather draws at every size, in four colours", () => { for (const [w, h] of [[212, 208], [318, 100], [116, 75], [30, 30]] as const) for (const k of ["clear", "partly", "cloudy", "fog", "heavy", "snow", "storm"] as Kind[]) for (const hour of [2, 6.5, 12, 19.4]) { const px = new Scene(w, h, h > 90 ? 20 : 0, w > 300 ? 0.53 : 0, [60, 30]).draw(shot(all(k), hour)); expect(px.length).toBe(w * h); expect(Math.max(...px)).toBeLessThanOrEqual(3); if (w > 100) expect([w, k, hour, new Set(px).size > 1]).toEqual([w, k, hour, true]); } });
  test("the same moment is the same picture, and time moves it", () => { const s = new Scene(160, 120, 20), a = Array.from(s.draw(shot(day, 9))), b = Array.from(s.draw(shot(day, 9))); expect(b).toEqual(a); expect(Array.from(s.draw(shot(day, 9, { t: 4 })))).not.toEqual(a); });
  test("lightning flashes at most once in six seconds, and never when asked for less motion", () => {
    const s = new Scene(60, 50, 4), d = all("storm"), light = (calm: boolean) => { let runs = 0, on = false; const base = s.draw(shot(d, 13, { t: 0, calm: true })).reduce((n, v) => n + v, 0); for (let t = 0; t < 39; t += 0.05) { const lit = s.draw(shot(d, 13, { t, calm })).reduce((n, v) => n + v, 0) > base * 1.25; if (lit && !on) runs++; on = lit; } return runs; };
    expect(light(true)).toBe(0); const n = light(false); expect(n).toBeGreaterThan(2); expect(n).toBeLessThanOrEqual(12);
  });
  test("a number dissolves into the next", () => { const s = new Scene(120, 90, 0), at = (k: number) => Array.from(s.draw(shot(day, 9, { digits: { text: "8°", from: "7°", k, x: 116, y: 4, s: 2 } }))); expect(at(0.5)).not.toEqual(at(0)); expect(at(0.5)).not.toEqual(at(1)); expect(digitsWidth("-12°", 2)).toBeGreaterThan(digitsWidth("8°", 2)); });
  test("colours land in the picture", () => { const out = new Uint8ClampedArray(8); paint(Uint8Array.from([0, 3]), [[1, 2, 3], [0, 0, 0], [0, 0, 0], [250, 251, 252]], out); expect([...out]).toEqual([1, 2, 3, 255, 250, 251, 252, 255]); });
});

describe("outside the Harbour theme", () => {
  test("the line stays in its picture, warmer is higher", () => {
    const h = heights(day), t = day.hours.map((x) => x.temp), hot = t.indexOf(Math.max(...t)), cold = t.indexOf(Math.min(...t));
    expect(Math.min(...h)).toBeGreaterThanOrEqual(0); expect(Math.max(...h)).toBeLessThanOrEqual(1); expect(h[hot]!).toBeLessThan(h[cold]!);
    expect(heightAt(h, hot + 0.5)).toBeCloseTo(h[hot]!); for (let x = 0; x <= 24; x += 0.25) expect(heightAt(h, x)).toBeWithin(-0.1, 1.1);
    const flat = heights({ ...day, hours: day.hours.map((x) => ({ ...x, temp: 7 })) }); expect(new Set(flat)).toEqual(new Set([0.5]));
  });
  test("high and low follow the unit", () => { const d = { ...day, hours: day.hours.map((x, i) => ({ ...x, temp: i })) }; expect([range(d, "c"), range(d, "f")]).toEqual(["High 23°, low 0°", "High 73°, low 32°"]); });
});
test("the small F or C is drawn beside the number", () => {
  const s = new Scene(120, 90, 0), at = (unit?: string) => Array.from(s.draw(shot(day, 9, { digits: { text: "8°", from: "8°", unit, k: 1, x: 116, y: 4, s: 2 } })));
  expect(at("F")).not.toEqual(at()); expect(at("F")).not.toEqual(at("C"));
});
