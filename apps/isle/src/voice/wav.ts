// Microphone samples -> a 16 kHz mono 16-bit WAV, the smallest thing speech services take. Pure, so it is tested.
export const WAV_RATE = 16000;

/** Linear resample. Speech is band-limited, so this is enough for recognition. */
export function resample(input: Float32Array, from: number, to = WAV_RATE): Float32Array {
  if (from === to) return input;
  const n = Math.floor((input.length * to) / from), out = new Float32Array(n), k = from / to;
  for (let i = 0; i < n; i++) {
    const p = i * k, a = Math.floor(p), b = Math.min(a + 1, input.length - 1), f = p - a;
    out[i] = input[a]! * (1 - f) + input[b]! * f;
  }
  return out;
}

export function encodeWav(samples: Float32Array, rate = WAV_RATE): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
  const tag = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  tag(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); tag(8, "WAVE"); tag(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i]!)); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Uint8Array(buf);
}

export function rms(a: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * a[i]!; return Math.sqrt(s / Math.max(1, a.length)); }

/** True when the take holds speech: a loud-enough stretch, not just room noise. Stops silent clips going to the network. */
export function hasSpeech(samples: Float32Array, rate = WAV_RATE): boolean {
  const frame = Math.floor(rate * 0.03); let loud = 0;
  for (let i = 0; i + frame <= samples.length; i += frame) if (rms(samples.subarray(i, i + frame)) > 0.012) loud++;
  return loud >= 4; // about 120 ms of sound
}

export function toBase64(bytes: Uint8Array): string {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
