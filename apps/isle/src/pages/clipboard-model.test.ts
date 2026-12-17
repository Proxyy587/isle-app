import { expect, test } from "bun:test";
import { add, classify, expire, togglePin, view, type Item } from "./clipboard-model";

test("classify", () => {
  expect(classify("https://example.com/a?b=1")).toBe("link");
  expect(classify("#0A84FF")).toBe("color");
  expect(classify("rgb(10, 20, 30)")).toBe("color");
  expect(classify("const a = 1;\nfunction f() { return a; }")).toBe("code");
  expect(classify("meet at 5 near the station")).toBe("text");
});

test("a repeat moves to the top and keeps its pin", () => {
  let l: Item[] = [];
  l = add(l, "one", 10, 1); l = add(l, "two", 10, 2);
  l = togglePin(l, l.find((i) => i.text === "one")!.id);
  l = add(l, "one", 10, 3);
  expect(l.map((i) => i.text)).toEqual(["one", "two"]);
  expect(l[0]!.pinned).toBe(true);
  expect(l).toHaveLength(2);
});

test("cap cuts the oldest unpinned, never pinned", () => {
  let l: Item[] = [];
  for (let i = 0; i < 5; i++) l = add(l, `t${i}`, 3, i);
  l = togglePin(l, l.find((i) => i.text === "t0")?.id ?? "none");
  l = add(l, "new", 3, 10);
  expect(l.filter((i) => !i.pinned)).toHaveLength(3);
});

test("blank text is ignored", () => { expect(add([], "  \n ", 5)).toEqual([]); });

test("filter and search; pinned sort first", () => {
  let l: Item[] = [];
  l = add(l, "https://a.dev", 9, 1); l = add(l, "hello world", 9, 2); l = add(l, "#fff", 9, 3);
  expect(view(l, "link", "").map((i) => i.text)).toEqual(["https://a.dev"]);
  expect(view(l, "all", "WORLD")).toHaveLength(1);
  l = togglePin(l, l.find((i) => i.text === "https://a.dev")!.id);
  expect(view(l, "all", "")[0]!.text).toBe("https://a.dev");
  expect(view(l, "pinned", "")).toHaveLength(1);
});

test("expire keeps pinned and fresh", () => {
  let l: Item[] = [];
  l = add(l, "old", 9, 0); l = add(l, "pinned old", 9, 0); l = togglePin(l, l[0]!.id); l = add(l, "fresh", 9, 1000);
  expect(expire(l, 500, 1000).map((i) => i.text).sort()).toEqual(["fresh", "pinned old"]);
  expect(expire(l, 0, 1e9)).toHaveLength(3);
});

import { addImage } from "./clipboard-model";
test("images: same picture moves to the top, old ones are capped", () => {
  let l = addImage([], "data:a", 50, 1);
  l = addImage(l, "data:b", 50, 2); l = addImage(l, "data:a", 50, 3);
  expect(l.map((i) => i.img)).toEqual(["data:a", "data:b"]);
  let many = [] as ReturnType<typeof addImage>; for (let i = 0; i < 20; i++) many = addImage(many, `data:${i}`, 50, i, 5);
  expect(many.filter((i) => i.kind === "image").length).toBe(5);
});
