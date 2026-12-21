import { expect, test } from "bun:test";
import { DEFAULT_PASSWORD, cryptoInt, entropyBits, filler, password, strengthLabel, unixNow, uuid4, type RandInt } from "./generate-model";

const seeded = (seed: number): RandInt => (max) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % max; };

test("uuid v4 shape", () => {
  const u = uuid4(seeded(1));
  expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(uuid4()).not.toBe(uuid4());
});
test("password honours options", () => {
  const p = password({ ...DEFAULT_PASSWORD, length: 30 }, seeded(7))!;
  expect(p).toHaveLength(30);
  expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/[0-9]/); expect(p).toMatch(/[!@#$%^&*\-_=+?]/);
  expect(p).not.toMatch(/[Il1O0o]/);
  const d = password({ length: 12, lower: false, upper: false, digits: true, symbols: false, noLookalikes: false }, seeded(3))!;
  expect(d).toMatch(/^[0-9]{12}$/);
  expect(password({ ...DEFAULT_PASSWORD, lower: false, upper: false, digits: false, symbols: false })).toBeNull();
  expect(password({ ...DEFAULT_PASSWORD, length: 1 })!.length).toBe(4); // room for one of each set
  expect(password({ ...DEFAULT_PASSWORD, length: 999 })!.length).toBe(128);
});
test("cryptoInt stays in range", () => {
  for (let i = 0; i < 200; i++) { const n = cryptoInt(7); expect(n >= 0 && n < 7).toBe(true); }
  expect(() => cryptoInt(0)).toThrow();
});
test("entropy and labels", () => {
  expect(entropyBits({ length: 10, lower: false, upper: false, digits: true, symbols: false, noLookalikes: false })).toBe(33);
  expect(entropyBits({ ...DEFAULT_PASSWORD, lower: false, upper: false, digits: false, symbols: false })).toBe(0);
  expect(strengthLabel(30)).toBe("Weak"); expect(strengthLabel(70)).toBe("Strong"); expect(strengthLabel(120)).toBe("Very strong");
});
test("unix and filler", () => {
  expect(unixNow(1700000000123)).toEqual({ seconds: 1700000000, millis: 1700000000123 });
  const f = filler(3, seeded(5));
  expect(f.split("\n\n")).toHaveLength(3);
  expect(f[0]).toMatch(/[A-Z]/);
  expect(filler(99, seeded(1)).split("\n\n")).toHaveLength(10);
});
