import { expect, test } from "bun:test";
import type { SystemEvent } from "../platform/bridge";
import { glanceOf, shortName, squash } from "./system-model";

const ON = { volumeGlance: true, brightnessGlance: true, powerGlance: true, deviceGlance: true };
const device = (name: string, on = true, percent: number | null = null): SystemEvent => ({ kind: "device", name, type: "headphones", on, percent });
const power = (what: Extract<SystemEvent, { kind: "power" }>["what"], percent: number) => glanceOf({ kind: "power", what, percent }, ON)!;

test("volume is a bar, and empty when muted", () => {
  expect(glanceOf({ kind: "volume", level: 40, muted: false }, ON)).toMatchObject({ id: "volume", icon: "volume", level: 40 });
  expect(glanceOf({ kind: "volume", level: 40, muted: true }, ON)).toMatchObject({ icon: "muted", level: 0 });
  expect(glanceOf({ kind: "volume", level: 0, muted: false }, ON)).toMatchObject({ icon: "muted", level: 0 });
});
test("brightness is a bar", () => { expect(glanceOf({ kind: "brightness", level: 63 }, ON)).toMatchObject({ icon: "brightness", level: 63 }); });
test("power says what happened", () => {
  expect(power("plugged", 64)).toMatchObject({ text: "Charging 64%", icon: "charging", tone: "ok" });
  expect(power("plugged", 80).text).toBe("Plugged in");
  expect(power("plugged", 100).text).toBe("Charged");
  expect(power("unplugged", 64).text).toBe("Battery 64%");
  expect(power("low", 10)).toMatchObject({ text: "Low 10%", tone: "warn", loud: true });
  expect(power("saver-on", 50).text).toBe("Low Power on");
});
test("a device is its name without the owner's", () => {
  expect(shortName("Sam's AirPods Pro")).toBe("AirPods Pro");
  expect(shortName("Sam Lee’s AirPods")).toBe("AirPods");
  expect(shortName("Bose QC45")).toBe("Bose QC45");
  expect(shortName("  ")).toBe("Audio device");
  expect(glanceOf(device("Sam's AirPods Pro"), ON)).toMatchObject({ text: "AirPods Pro", icon: "headphones", tone: "ok" });
  expect(glanceOf(device("AirPods Pro", false), ON)?.text).toBe("AirPods Pro off");
  expect(glanceOf(device("Sony WH-1000XM5 Headset", false), ON)?.text).toBe("Sony WH-10… off");
  expect(glanceOf(device("AirPods", true, 80), ON)?.text).toBe("AirPods 80%");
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
