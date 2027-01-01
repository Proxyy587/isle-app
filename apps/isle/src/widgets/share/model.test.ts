import { expect, test } from "bun:test";
import type { ShareView, Transfer } from "../../platform/bridge";
import { SAMPLE, bytes, isLink, left, moving, nearest, news, qrPath, reachable, says, status } from "./model";

const t = (o: Partial<Transfer> = {}): Transfer => ({ id: "a", peer: "p", from: "iPhone", phone: true, incoming: true, title: "clip.mov", files: 1, done: 0, total: 1000, bps: 0, state: "active", why: "", paths: [], at: 0, text: null, paused: false, ...o });
const v = (...transfers: Transfer[]): ShareView => ({ name: "", folder: "", ask: false, peers: [], transfers, invite: 0 });

test("the sample is a real code: square, with its three corner marks", () => {
  expect(SAMPLE.length).toBe(25); for (const r of SAMPLE) expect(r.length).toBe(25);
  for (const [x, y] of [[0, 0], [18, 0], [0, 18]] as const) { expect(SAMPLE[y]!.slice(x, x + 7)).toBe("1111111"); expect(SAMPLE[y + 3]!.slice(x, x + 7)).toBe("1011101"); }
});
test("plain squares cover exactly the dark cells", () => {
  const d = qrPath(SAMPLE, false).split("M").slice(4 * 3 - 3 + 1), area = d.map((s) => Number(/h([\d.]+)v1h/.exec(s)?.[1] ?? 0)).reduce((a, b) => a + b, 0);
  const want = SAMPLE.reduce((a, r, y) => a + [...r].filter((c, x) => c === "1" && !((x < 7 && y < 7) || (x > 17 && y < 7) || (x < 7 && y > 17))).length, 0);
  expect(area).toBe(want); expect(qrPath(SAMPLE, true)).not.toContain("NaN");
});
test("sizes and times read like a person would say them", () => {
  expect([0, 999, 1500, 999_600, 4.8e8, 1.25e9, 10e9].map(bytes)).toEqual(["0 B", "999 B", "2 KB", "1 MB", "480 MB", "1.3 GB", "10 GB"]);
  expect([left(1e9, 1e8), left(6e10, 1e8), left(1e12, 1e8), left(5, 0)]).toEqual(["10 s left", "10 min left", "2 h 47 min left", ""]);
});
test("the line under a transfer", () => {
  expect(says(t({ done: 500, total: 1e9, bps: 1e8 }))).toBe("500 B of 1 GB · 100 MB/s · 10 s left"); expect(says(t({ state: "wait", incoming: false }))).toBe("Goes when iPhone is near"); expect(says(t({ state: "wait", incoming: false, done: 500 }))).toBe("500 B of 1 KB, waiting for iPhone"); expect(says(t({ state: "wait", incoming: false, paused: true, done: 500 }))).toBe("Paused on iPhone at 500 B of 1 KB"); expect(says(t({ state: "done", text: "hi" }))).toBe("Message from iPhone");
  expect(says(t({ state: "done", total: 2e6 }))).toBe("2 MB from iPhone"); expect(says(t({ state: "failed", why: "Declined." }))).toBe("Declined.");
});
test("one number for everything that moves, and never 100 before it is over", () => {
  expect(moving(v())).toBeNull(); expect(moving(v(t({ state: "wait" })))).toBeNull();
  expect(moving(v(t({ done: 500 }), t({ id: "b", done: 0 })))).toEqual({ percent: 25, incoming: true }); expect(moving(v(t({ done: 1000 })))!.percent).toBe(99);
});
test("an arrival is told once, and what was there at the start never", () => {
  const done = v(t({ state: "done" })); expect(news(null, done)).toEqual([]); expect(news(v(t()), done).length).toBe(1); expect(news(done, done)).toEqual([]);
});
test("files let go go to the place they are over, else the nearest", () => {
  const p = [{ left: 0, top: 0, right: 100, bottom: 100 }, { left: 110, top: 0, right: 210, bottom: 100 }];
  expect([nearest([50, 50], p), nearest([150, 50], p), nearest([500, 300], p), nearest([5, 5], [])]).toEqual([0, 1, 1, -1]);
});
test("a remembered device can be sent to while it is away, and who is here comes first", () => {
  const p = (id: string, online: boolean, kept: boolean, seen = 0) => ({ id, name: id, phone: true, online, kept, hold: false, wakes: false, seen });
  expect(reachable([p("visitor gone", false, false), p("old", false, true, 1), p("new", false, true, 2), p("here", true, false)]).map((x) => x.id)).toEqual(["here", "new", "old"]);
  expect([status(p("a", true, true), 0), status(p("a", false, true), 0), status(p("a", false, true), 3), status(p("a", false, false), 0), status({ ...p("a", true, true), hold: true }, 2)]).toEqual(["Connected", "Not nearby", "Away · 3 waiting", "Page closed", "Receiving is paused · 2 waiting"]);
  expect([status({ ...p("a", false, true), wakes: true }, 0), status({ ...p("a", false, true), wakes: true }, 1)]).toEqual(["Ready, also while closed", "Away · 1 waiting"]);
  expect([isLink("https://a.b/c "), isLink("see https://a.b"), isLink("file:///etc"), isLink("javascript:1")]).toEqual([true, false, false, false]);
});
test("the website has the very page the app carries, with the mark the app looks for", async () => {
  const at = (p: string) => Bun.file(new URL(p, import.meta.url)).text(), app = await at("../../../src-tauri/src/share/page.html");
  expect(app).toContain('name="isle-share" content="1"'); expect(await at("../../../../web/public/s/index.html")).toBe(app);
});
