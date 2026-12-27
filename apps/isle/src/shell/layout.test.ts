import { expect, test } from "bun:test";
import { BAR_SIDE, barPlace, dockWidth, DEFAULT_LAYOUT, layoutMetrics, normalizeLayout } from "./layout";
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
const TABS = ["Home", "Skipper", "Clipboard", "Shelf", "Timer", "Agents", "Tools"];
test("Command: the tabs take the middle of the header, unless the camera is there", () => {
  const open = barPlace({ notch: false, names: TABS, labels: "active", room: 760 });
  expect(open.at).toBe("head"); expect(open.min).toBe(dockWidth(TABS, "active") + 2 * BAR_SIDE); expect(open.min).toBeLessThanOrEqual(760);
  expect(barPlace({ notch: true, names: TABS, labels: "active", room: 760 }).at).toBe("row");
});
test("Command: tabs that do not fit beside date and buttons get a row, never wider than the window", () => {
  const many = [...TABS, ...Array.from({ length: 5 }, (_, i) => `A long name ${i}`)];
  for (const labels of ["active", "all", "none"] as const) for (const room of [420, 560, 760]) {
    const p = barPlace({ notch: false, names: many, labels, room }); expect(p.min).toBeLessThanOrEqual(room); expect(p.at === "head").toBe(dockWidth(many, p.labels) + 2 * BAR_SIDE <= room);
  }
});
test("Command: all names are shown only when all of them fit", () => {
  expect(barPlace({ notch: true, names: TABS.slice(0, 3), labels: "all", room: 760 }).labels).toBe("all");
  expect(barPlace({ notch: true, names: [...TABS, ...TABS], labels: "all", room: 760 }).labels).toBe("active");
});
test("icons are Isle's own unless the system's are asked for", () => {
  expect(DEFAULTS.icons).toBe("isle"); expect(normalize({ icons: "system" }).icons).toBe("system"); expect(normalize({ icons: "nonsense" }).icons).toBe("isle");
});
