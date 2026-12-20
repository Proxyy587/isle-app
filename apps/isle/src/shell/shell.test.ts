import { describe, expect, test } from "bun:test";
import { Spring, SPRINGS } from "./spring";
import { Machine, UNATTENDED_MS, type IslandState } from "./machine";
import { normalize, DEFAULTS } from "./settings";

function rig(openOn: "hover" | "click" | "hover+click" | "hotkey" = "hover+click") {
  const queue: { at: number; fn: () => void; dead: boolean }[] = [];
  let now = 0;
  const log: IslandState[] = [];
  const m = new Machine({ openOn, hoverInMs: 100, hoverOutMs: 300 }, (fn, ms) => {
    const t = { at: now + ms, fn, dead: false };
    queue.push(t);
    return () => { t.dead = true; };
  }, (s) => log.push(s));
  const advance = (ms: number) => {
    now += ms;
    for (const t of queue.filter((q) => !q.dead && q.at <= now)) { t.dead = true; t.fn(); }
  };
  return { m, advance, log };
}

test("spring settles on target without overshoot when critically damped", () => {
  const s = new Spring(0, { response: 0.3, damping: 1 });
  s.to(100);
  let max = 0;
  for (let i = 0; i < 240; i++) { s.step(1 / 60); max = Math.max(max, s.value); }
  expect(s.settled).toBe(true);
  expect(s.value).toBe(100);
  expect(max).toBeLessThanOrEqual(100.01);
});

test("underdamped spring overshoots then settles", () => {
  const s = new Spring(0, SPRINGS.open);
  s.to(100);
  let max = 0;
  for (let i = 0; i < 300; i++) { s.step(1 / 60); max = Math.max(max, s.value); }
  expect(max).toBeGreaterThan(100);
  expect(s.value).toBe(100);
});

test("spring is frame-rate independent enough", () => {
  const a = new Spring(0); a.to(50);
  const b = new Spring(0); b.to(50);
  for (let i = 0; i < 30; i++) a.step(1 / 60);
  for (let i = 0; i < 15; i++) b.step(1 / 30);
  expect(Math.abs(a.value - b.value)).toBeLessThan(0.5);
});

test("hover opens after the delay and closes after leaving", () => {
  const { m, advance, log } = rig();
  m.pointer(true);
  advance(99); expect(m.state).toBe("hidden");
  advance(2); expect(m.state).toBe("open");
  m.pointer(false);
  advance(299); expect(m.state).toBe("open");
  advance(2); expect(m.state).toBe("hidden");
  expect(log).toEqual(["open", "hidden"]);
});

test("a quick graze never opens", () => {
  const { m, advance } = rig();
  m.pointer(true); advance(50); m.pointer(false); advance(500);
  expect(m.state).toBe("hidden");
});

test("coming back before the close delay keeps it open", () => {
  const { m, advance } = rig();
  m.pointer(true); advance(120);
  m.pointer(false); advance(200); m.pointer(true); advance(500);
  expect(m.state).toBe("open");
});

test("closes to compact while something is live", () => {
  const { m, advance } = rig();
  m.setLive(true);
  expect(m.state).toBe("compact");
  m.pointer(true); advance(120); expect(m.state).toBe("open");
  m.pointer(false); advance(400); expect(m.state).toBe("compact");
  m.setLive(false); expect(m.state).toBe("hidden");
});

test("hold keeps it open, release closes it after the delay", () => {
  const { m, advance } = rig();
  m.pointer(true); advance(120);
  const release = m.hold();
  m.pointer(false); advance(1000);
  expect(m.state).toBe("open");
  release(); advance(301);
  expect(m.state).toBe("hidden");
});

test("click-only mode ignores hover; hotkey mode ignores both", () => {
  const a = rig("click");
  a.m.pointer(true); a.advance(500); expect(a.m.state).toBe("hidden");
  a.m.click(); expect(a.m.state).toBe("open");
  const b = rig("hotkey");
  b.m.click(); b.m.pointer(true); b.advance(500); expect(b.m.state).toBe("hidden");
  b.m.toggle(); expect(b.m.state).toBe("open");
});

test("escape closes even when held", () => {
  const { m, advance } = rig();
  m.pointer(true); advance(120); m.hold();
  m.escape(); expect(m.state).toBe("hidden");
});

test("settings normalize: bad values fall back, ranges clamp, unknown keys survive", () => {
  const s = normalize({ hoverInMs: "fast", scale: 9, roundness: -3, pages: [], extra: 1 });
  expect(s.hoverInMs).toBe(DEFAULTS.hoverInMs);
  expect(s.scale).toBe(1.3);
  expect(s.roundness).toBe(0);
  expect(s.pages.length).toBeGreaterThan(0);
  expect((s as unknown as Record<string, unknown>).extra).toBe(1);
});

test("hover delay: new installs get 220 ms, an old 'None' is upgraded once, a later choice is kept", () => {
  expect(normalize(null).hoverInMs).toBe(220);
  expect(normalize({ hoverInMs: 0, hoverOutMs: 0, pagesSeen: ["v10", "v13"] }).hoverInMs).toBe(220);
  const kept = normalize({ hoverInMs: 0, pagesSeen: ["v10", "v13", "v14"] });
  expect(kept.hoverInMs).toBe(0);
  expect(kept.hoverOutMs).toBe(0);
  expect(normalize({ hoverInMs: 500, pagesSeen: ["v10", "v13", "v14"] }).hoverOutMs).toBe(500);
});

import { activeIndex, parseLrc } from "./lrc";
const lrc = parseLrc("[ar:Someone]\n[00:04.00]one\n[00:13.5]two\n\n[01:02.250]three");
test("lyrics: parses timed lines and skips tags", () => { expect(lrc.map((l) => l.s)).toEqual(["one", "two", "three"]); expect(lrc[2]!.t).toBeCloseTo(62.25); });
test("lyrics: finds the active line", () => { expect(activeIndex(lrc, 1)).toBe(-1); expect(activeIndex(lrc, 4)).toBe(0); expect(activeIndex(lrc, 40)).toBe(1); expect(activeIndex(lrc, 999)).toBe(2); });

import { addRow, clear, firstEmpty, normalizeLayout, place, removeRow, trim } from "./boardmodel";
describe("widget board", () => {
  const known = (id: string) => ["a", "b", "c"].includes(id);
  test("normalize drops unknown and duplicate widgets and fits the row sizes", () => {
    expect(normalizeLayout([["a", "a", "x"], ["b", "zz"]], true, [], known)).toEqual([["a"], ["b", ""]]);
    expect(normalizeLayout(null, false, [["a", "b"]], known)).toEqual([["a", "b"]]);
  });
  test("place moves a widget and swaps when the slot was taken", () => {
    expect(place([["a", "b"]], "a", 0, 1)).toEqual([["b", "a"]]);
    expect(place([["a", ""], ["", ""]], "a", 1, 0)).toEqual([["", ""], ["a", ""]]);
  });
  test("clear, firstEmpty, rows", () => {
    expect(clear([["a", "b"]], 0, 0)).toEqual([["", "b"]]);
    expect(firstEmpty([["a", "b"], ["c", ""]])).toEqual([1, 1]);
    expect(firstEmpty([["a", "b"]])).toBeNull();
    expect(addRow([["a", "b"]]).length).toBe(2);
    expect(removeRow([["a", "b"]], 0).length).toBe(1);
    expect(trim([["a", ""], ["", ""], ["", ""]])).toEqual([["a", ""]]);
  });
});

describe("the island never stays open by accident", () => {
  test("opened by itself with nobody pointing, it closes again", () => {
    const { m, advance } = rig(); m.openNow(); expect(m.state).toBe("open");
    advance(UNATTENDED_MS); expect(m.state).toBe("hidden");
  });
  test("pointing at it keeps it, leaving closes it", () => {
    const { m, advance } = rig(); m.openNow(); m.pointer(true);
    advance(UNATTENDED_MS * 2); expect(m.state).toBe("open");
    m.pointer(false); advance(300); expect(m.state).toBe("hidden");
  });
  test("a hold outlasts the timer, and its release closes it", () => {
    const { m, advance } = rig(); m.openNow(); const release = m.hold();
    advance(UNATTENDED_MS * 2); expect(m.state).toBe("open");
    release(); advance(300); expect(m.state).toBe("hidden");
  });
});
