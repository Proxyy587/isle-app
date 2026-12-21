import { describe, expect, test } from "bun:test";
import { clampBpm, dueBeats, pushTap, tapBpm, tempoWord } from "./metronome-model";

describe("metronome model", () => {
  test("clampBpm", () => { expect(clampBpm(10)).toBe(30); expect(clampBpm(999)).toBe(300); expect(clampBpm(97.6)).toBe(98); expect(clampBpm(NaN)).toBe(120); });
  test("tap needs two taps and reads the gap", () => { expect(tapBpm([0])).toBeNull(); expect(tapBpm([0, 500])).toBe(120); expect(tapBpm([0, 600, 1200, 1800])).toBe(100); });
  test("a long pause restarts the count", () => { expect(pushTap([0, 500], 5000)).toEqual([5000]); expect(pushTap([0], 400)).toEqual([0, 400]); });
  test("only the last six taps count", () => { let t: number[] = []; for (let i = 0; i < 10; i++) t = pushTap(t, i * 500); expect(t.length).toBe(6); expect(tapBpm(t)).toBe(120); });
  test("dueBeats schedules inside the horizon and accents beat 1", () => {
    const r = dueBeats(0, 0, 2.05, 120, 4); // 0.5 s per beat: 0, .5, 1, 1.5, 2
    expect(r.beats.map((b) => b.at)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(r.beats.map((b) => b.accent)).toEqual([true, false, false, false, true]);
    expect(r.index).toBe(1); expect(r.next).toBeCloseTo(2.5);
  });
  test("nothing due when the next beat is past the horizon", () => { expect(dueBeats(5, 2, 4, 90, 4)).toEqual({ beats: [], next: 5, index: 2 }); });
  test("a one-beat bar accents every beat", () => { expect(dueBeats(0, 0, 1.1, 60, 1).beats.every((b) => b.accent)).toBe(true); });
  test("tempoWord", () => { expect(tempoWord(50)).toBe("Largo"); expect(tempoWord(120)).toBe("Allegro"); expect(tempoWord(200)).toBe("Presto"); });
});
