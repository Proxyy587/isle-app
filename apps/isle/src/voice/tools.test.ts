import { expect, test } from "bun:test";
const g = globalThis as unknown as Record<string, unknown>;
g.location ??= { search: "" }; const kept = new Map<string, string>(); g.localStorage ??= { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); }, clear: () => kept.clear() }; g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) });
g.document ??= { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelectorAll: () => [], createElement: () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {} } }), addEventListener() {} }; g.addEventListener ??= () => {}; g.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { enterRisk, findFolder } = await import("./tools");
const { slim } = await import("./steps");
const at = (app: string, title: string, role: string, name: string, secure = false) => enterRisk({ app, title, role, name, secure });

test("enter asks only where it sends, runs or signs in", () => {
  for (const ok of [at("Google Chrome", "Wordle - The New York Times", "", ""), at("Safari", "Example", "field", "Search"), at("Google Chrome", "Inbox - Gmail", "field", "Search mail"), at("Notes", "Shopping", "field", "text field"), at("Chess", "Game 1", "button", "e4"), enterRisk(null)]) expect(ok).toBeNull();
  expect(at("Slack", "general", "field", "Message #general")).toContain("Send"); expect(at("Google Chrome", "WhatsApp", "field", "Type a message")).toContain("Send"); expect(at("Safari", "Example", "field", "password", true)).toContain("sign in");
  expect(at("Terminal", "isle", "field", "shell")).toMatchObject({ once: "enter:Terminal" }); expect(at("Claude", "Claude", "field", "Prompt")).toMatchObject({ once: "enter:Claude" });
  expect(enterRisk({ app: "Terminal", title: "", role: "field", name: "", secure: false }, "sudo rm -rf /")).toBeString();
});
test("projects by the name people say", () => {
  const all: [string, string][] = [["isle-app", "/d/isle-app"], ["isle", "/d/isle"], ["Flick", "/d/p/Flick"]];
  expect(findFolder(all, "my isle project")![1]).toBe("/d/isle"); expect(findFolder(all, "flick")![1]).toBe("/d/p/Flick"); expect(findFolder(all, "~/isle")![1]).toBe("/d/isle"); expect(findFolder(all, "nothing like it")).toBeNull();
});
test("only the last two looks are sent again", () => {
  const t = Array.from({ length: 4 }, (_, i) => ({ role: "user" as const, text: `<results>r${i}</results>\n<look>big ${i}</look>`, image: `p${i}` })), s = slim(t);
  expect(s.map((x) => x.image)).toEqual([undefined, undefined, "p2", "p3"]); expect(s[0]!.text).toBe("<results>r0</results>\n(an earlier look)"); expect(s[3]!.text).toContain("big 3");
});
test("many keys in one go, asked about when one of them sends, and stopped when the person takes over", async () => {
  const { TOOLS } = await import("./tools"), did: string[] = [], link = { keys: async (k: string, n: number) => { did.push(`${k}x${n}`); }, focus: async () => ({ app: "Slack", title: "general", role: "field", name: "Message #general", secure: false }), under: async () => null }, env = (mine = true) => ({ link, job: { mine: async () => mine, note() {} } }) as never;
  expect((await TOOLS.keys!.run({ list: ["left", "up", "left"] }, env())).ok).toBe(true); expect(did).toEqual(["leftx1", "upx1", "leftx1"]); expect(await TOOLS.keys!.risk!({ list: ["left", "up"] }, env(), false)).toBeNull(); expect(await TOOLS.keys!.risk!({ list: ["left", "cmd+q"] }, env(), false)).not.toBeNull();
  did.length = 0; expect((await TOOLS.keys!.run({ list: Array(12).fill("left") }, env(false))).ok).toBe(false); expect(did.length).toBe(5);
});
