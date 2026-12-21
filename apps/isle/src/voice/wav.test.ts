import { expect, test } from "bun:test";
import { encodeWav, hasSpeech, resample, toBase64 } from "./wav";

test("wav header and size", () => {
  const w = encodeWav(new Float32Array(1600));
  expect(String.fromCharCode(...w.subarray(0, 4))).toBe("RIFF");
  expect(String.fromCharCode(...w.subarray(8, 12))).toBe("WAVE");
  expect(w.length).toBe(44 + 3200);
  expect(new DataView(w.buffer).getUint32(24, true)).toBe(16000);
});
test("resample 48k to 16k", () => { expect(resample(new Float32Array(4800), 48000).length).toBe(1600); });
test("silence is not speech, a tone is", () => {
  expect(hasSpeech(new Float32Array(16000))).toBe(false);
  const t = new Float32Array(16000).map((_, i) => 0.3 * Math.sin(i / 8));
  expect(hasSpeech(t)).toBe(true);
});
test("base64 matches btoa", () => { expect(toBase64(new Uint8Array([104, 105]))).toBe("aGk="); });
