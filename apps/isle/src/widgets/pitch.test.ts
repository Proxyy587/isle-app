import { describe, expect, test } from "bun:test";
import { detectPitch, inTune, median, noteOf } from "./pitch";

const SR = 44100;
const tone = (f: number, n = 4096, amp = 0.5, harmonics = [1]) => Float32Array.from({ length: n }, (_, i) => harmonics.reduce((s, h, k) => s + (amp / (k + 1)) * Math.sin((2 * Math.PI * f * h * i) / SR), 0));

describe("detectPitch", () => {
  for (const f of [82.41, 110, 196, 440, 659.26, 1046.5]) test(`finds ${f} Hz`, () => { expect(detectPitch(tone(f), SR)!).toBeCloseTo(f, 0); });
  test("finds the fundamental of a rich tone (no octave error)", () => { expect(detectPitch(tone(220, 4096, 0.5, [1, 2, 3, 4]), SR)!).toBeCloseTo(220, 0); });
  test("silence and quiet noise are null", () => { expect(detectPitch(new Float32Array(4096), SR)).toBeNull(); expect(detectPitch(tone(440, 4096, 0.002), SR)).toBeNull(); });
  test("unpitched noise is null", () => { let s = 1; const noise = Float32Array.from({ length: 4096 }, () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5)); expect(detectPitch(noise, SR)).toBeNull(); });
  test("a tiny buffer is null, not a crash", () => { expect(detectPitch(new Float32Array(16).fill(0.5), SR)).toBeNull(); });
});

describe("noteOf", () => {
  test("A4", () => { expect(noteOf(440)).toMatchObject({ name: "A", octave: 4, cents: 0, midi: 69 }); });
  test("middle C", () => { expect(noteOf(261.63)).toMatchObject({ name: "C", octave: 4, cents: 0 }); });
  test("sharp and flat in cents", () => { expect(noteOf(440 * 2 ** (20 / 1200))!.cents).toBe(20); expect(noteOf(440 * 2 ** (-30 / 1200))!.cents).toBe(-30); });
  test("low E string", () => { expect(noteOf(82.41)).toMatchObject({ name: "E", octave: 2 }); });
  test("another A4 reference", () => { expect(noteOf(432, 432)).toMatchObject({ name: "A", cents: 0 }); });
  test("junk is null", () => { expect(noteOf(0)).toBeNull(); expect(noteOf(NaN)).toBeNull(); expect(noteOf(-5)).toBeNull(); });
});

describe("helpers", () => {
  test("median ignores nulls", () => { expect(median([null, null])).toBeNull(); expect(median([440, 900, 441, null])).toBe(441); });
  test("inTune", () => { expect(inTune(5)).toBe(true); expect(inTune(-6)).toBe(false); });
});
