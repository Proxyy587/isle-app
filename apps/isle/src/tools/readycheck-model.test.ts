import { expect, test } from "bun:test";
import { allReady, diskRow, lightRow, manualRow, meanBrightness, micRow, rmsLevel } from "./readycheck-model";

test("brightness of flat frames", () => {
  expect(meanBrightness(new Uint8ClampedArray(64).fill(0))).toBe(0);
  const white = new Uint8ClampedArray(64).fill(255);
  expect(Math.round(meanBrightness(white))).toBe(255);
  expect(meanBrightness([])).toBe(0);
});
test("light rows", () => {
  expect(lightRow(null).state).toBe("idle");
  expect(lightRow(20).state).toBe("bad");
  expect(lightRow(60).state).toBe("warn");
  expect(lightRow(130).state).toBe("ok");
  expect(lightRow(200).state).toBe("warn");
  expect(lightRow(240).state).toBe("bad");
});
test("disk rows", () => {
  expect(diskRow(null).state).toBe("idle");
  expect(diskRow(3).state).toBe("bad");
  expect(diskRow(12).state).toBe("warn");
  expect(diskRow(182.4).detail).toBe("182 GB free");
  expect(diskRow(40.26).detail).toBe("40.3 GB free");
});
test("mic rows", () => {
  expect(micRow(null, null).state).toBe("bad");
  expect(micRow("MacBook Mic", "Discord").state).toBe("warn");
  expect(micRow("MacBook Mic", null).state).toBe("ok");
});
test("rms level", () => {
  expect(rmsLevel([])).toBe(0);
  expect(rmsLevel(new Array(10).fill(128))).toBe(0);
  expect(rmsLevel(new Array(10).fill(255))).toBe(1);
});
test("ready needs every tick", () => {
  expect(allReady([lightRow(130), manualRow("m-frame", "Framing", false, "")])).toBe(false);
  expect(allReady([lightRow(130), manualRow("m-frame", "Framing", true, "")])).toBe(true);
  expect(allReady([lightRow(20), manualRow("m-frame", "Framing", true, "")])).toBe(false);
});
