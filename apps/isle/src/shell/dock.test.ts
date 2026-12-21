import { expect, test } from "bun:test";
import { dockNeighbour, shortcutLabel, tabForKey } from "./dock";
import { springCurve } from "./spring";

test("shortcut labels are one-based and platform aware", () => {
  expect(shortcutLabel(0, true)).toBe("⌥1");
  expect(shortcutLabel(2, false)).toBe("Alt+3");
});
test("Alt+digit maps to a tab only when it exists", () => {
  expect(tabForKey("1", 6)).toBe(0);
  expect(tabForKey("6", 6)).toBe(5);
  expect(tabForKey("7", 6)).toBe(-1);
  expect(tabForKey("0", 6)).toBe(-1);
  expect(tabForKey("a", 6)).toBe(-1);
});
test("arrow neighbours stay inside the list", () => {
  const ids = ["a", "b", "c"];
  expect(dockNeighbour(ids, "a", 1)).toBe("b");
  expect(dockNeighbour(ids, "a", -1)).toBeNull();
  expect(dockNeighbour(ids, "c", 1)).toBeNull();
  expect(dockNeighbour(ids, null, 1)).toBe("a");
});
test("springCurve starts at 0, ends at 1 and settles in a sane time", () => {
  const c = springCurve({ response: 0.3, damping: 0.88 });
  expect(c.css.startsWith("linear(0,")).toBe(true);
  expect(c.css.endsWith(", 1)")).toBe(true);
  expect(c.ms).toBeGreaterThan(100);
  expect(c.ms).toBeLessThan(1500);
});
