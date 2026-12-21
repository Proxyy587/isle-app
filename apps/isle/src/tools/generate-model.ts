// Generate: ids, passwords, timestamps and filler text. Randomness comes from crypto.getRandomValues; `RandInt` is
// injectable so tests can be deterministic.
export type RandInt = (maxExclusive: number) => number;

/** Uniform integer in [0, max) with no modulo bias. */
export const cryptoInt: RandInt = (max) => {
  if (max <= 0 || max > 2 ** 32) throw new Error("range");
  const limit = Math.floor(2 ** 32 / max) * max, buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0]! >= limit);
  return buf[0]! % max;
};

export function uuid4(rand: RandInt = cryptoInt): string {
  const b = Array.from({ length: 16 }, () => rand(256));
  b[6] = (b[6]! & 0x0f) | 0x40; b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface PasswordOpts { length: number; lower: boolean; upper: boolean; digits: boolean; symbols: boolean; noLookalikes: boolean }
export const DEFAULT_PASSWORD: PasswordOpts = { length: 20, lower: true, upper: true, digits: true, symbols: true, noLookalikes: true };
const SETS = { lower: "abcdefghijklmnopqrstuvwxyz", upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", digits: "0123456789", symbols: "!@#$%^&*-_=+?" };
const LOOK = /[Il1O0o]/g;

/** At least one character from every chosen set, the rest from all of them, then shuffled. Null when no set is chosen. */
export function password(o: PasswordOpts, rand: RandInt = cryptoInt): string | null {
  const sets = (["lower", "upper", "digits", "symbols"] as const).filter((k) => o[k]).map((k) => (o.noLookalikes ? SETS[k].replace(LOOK, "") : SETS[k]));
  if (!sets.length) return null;
  const len = Math.min(128, Math.max(sets.length, Math.round(o.length))), all = sets.join("");
  const out = sets.map((s) => s[rand(s.length)]!);
  while (out.length < len) out.push(all[rand(all.length)]!);
  for (let i = out.length - 1; i > 0; i--) { const j = rand(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out.join("");
}
/** Rough strength in bits of a password drawn with `o`. */
export function entropyBits(o: PasswordOpts): number {
  const n = (["lower", "upper", "digits", "symbols"] as const).reduce((a, k) => a + (o[k] ? SETS[k].replace(o.noLookalikes ? LOOK : /$^/g, "").length : 0), 0);
  return n ? Math.round(Math.min(128, Math.max(1, o.length)) * Math.log2(n)) : 0;
}
export function strengthLabel(bits: number): string { return bits < 40 ? "Weak" : bits < 64 ? "Fair" : bits < 100 ? "Strong" : "Very strong"; }

export const unixNow = (now = Date.now()) => ({ seconds: Math.floor(now / 1000), millis: now });

const W = "calm harbour paper lantern quiet signal morning gentle window copper meadow river pocket little compass thread silver garden notebook evening bright small orchard ladder whisper kettle pebble northern bridge simple honest slow lamp window cedar field".split(" ");
/** Our own filler: lowercase word soup shaped into sentences and paragraphs. */
export function filler(paragraphs: number, rand: RandInt = cryptoInt): string {
  const para = () => Array.from({ length: 2 + rand(3) }, () => {
    const s = Array.from({ length: 6 + rand(8) }, () => W[rand(W.length)]!).join(" ");
    return s[0]!.toUpperCase() + s.slice(1) + ".";
  }).join(" ");
  return Array.from({ length: Math.min(10, Math.max(1, paragraphs)) }, para).join("\n\n");
}
