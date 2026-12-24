import { expect, test } from "bun:test";
import type { Sight, Turn } from "../platform/assist";
const g = globalThis as unknown as Record<string, unknown>;
g.location ??= { search: "" }; g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }; g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) });
g.document ??= { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelectorAll: () => [], createElement: () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {} } }), addEventListener() {} }; g.addEventListener ??= () => {}; g.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { Lift, Looks, shorten, tooLong } = await import("./steps");
const see = (names: string[], changed = true, more: Partial<Sight> = {}): Sight => ({ app: "Notes", title: "List", selection: "", image: "p1", width: 100, height: 80, changed, elements: names.map((name, i) => ({ n: i + 1, role: i % 2 ? "text" : "button", name, at: [1, 2] as [number, number] })), ...more });
const names = Array.from({ length: 40 }, (_, i) => `thing ${i}`);

test("a screen is told once, then only what is different", () => {
  const l = new Looks(), one = l.take(see(names), "", undefined, [], 0), two = l.take(see(names, false), "", undefined, ["press: ok"], 0), three = l.take(see(names.map((n, i) => (i === 4 ? "new thing" : n))), "", undefined, [], 0);
  expect(one.image).toBe("p1"); expect(one.text).toContain("#1 button thing 0"); expect(one.text).toContain("- thing 1");
  expect(two.image).toBe(""); expect(two.text).toContain("the same"); expect(two.text).toContain("Nothing on the screen changed"); expect(two.text.length).toBeLessThan(300);
  expect(three.image).toBe("p1"); expect(three.text).toContain("#5 button new thing"); expect(three.text).not.toContain("thing 7"); expect(three.text.length).toBeLessThan(one.text.length / 3);
});
test("another page, a fresh start and a closer look are always complete", () => {
  const l = new Looks(); l.take(see(names), "", undefined, [], 0);
  expect(l.take(see(names, true, { title: "Other" }), "", undefined, [], 0).text).toContain("thing 7"); expect(l.take(see(names, false, { title: "Other" }), "", [0, 0, 9, 9], [], 0).image).toBe("p1");
  l.reset(); expect(l.take(see(names, false, { title: "Other" }), "", undefined, [], 0)).toMatchObject({ image: "p1", text: expect.stringContaining("thing 7") });
  expect(new Looks().take(see(["a", "b"], true, { image: "" }), "", undefined, [], 0).text).toContain("#2 text b");
});
test("a long job keeps the request, its steps and the last look", () => {
  const turns: Turn[] = [{ role: "user", text: "ask" }]; let n = 0; while (!tooLong(turns)) { turns.push({ role: "assistant", text: `press ${++n}` }, { role: "user", text: `<look>${n}</look>` }); }
  expect(n).toBe(6); const s = shorten("ask", turns, ["Pressed Save", "Noted: 120 a night"]); expect(s).toHaveLength(3); expect(s[0]!.text).toContain("Noted: 120 a night"); expect(s[2]!.text).toBe("<look>6</look>"); expect(tooLong(s)).toBe(false);
});
test("the strong model helps out for a while, longer the second time", () => {
  const l = new Lift(true); expect(l.step(false)).toBe(false); expect(l.step(true)).toBe(true); expect(l.quick).toBe(false);
  let n = 0; while (!l.step(false)) n++; expect(n).toBe(4); expect(l.quick).toBe(true); l.step(true); n = 0; while (!l.step(false)) n++; expect(n).toBe(9);
  const always = new Lift(false); expect(always.step(true)).toBe(false); expect(always.step(false)).toBe(false); expect(always.quick).toBe(false);
});
