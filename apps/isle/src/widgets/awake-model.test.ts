import { describe, expect, test } from "bun:test";
import { AWAKE_CHOICES, activeChoice, awakeLine, clockText, secsLeft } from "./awake-model";

describe("keep awake model", () => {
  test("choices are 15 min, 1 hour, until off", () => { expect(AWAKE_CHOICES.map((c) => c.secs)).toEqual([900, 3600, null]); });
  test("secsLeft", () => { expect(secsLeft(null, 5)).toBeNull(); expect(secsLeft(10_500, 10_000)).toBe(1); expect(secsLeft(5_000, 10_000)).toBe(0); });
  test("clockText", () => { expect(clockText(0)).toBe("0:00"); expect(clockText(59)).toBe("0:59"); expect(clockText(900)).toBe("15:00"); expect(clockText(3600)).toBe("1:00:00"); expect(clockText(3725)).toBe("1:02:05"); });
  test("awakeLine", () => {
    expect(awakeLine({ on: false, untilMs: null, supported: false }, 0)).toContain("Not available");
    expect(awakeLine({ on: false, untilMs: null, supported: true }, 0)).toContain("sleep normally");
    expect(awakeLine({ on: true, untilMs: null, supported: true }, 0)).toContain("until you turn it off");
    expect(awakeLine({ on: true, untilMs: 61_000, supported: true }, 0)).toBe("Staying awake · 1:01 left");
  });
  test("activeChoice", () => { expect(activeChoice({ on: false, untilMs: null }, "1h")).toBeNull(); expect(activeChoice({ on: true, untilMs: null }, null)).toBe("off"); expect(activeChoice({ on: true, untilMs: 9 }, "1h")).toBe("1h"); expect(activeChoice({ on: true, untilMs: 9 }, null)).toBeNull(); });
});
