// Turning what people say into numbers, durations and clock times. Pure functions: the router and the tests use them,
// nothing here touches the island or the OS.

const ONES: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Words that speech models drop in when people hesitate. Never meant. */
export const FILLERS = new Set(["um", "umm", "uh", "uhh", "uhm", "erm", "er", "hmm", "mm", "mmm"]);

/** Lower-case words with punctuation gone, fillers removed. What the matchers read. */
export function words(text: string): string[] {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9':.%\s-]/g, " ").replace(/(?<![0-9]):|:(?![0-9])|(?<![0-9])\.|\.(?![0-9])/g, " ").split(/\s+/).map((w) => w.replace(/^-+|-+$/g, "")).filter((w) => w && !FILLERS.has(w));
}

/** Spoken number words become digits: "twenty five" -> "25", "one hundred and five" -> "105". Other words pass through. */
export function numberize(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t in TENS) {
      let n = TENS[t]!;
      const nx = tokens[i + 1];
      if (nx && nx in ONES && ONES[nx]! > 0 && ONES[nx]! < 10) { n += ONES[nx]!; i++; }
      out.push(String(n));
    } else if (t in ONES) {
      let n = ONES[t]!;
      if (tokens[i + 1] === "hundred") {
        n *= 100; i++;
        let j = i + 1;
        if (tokens[j] === "and") j++;
        const nx = tokens[j];
        if (nx && nx in TENS) { n += TENS[nx]!; j++; const o = tokens[j]; if (o && o in ONES && ONES[o]! > 0 && ONES[o]! < 10) { n += ONES[o]!; j++; } i = j - 1; }
        else if (nx && nx in ONES) { n += ONES[nx]!; i = j; }
      }
      out.push(String(n));
    } else out.push(t);
  }
  return out;
}

const UNIT_S: Record<string, number> = { hour: 3600, hours: 3600, hr: 3600, hrs: 3600, minute: 60, minutes: 60, min: 60, mins: 60, second: 1, seconds: 1, sec: 1, secs: 1 };

/**
 * A length of time in seconds, or null: "10 minutes", "an hour and a half", "1 hour 5 minutes", "ninety seconds".
 * With `bare`, a lone number ("set a timer for 5") counts as minutes.
 */
export function parseDuration(text: string, bare = false): number | null {
  const t = numberize(words(text)).join(" ");
  let total = 0, found = false;
  const re = /(\d+(?:\.\d+)?|an?|half(?: an?)?)\s+(?:and a half\s+)?(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b(?:\s+and\s+(?:a\s+)?half\b)?/g;
  for (const m of t.matchAll(re)) {
    const raw = m[1]!, unit = UNIT_S[m[2]!]!;
    let n = raw.startsWith("half") ? 0.5 : /^an?$/.test(raw) ? 1 : Number(raw);
    if (/and a half/.test(m[0]!)) n += 0.5;
    total += n * unit; found = true;
  }
  if (found) return Math.round(total);
  if (/\bquarter of an hour\b/.test(t)) return 900;
  if (bare) { const m = t.match(/\b(\d+(?:\.\d+)?)\b/); if (m) return Math.round(Number(m[1]) * 60); }
  return null;
}

/** A time of day as "HH:MM" (24 h), or null: "7 am", "7:30 pm", "seven thirty", "half past six", "quarter to eight", "noon". */
export function parseClock(text: string, now = new Date()): string | null {
  const t = numberize(words(text)).join(" ");
  const hm = (h: number, m: number) => (h < 0 || h > 23 || m < 0 || m > 59 ? null : `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
  if (/\bnoon\b/.test(t)) return "12:00";
  if (/\bmidnight\b/.test(t)) return "00:00";
  let m = t.match(/\b(half|quarter) (past|to) (\d{1,2})\b(?:\s*(a m|p m|am|pm))?/);
  if (m) {
    const base = Number(m[3]), off = m[1] === "half" ? 30 : 15;
    let h = m[2] === "past" ? base : base - 1, min = m[2] === "past" ? off : 60 - off;
    if (h < 0) h = 23;
    return hm(applyMeridiem(h, m[4], now), min);
  }
  m = t.match(/\b(\d{1,2})(?::|\s+(?:oh\s+)?)?(\d{2})?\s*(a m|p m|am|pm|o'?clock)?(?!\d)/);
  if (!m) return null;
  const h = Number(m[1]);
  let min = m[2] ? Number(m[2]) : 0;
  if (!m[2]) { const oh = t.match(/\b(\d{1,2}) oh (\d)\b/); if (oh) min = Number(oh[2]); }
  const mer = m[3] && /m$/.test(m[3].replace(/\s/g, "")) ? m[3] : undefined;
  if (h > 24 || (min > 59)) return null;
  return hm(applyMeridiem(h, mer, now), min);
}

/** 12-hour to 24-hour. With no am/pm the next occurrence wins: "7" at 3 pm means 7 pm; at 8 am it means 7 am tomorrow, so 07. */
function applyMeridiem(h: number, mer: string | undefined, now: Date): number {
  const m = mer?.replace(/\s/g, "");
  if (m === "am") return h === 12 ? 0 : h;
  if (m === "pm") return h === 12 ? 12 : h + 12;
  if (h >= 13 || h === 0) return h % 24;
  const cur = now.getHours();
  const am = h === 12 ? 0 : h, pm = h === 12 ? 12 : h + 12;
  // Next time the clock reads this hour, forwards from now.
  const nextAm = (am - cur + 24) % 24 || 24, nextPm = (pm - cur + 24) % 24 || 24;
  return nextAm <= nextPm ? am : pm;
}

/** "1:05" style text for a number of seconds, for confirmations ("Timer 10:00"). */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, "0"), ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
