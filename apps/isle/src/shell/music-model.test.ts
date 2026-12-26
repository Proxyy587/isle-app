import { expect, test } from "bun:test";
import type { Media } from "../platform/bridge";
import { after, pageOf, Peek, songKey } from "./music-model";

const m = (x: Partial<Media> = {}): Media => ({ title: "A", artist: "B", playing: true, position: 0, duration: 100, ...x });

test("buttons answer at once, only where the player can do it", () => {
  expect(after(m(), "playpause").playing).toBe(false);
  expect(after(m({ shuffle: false }), "shuffle").shuffle).toBe(true);
  expect(after(m({ shuffle: null }), "shuffle").shuffle).toBeNull();
  expect(after(m(), "love").loved).toBeUndefined();
  expect(after(m({ loved: true }), "love").loved).toBe(false);
  expect(after(m(), "next")).toEqual(m());
});
test("repeat goes off, all, one; Spotify is asked what follows all", () => {
  let x = m({ repeat: "off", app: "Music" }); const seen = [];
  for (let i = 0; i < 3; i++) { x = after(x, "repeat"); seen.push(x.repeat); }
  expect(seen).toEqual(["all", "one", "off"]);
  expect(after(m({ repeat: "all", app: "Spotify" }), "repeat").repeat).toBe("all");
  expect(after(m({ repeat: null }), "repeat").repeat).toBeNull();
});
test("only web pages count as a link", () => {
  expect(pageOf(m({ url: "https://open.spotify.com/track/1" }))).toBe("https://open.spotify.com/track/1");
  expect(pageOf(m({ url: "file:///etc/hosts" }))).toBe(""); expect(pageOf(m({ url: null }))).toBe(""); expect(pageOf(null)).toBe("");
  expect(songKey(null)).toBe("");
});
test("the song at the start and the same song again are not shown", () => {
  const p = new Peek("A");
  expect(p.look(0, "A", true, true)).toBeNull();
  expect(p.look(10, "A", false, true)).toBeNull();
  expect(p.look(5000, "", false, false)).toBeNull();
  expect(p.look(9000, "A", true, true)).toBeNull();
});
test("many skips show only the last", () => {
  const p = new Peek("A");
  expect(p.look(0, "B", true, true)).toBe(350);
  expect(p.look(300, "C", true, true)).toBe(350);
  expect(p.look(350, "C", true, true)).toBe(300);
  expect(p.look(650, "C", true, true)).toBe("show");
  expect(p.look(700, "C", true, true)).toBeNull();
});
test("it waits for the new cover, but not for ever", () => {
  const p = new Peek("");
  expect(p.look(0, "B", true, false)).toBe(1200);
  expect(p.look(500, "B", true, true)).toBe("show");
  p.look(1000, "C", true, false);
  expect(p.look(2200, "C", true, false)).toBe("show");
});
test("skipping back, or pausing, calls it off", () => {
  const p = new Peek("A");
  p.look(0, "B", true, true); expect(p.look(100, "A", true, true)).toBeNull();
  p.look(200, "B", true, true); expect(p.look(300, "B", false, true)).toBeNull();
  expect(p.look(900, "B", true, true)).toBe(350);
});
