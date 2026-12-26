import { expect, test } from "bun:test";
import type { SystemEvent } from "../platform/bridge";
import { glanceOf, shortName, squash } from "./system-model";

const ON = { volumeGlance: true, brightnessGlance: true, powerGlance: true, deviceGlance: true };
const device = (name: string, on = true, percent: number | null = null): SystemEvent => ({ kind: "device", name, type: "headphones", on, percent });
const power = (what: Extract<SystemEvent, { kind: "power" }>["what"], percent: number) => glanceOf({ kind: "power", what, percent }, ON)!;

test("volume and brightness are a number", () => {
  expect(glanceOf({ kind: "volume", level: 40, muted: false }, ON)).toMatchObject({ id: "volume", icon: "volume", value: "40%" });
  expect(glanceOf({ kind: "volume", level: 40, muted: true }, ON)).toMatchObject({ icon: "muted", value: "Off" });
  expect(glanceOf({ kind: "volume", level: 0, muted: false }, ON)).toMatchObject({ icon: "muted", value: "0%" });
  expect(glanceOf({ kind: "brightness", level: 62.6 }, ON)).toMatchObject({ icon: "brightness", value: "63%" });
});
test("power is an icon and a number", () => {
  expect(power("plugged", 64)).toMatchObject({ value: "64%", icon: "charging", tone: "ok" });
  expect(power("unplugged", 64)).toMatchObject({ value: "64%", icon: "battery" });
  expect(power("full", 100).value).toBe("100%");
  expect(power("low", 10)).toMatchObject({ value: "10%", text: "Low battery, 10%", tone: "warn", loud: true });
  expect(power("saver-on", 50)).toMatchObject({ icon: "bolt", value: "On" });
});
test("a device is its name without the owner's, and only the open island has room for it", () => {
  expect(shortName("Sam's AirPods Pro")).toBe("AirPods Pro");
  expect(shortName("Sam Lee’s AirPods")).toBe("AirPods");
  expect(shortName("Bose QC45")).toBe("Bose QC45");
  expect(shortName("  ")).toBe("Audio device");
  expect(glanceOf(device("Sam's AirPods Pro"), ON)).toMatchObject({ value: "On", text: "AirPods Pro connected", icon: "headphones", tone: "ok" });
  expect(glanceOf(device("AirPods Pro", false), ON)).toMatchObject({ value: "Off", text: "AirPods Pro disconnected" });
  expect(glanceOf(device("AirPods", true, 80), ON)).toMatchObject({ value: "80%", text: "AirPods 80%" });
});
test("nothing beside the camera is longer than it has room for", () => {
  const all = [...(["plugged", "unplugged", "full", "low", "saver-on", "saver-off"] as const).map((w) => power(w, 100)), glanceOf(device("Sony WH-1000XM5 Headset"), ON)!, glanceOf({ kind: "volume", level: 100, muted: false }, ON)!];
  for (const g of all) { expect(g.value!.length).toBeLessThanOrEqual(4); expect(g.label).toBeUndefined(); }
});
test("each kind can be switched off", () => {
  expect(glanceOf({ kind: "volume", level: 1, muted: false }, { ...ON, volumeGlance: false })).toBeNull();
  expect(glanceOf({ kind: "brightness", level: 1 }, { ...ON, brightnessGlance: false })).toBeNull();
  expect(glanceOf({ kind: "power", what: "low", percent: 9 }, { ...ON, powerGlance: false })).toBeNull();
  expect(glanceOf(device("AirPods"), { ...ON, deviceGlance: false })).toBeNull();
});
test("a flood keeps the last level of each kind and every word", () => {
  const v = (level: number): SystemEvent => ({ kind: "volume", level, muted: false });
  expect(squash([v(1), v(2), device("A"), { kind: "brightness", level: 5 }, v(3), device("B")])).toEqual([device("A"), { kind: "brightness", level: 5 }, v(3), device("B")]);
});
