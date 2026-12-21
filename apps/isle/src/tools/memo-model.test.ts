import { expect, test } from "bun:test";
import { clock, extOf, mimeForExt, pickMime, sizeLabel, whenLabel } from "./memo-model";

test("format choice follows what the webview supports", () => {
  expect(pickMime(() => true)).toEqual({ mime: "audio/webm;codecs=opus", ext: "webm" });
  expect(pickMime((m) => m === "audio/mp4")).toEqual({ mime: "audio/mp4", ext: "mp4" });
  expect(pickMime(() => false)).toBeNull();
  expect(mimeForExt("mp4")).toBe("audio/mp4");
  expect(extOf("memo-1.webm")).toBe("webm");
});
test("labels", () => {
  expect(clock(0)).toBe("0:00"); expect(clock(65.9)).toBe("1:05"); expect(clock(-3)).toBe("0:00");
  expect(sizeLabel(900)).toBe("900 B"); expect(sizeLabel(20480)).toBe("20 KB"); expect(sizeLabel(3 * 1048576)).toBe("3.0 MB");
  const now = new Date(2026, 5, 10, 15, 0).getTime();
  expect(whenLabel(new Date(2026, 5, 10, 9, 5).getTime() / 1000, now)).toMatch(/^Today /);
  expect(whenLabel(new Date(2026, 5, 9, 9, 5).getTime() / 1000, now)).toMatch(/^Yesterday /);
  expect(whenLabel(new Date(2026, 4, 1, 9, 5).getTime() / 1000, now)).not.toMatch(/Today|Yesterday/);
});
