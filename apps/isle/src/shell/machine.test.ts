import { expect, test } from "bun:test";
import { Machine } from "./machine";

function rig() {
  let t = 0; const q: { at: number; f: () => void }[] = [];
  const m = new Machine({ openOn: "hover", hoverInMs: 0, hoverOutMs: 200 } as never, (f, ms) => { const e = { at: t + ms, f }; q.push(e); return () => { const i = q.indexOf(e); if (i >= 0) q.splice(i, 1); }; }, () => {});
  const tick = (ms: number) => { t += ms; for (const e of q.filter((x) => x.at <= t)) { q.splice(q.indexOf(e), 1); e.f(); } };
  return { m, tick };
}

test("without a tab switch the island closes after the hover-out delay", () => {
  const { m, tick } = rig(); m.openNow(); m.pointer(true); m.pointer(false); tick(250); expect(m.state).not.toBe("open");
});
test("after a tab switch the island waits for the pointer to find it again", () => {
  const { m, tick } = rig(); m.openNow(); m.pointer(true); m.settle(1600); m.pointer(false);
  tick(500); expect(m.state).toBe("open");
  m.pointer(true); tick(5000); expect(m.state).toBe("open");
});
test("if the pointer never comes back it still closes after the grace", () => {
  const { m, tick } = rig(); m.openNow(); m.pointer(true); m.settle(1600); m.pointer(false);
  tick(1700); expect(m.state).not.toBe("open");
});
test("only resting the pointer on it counts as hovering, so only that taps the trackpad", () => {
  const got: boolean[] = []; let run = () => {};
  const m: Machine = new Machine({ openOn: "hover+click", hoverInMs: 100, hoverOutMs: 0 }, (f) => { run = f; return () => { run = () => {}; }; }, (s) => { if (s === "open") got.push(m.hovered); });
  m.pointer(true); run(); m.escape(); m.click(); m.escape(); m.openNow(); m.escape(); m.toggle();
  expect(got).toEqual([true, false, false, false]);
});
test("the pointer, a click and the key count as opening by hand; Isle opening itself does not", () => {
  const got: boolean[] = []; let run = () => {};
  const m: Machine = new Machine({ openOn: "hover+click", hoverInMs: 100, hoverOutMs: 0 }, (f) => { run = f; return () => { run = () => {}; }; }, (s) => { if (s === "open") got.push(m.byHand); });
  m.pointer(true); run(); m.escape(); m.click(); m.escape(); m.toggle(); m.escape(); m.openNow();
  expect(got).toEqual([true, true, true, false]);
});
