import { expect, test } from "bun:test";
import { DEFAULT_LAYOUT, layoutMetrics, normalizeLayout } from "./layout";
import { DEFAULTS, normalize } from "./settings";

test("layout names are normalized, anything else falls back to Island", () => {
  expect(normalizeLayout("desk")).toBe("desk");
  expect(normalizeLayout("command")).toBe("command");
  expect(normalizeLayout("grid")).toBe(DEFAULT_LAYOUT);
  expect(normalizeLayout(undefined)).toBe("island");
});
test("each layout needs different room", () => {
  expect(layoutMetrics("island")).toMatchObject({ dock: "float", rail: 0 });
  expect(layoutMetrics("island").below).toBeGreaterThan(0);
  expect(layoutMetrics("command")).toMatchObject({ dock: "row", below: 0, search: true });
  expect(layoutMetrics("desk")).toMatchObject({ dock: "rail", below: 0 });
  expect(layoutMetrics("desk").rail).toBeGreaterThan(0);
});
test("settings keep a valid layout and repair a bad one", () => {
  expect(DEFAULTS.layout).toBe("island");
  expect(normalize({ layout: "desk" }).layout).toBe("desk");
  expect(normalize({ layout: "nonsense" }).layout).toBe("island");
  expect(normalize({ layout: 3 }).layout).toBe("island");
  expect(normalize(null).layout).toBe("island");
});
