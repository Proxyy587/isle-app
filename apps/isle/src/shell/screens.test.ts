import { describe, expect, test } from "bun:test";
import { CATALOG } from "../widgets/catalog";
import { GLYPHS } from "./glyphs";
import { MAX_SCREENS, addItem, addScreen, blankScreens, defaultScreens, findScreen, firstRow, fitRows, items, migrateScreens, moveItem, moveScreen, normalizeScreens, opensAt, patchScreen, removeItem, removeScreen, resizeItem, setOrder, visible, type Screen } from "./screens";

const ids = (l: Screen[], id: string) => l.find((s) => s.id === id)!.items.map((i) => i.w);

describe("catalog", () => {
  test("ids are unique, default sizes are offered, icons exist", () => {
    expect(new Set(CATALOG.map((c) => c.id)).size).toBe(CATALOG.length);
    for (const c of CATALOG) { expect(c.sizes).toContain(c.size); expect(GLYPHS).toContain(c.glyph); }
  });
});

describe("the shipped layout", () => {
  test("has the seven pages, Home first with its widgets", () => {
    const d = defaultScreens();
    expect(d.map((s) => s.id)).toEqual(["home", "skipper", "clipboard", "shelf", "timer", "agents", "tools"]);
    expect(ids(d, "home")).toEqual(["now", "player", "time", "tasks", "system", "agents", "notes"]);
    expect(ids(d, "tools")).toEqual(["cleanup", "audio", "thismac", "awake", "notifications", "colour", "camera"]);
    expect(normalizeScreens(d)).toEqual(d);
  });
  test("can be rebuilt by hand from nothing, with only the edits a person has", () => {
    let l = blankScreens();
    expect(l).toEqual([{ id: "home", name: "Home", icon: "home", items: [] }]);
    for (const want of defaultScreens()) {
      let id = "home";
      if (want.id !== "home") { const r = addScreen(l, want.name, want.icon); l = r.list; id = r.id!; }
      for (const i of want.items) l = resizeItem(addItem(l, id, i.w), id, i.w, i.s);
      if (want.tall) l = patchScreen(l, id, { tall: true });
    }
    const plain = (s: Screen[]) => s.map(({ id: _, ...rest }) => rest);
    expect(plain(l)).toEqual(plain(defaultScreens()));
  });
});

describe("moving from the old boards", () => {
  test("nothing saved, or boards nobody touched, become the shipped layout", () => {
    expect(migrateScreens({})).toEqual(defaultScreens());
    expect(migrateScreens({ home: [["system"], ["tasks", "notes"], ["time", "agents"]] })).toEqual(defaultScreens());
  });
  test("keeps every widget in order, the tab order, and tabs that were off", () => {
    const l = migrateScreens({ pages: ["tools", "home", "timer"], home: [["clock"], ["", "metronome"], ["notes", ""]], tools: [["generate", "tuner"], ["memo", ""]] });
    expect(visible(l).map((s) => s.id)).toEqual(["tools", "home", "timer"]);
    expect(l.filter((s) => s.hidden).map((s) => s.id).sort()).toEqual(["agents", "clipboard", "shelf", "skipper"]);
    expect(ids(l, "home")).toEqual(["now", "player", "clock", "metronome", "notes"]);
    expect(ids(l, "tools")).toEqual(["generate", "tuner", "memo"]);
    expect(normalizeScreens(l)).toEqual(l);
  });
  test("an emptied board stays empty, and rubbish does not break it", () => {
    expect(ids(migrateScreens({ tools: [["", ""]] }), "tools")).toEqual([]);
    expect(migrateScreens({ pages: "x", home: 4, tools: [[null, "nope"]] }).length).toBe(7);
  });
});

describe("stored screens are made safe", () => {
  test("drops unknown and double widgets, bad ids and wrong sizes", () => {
    const l = normalizeScreens([{ id: "home", name: "  A   very long name that goes on ", icon: "nope", items: [{ w: "clock", s: "f" }, { w: "clock", s: "s" }, { w: "gone", s: "s" }, null] }, { id: "home" }, { id: "Bad Id" }, 5]);
    expect(l).toEqual([{ id: "home", name: "A very long name t", icon: "layout", items: [{ w: "clock", s: "s" }] }]);
  });
  test("there is always a visible screen", () => {
    expect(normalizeScreens([])).toEqual(blankScreens());
    expect(visible(normalizeScreens([{ id: "a", items: [], hidden: true }])).length).toBe(1);
    expect(normalizeScreens("x")).toEqual(defaultScreens());
  });
});

describe("edits", () => {
  const base: Screen[] = [{ id: "a", name: "A", icon: "star", items: items("time:s clock:s") }, { id: "b", name: "B", icon: "star", items: items("time:m notes:s") }];
  test("add, remove and move widgets; the original is untouched", () => {
    const was = JSON.stringify(base);
    expect(ids(addItem(base, "a", "tasks", 1), "a")).toEqual(["time", "tasks", "clock"]);
    expect(addItem(base, "a", "time")).toBe(base);
    expect(ids(removeItem(base, "a", "time"), "a")).toEqual(["clock"]);
    expect(ids(moveItem(base, "a", "clock", "a", 0), "a")).toEqual(["clock", "time"]);
    const m = moveItem(base, "a", "clock", "b", 0);
    expect([ids(m, "a"), ids(m, "b")]).toEqual([["time"], ["clock", "time", "notes"]]);
    expect(ids(moveItem(base, "a", "time", "b"), "b")).toEqual(["notes", "time"]); // one of each per screen
    expect(JSON.stringify(base)).toBe(was);
  });
  test("a widget only takes sizes it has", () => { expect(resizeItem(base, "a", "clock", "l")[0]!.items[1]!.s).toBe("s"); });
  test("screens: add up to the limit, reorder, rename, never lose the last one", () => {
    let l = base; while (addScreen(l).id) l = addScreen(l).list;
    expect(l.length).toBe(MAX_SCREENS); expect(new Set(l.map((s) => s.id)).size).toBe(MAX_SCREENS);
    expect(moveScreen(base, "b", 0).map((s) => s.id)).toEqual(["b", "a"]);
    expect(patchScreen(base, "a", { name: "   " })[0]!.name).toBe("A");
    const one = removeScreen(base, "a"); expect(removeScreen(one, "b")).toBe(one); expect(patchScreen(one, "b", { hidden: true })).toBe(one);
  });
  test("tabs by id: hides the rest, brings back a shipped screen, ignores unknown ids", () => {
    const l = setOrder(defaultScreens(), ["timer", "home"]);
    expect(visible(l).map((s) => s.id)).toEqual(["timer", "home"]); expect(l.length).toBe(7);
    expect(visible(setOrder(blankScreens(), ["home", "tools"])).map((s) => s.id)).toEqual(["home", "tools"]);
    expect(setOrder(base, ["zz"])).toBe(base);
  });
  test("finds where a widget lives", () => {
    const d = defaultScreens();
    expect(findScreen(d, "agents")!.id).toBe("agents");
    expect(findScreen(removeScreen(d, "agents"), "agents")!.id).toBe("home");
    expect(findScreen(d, "metronome")).toBeNull(); expect(findScreen(d, "tools")!.id).toBe("tools");
  });
});
describe("the compact view", () => {
  const row = (l: string) => firstRow(items(l)).map((i) => `${i.w}:${i.s}`).join(" ");
  test("is one full row, never more", () => {
    expect(row("now:f player:m system:s tasks:m")).toBe("player:m"); expect(row("now:f")).toBe("now:f"); expect(row("timer:s tasks:m awake:s")).toBe("timer:s awake:s");
    expect(row("weather:l tasks:m")).toBe("weather:m"); expect(row("timer:s thismac:m")).toBe("timer:m"); expect(row("timer:s tasks:m")).toBe("timer:s tasks:s");
    expect(row("clipboard:f")).toBe("clipboard:f"); expect(row("clock:s")).toBe("clock:s"); expect(row("")).toBe("");
  });
  test("an older saved screen gets it too, and one can show everything", () => {
    const l = normalizeScreens([{ id: "home", name: "Home", icon: "home", items: [{ w: "player", s: "m" }], peek: true }]); expect(l[0]).not.toHaveProperty("peek"); expect(patchScreen(l, "home", { tall: true })[0]!.tall).toBe(true);
  });
});

describe("no empty places", () => {
  const fit = (l: string, cols: number, whole?: (w: string) => boolean) => fitRows(items(l), cols, whole).map((i) => `${i.w}:${i.s}${i.span}${i.rows > 1 ? "x2" : ""}`).join(" ");
  test("a full layout stays as it was chosen", () => { expect(fit("player:m time:s tasks:m system:s", 3)).toBe("player:m2 time:s1 tasks:m2 system:s1"); expect(fit("", 3)).toBe(""); });
  test("the last row is filled, in the medium layout where there is one", () => {
    expect(fit("player:m lyrics:s system:s tasks:m notes:s time:s", 3)).toBe("player:m2 lyrics:s1 system:s1 tasks:m2 notes:s1 time:m2");
    expect(fit("time:s clock:s", 3)).toBe("time:m2 clock:s1"); expect(fit("clock:s", 3)).toBe("clock:s3"); expect(fit("player:m", 3)).toBe("player:m3");
    expect(fit("player:m time:s", 2)).toBe("player:m2 time:m2");
  });
  test("beside a tall one, a small one grows down", () => { expect(fit("clock:s weather:l", 3)).toBe("clock:s1x2 weather:l2x2"); });
  test("a player with its lyrics open takes the row, and the rest closes up", () => { expect(fit("player:m time:s tasks:m", 3, (w) => w === "player")).toBe("player:m3 time:s1 tasks:m2"); });
  test("whatever the list, no place stays empty at the end and nothing is lost", () => {
    const all = CATALOG.filter((c) => !c.auto); let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 400; k++) {
      const l = all.filter(() => rnd(4) === 0).map((c) => ({ w: c.id, s: c.sizes[rnd(c.sizes.length)]! })), before = JSON.stringify(l);
      for (const cols of [2, 3]) {
        const f = fitRows(l, cols), rows = (x: { span: number; rows: number }[]) => x.reduce((a, i) => a + i.span * i.rows, 0);
        expect(f.map((i) => i.w)).toEqual(l.map((i) => i.w)); expect(f.every((i) => i.span <= cols)).toBe(true); holes += rows(f) % cols ? 1 : 0; runs++;
      }
      expect(JSON.stringify(l)).toBe(before);
    }
    expect(holes / runs).toBeLessThan(0.02);
  });
  let holes = 0, runs = 0;
});

test("the page it always opens on must have a tab, or be the player", () => {
  const l = defaultScreens(), id = visible(l)[1]!.id;
  expect(opensAt(l, "")).toBeNull();
  expect(opensAt(l, id)).toBe(id);
  expect(opensAt(patchScreen(l, id, { hidden: true }), id)).toBeNull();
  expect(opensAt(removeScreen(l, id), id)).toBeNull();
  expect(opensAt(l, "w:player")).toBe("w:player");
});
