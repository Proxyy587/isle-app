import { expect, test } from "bun:test";
import type { Sight, Turn } from "../platform/assist";
const g = globalThis as unknown as Record<string, unknown>;
g.location ??= { search: "" }; const kept = new Map<string, string>(); g.localStorage ??= { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }; // it stays for the test files after this one g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) });
g.document ??= { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelectorAll: () => [], createElement: () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {} } }), addEventListener() {} }; g.addEventListener ??= () => {}; g.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { Lift, Looks, shorten, tooLong } = await import("./steps");
const see = (names: string[], changed = true, more: Partial<Sight> = {}): Sight => ({ app: "Notes", title: "List", selection: "", image: "p1", width: 100, height: 80, changed, elements: names.map((name, i) => ({ n: i + 1, role: i % 2 ? "text" : "button", name, at: [1, 2] as [number, number] })), ...more });
const names = Array.from({ length: 40 }, (_, i) => `thing ${i}`);

test("a screen is told once, then only what is different", () => {
  const l = new Looks(), one = l.take(see(names), "", undefined, [], 0), two = l.take(see(names, false), "", undefined, ["press: ok"], 0), three = l.take(see(names.map((n, i) => (i === 4 ? "new thing" : n))), "", undefined, [], 0);
  expect(one.image).toBe("p1"); expect(one.text).toContain("#1 button thing 0"); expect(one.text).toContain("- thing 1");
  expect(two.image).toBe(""); expect(two.text).toContain("the same"); expect(two.text).toContain("Nothing on the screen changed"); expect(two.text.length).toBeLessThan(300);
  expect(three.image).toBe(""); expect(three.text).toContain("No new picture"); expect(three.text).toContain("#5 button new thing"); expect(three.text).not.toContain("thing 7"); expect(three.text.length).toBeLessThan(one.text.length / 3);
});
test("another page, a fresh start and a closer look are always complete", () => {
  const l = new Looks(); l.take(see(names), "", undefined, [], 0);
  expect(l.take(see(names, true, { title: "Other" }), "", undefined, [], 0).text).toContain("thing 7"); expect(l.take(see(names, false, { title: "Other" }), "", [0, 0, 9, 9], [], 0).image).toBe("p1");
  l.reset(); expect(l.take(see(names, false, { title: "Other" }), "", undefined, [], 0)).toMatchObject({ image: "p1", text: expect.stringContaining("thing 7") });
  expect(new Looks().take(see(["a", "b"], true, { image: "" }), "", undefined, [], 0).text).toContain("#2 text b");
});
test("a long job keeps the request, its steps and the last look", () => {
  const turns: Turn[] = [{ role: "user", text: "ask" }]; let n = 0; while (!tooLong(turns)) { turns.push({ role: "assistant", text: `press ${++n}` }, { role: "user", text: `<look>${n}</look>` }); }
  expect(n).toBe(4); const s = shorten("ask", turns, ["Pressed Save", "Noted: 120 a night"]); expect(s).toHaveLength(3); expect(s[0]!.text).toContain("Noted: 120 a night"); expect(s[2]!.text).toBe("<look>4</look>"); expect(tooLong(s)).toBe(false);
});
test("the strong model helps out for a while, longer the second time", () => {
  const l = new Lift(true); expect(l.step(false)).toBe(false); expect(l.step(true)).toBe(true); expect(l.quick).toBe(false);
  let n = 0; while (!l.step(false)) n++; expect(n).toBe(2); expect(l.quick).toBe(true); l.step(true); n = 0; while (!l.step(false)) n++; expect(n).toBe(5);
  const led = new Lift(false, true, 2); expect(led.step(false)).toBe(false); expect(led.step(false)).toBe(true); expect(led.quick).toBe(true); expect(led.step(true)).toBe(true); expect(led.quick).toBe(false);
  const always = new Lift(false); expect(always.step(true)).toBe(false); expect(always.step(false)).toBe(false); expect(always.quick).toBe(false);
});
test("a picture is sent only when the list does not say it all", () => {
  const l = new Looks(), pic = (over: Partial<Sight> = {}, part?: [number, number, number, number], idle = 0, list = names) => l.take(see(list, true, over), "", part, [], idle).image; let n = 0; const one = () => names.map((x, i) => (i === 3 ? `typed ${++n}` : x));
  expect(pic()).toBe("p1"); expect(pic({}, undefined, 0, one())).toBe(""); l.want = true; expect(pic({}, undefined, 0, one())).toBe("p1"); expect(pic({}, undefined, 0, one())).toBe("");
  expect(pic({ width: 200 }, undefined, 0, one())).toBe("p1"); expect(pic({ width: 200 }, [0, 0, 9, 9])).toBe("p1"); expect(pic({ width: 200 }, undefined, 0, one())).toBe("p1"); expect(pic({ width: 200 }, undefined, 1, one())).toBe("p1");
  const few = ["a", "b", "c", "d"]; expect(pic({}, undefined, 0, few)).toBe("p1"); expect(pic({}, undefined, 0, ["a", "b", "c", "e"])).toBe("p1");
});
test("a list that is too long loses words the picture shows, never what can be pressed", () => {
  const long = Array.from({ length: 160 }, (_, i) => `thing number ${i} ${"x".repeat(20)}`), t = new Looks().take(see(long), "", undefined, [], 0).text; expect(t).toContain("#91 button"); expect(t.length).toBeLessThan(3900); expect(t).not.toContain("- thing number 159");
});
test("which model begins, and what a request is told extra", async () => {
  const { effort, quickFirst } = await import("./effort"), { jobSystem, tips } = await import("./prompt");
  expect(["make the glow blue", "open my mail and reply to the last one from Priya that I will be there at six and bring a report", "design a landing page in figma"].map(effort)).toEqual(["light", "hard", "hard"]);
  expect(effort("open my mail and answer the last one from Priya that I will be there at six o'clock")).toBe("some"); expect(quickFirst("play chess", true)).toBe(true); expect(quickFirst("play chess", false)).toBe(false);
  expect(tips("play chess until you win")).toContain("chess {"); expect(tips("upload my resume")).toContain("file.pdf"); expect(tips("press save")).toBe(""); expect(tips("make it bold", "Figma")).toContain("DESIGN APPS");
  expect(jobSystem(true)).not.toContain("wordle {"); expect(jobSystem(true).length).toBeLessThan(7600);
});
test("a request brings along only the settings and commands it is about", async () => {
  const { early, system, topic } = await import("./prompt"), { settingSpecs } = await import("../pages/settings-rows"), specs = settingSpecs(), keys = (t: string) => early(t, specs).split("\n").map((l) => l.split(" ")[0]);
  expect(system("fast", specs, true, true).length).toBeLessThan(10_000); expect(system("fast", specs, true, true)).not.toContain("glowSpeed");
  for (const t of ["set a timer for ten minutes", "play some lofi", "what time is it in tokyo", "open brave and play 2048", "email priya that i am late"]) expect(early(t, specs)).toBe("");
  expect(keys("make the glow slower")).toContain("glowSpeed"); expect(keys("make the glow slower")).not.toContain("clipboardMax"); expect(keys("turn off lyrics")).toEqual(["SETTINGS", "lyrics", "taskbarLyrics"]); expect(keys("make it blue")).toContain("accent"); expect(keys("don't show the timer when it's closed")).toContain("timerPill"); expect(keys("make the notch a bit bigger")).toContain("scale");
  expect(early("find my resume file", specs)).toContain("file.find {"); expect(early("ask claude to fix it", specs)).toContain("claude.start {"); expect(topic("settings", specs).split("\n").length).toBe(specs.length + 1);
});
test("signing in brings its own few lines along, and nothing says who it is for", async () => {
  const { jobSystem, system, tips } = await import("./prompt");
  for (const t of ["sign me in to github", "log in to my bank", "sign up for the newsletter", "fill in this form", "check out with my card"]) expect(tips(t)).toContain("SIGNING IN");
  expect(tips("play chess")).not.toContain("SIGNING IN"); for (const t of [jobSystem(true), system("fast", []), tips("sign me in")]) { expect(t).not.toMatch(/disab(?:led|ility)|handicap|impair/i); } expect(jobSystem(true)).toContain("secret {");
});
