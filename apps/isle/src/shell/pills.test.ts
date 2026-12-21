import { expect, test } from "bun:test";
import { planPills } from "./pills";

test("nothing going on", () => { expect(planPills([], true)).toEqual({ center: null, left: null, right: null, any: false }); });
test("one thing: the old single pill", () => {
  expect(planPills(["agents"], true)).toMatchObject({ center: "agents", left: null, right: null });
  expect(planPills(["music"], true)).toMatchObject({ center: "music" });
});
test("side pills off: one pill by priority", () => {
  expect(planPills(["agents", "timer", "music"], false)).toMatchObject({ center: "music", left: null, right: null });
  expect(planPills(["agents", "timer"], false)).toMatchObject({ center: "timer" });
  expect(planPills(["timer", "voice"], false)).toMatchObject({ center: "voice" });
});
test("timer in the notch, music and agents beside it", () => {
  expect(planPills(["music", "timer", "agents"], true)).toEqual({ center: "timer", left: "music", right: "agents", any: true });
});
test("music and agents only: the notch stays plain", () => {
  expect(planPills(["music", "agents"], true)).toEqual({ center: null, left: "music", right: "agents", any: true });
});
test("voice takes the notch and the timer moves aside", () => {
  expect(planPills(["voice", "timer", "music"], true)).toEqual({ center: "voice", left: "music", right: "timer", any: true });
  expect(planPills(["voice", "timer", "agents"], true)).toEqual({ center: "voice", left: null, right: "agents", any: true });
});
test("sides never swap", () => {
  expect(planPills(["music", "timer"], true).left).toBe("music");
  expect(planPills(["agents", "timer"], true).right).toBe("agents");
});
