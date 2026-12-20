import { expect, test } from "bun:test";
import { TAP_MS, releaseOutcome } from "./hold";

test("a quick tap locks listening on, a hold commits", () => {
  expect(releaseOutcome(80)).toBe("handsfree");
  expect(releaseOutcome(TAP_MS - 1)).toBe("handsfree");
  expect(releaseOutcome(TAP_MS)).toBe("commit");
  expect(releaseOutcome(2000)).toBe("commit");
});
