import { expect, test } from "bun:test";
import { entry, longDate, parseChangelog, spans } from "./changelog";

const MD = `# Changelog

intro text

## Unreleased

### Added
- **Packs:** pick one.
- Plain line
  that wraps.

### Not yet released
- Voice is off.

## [1.2.0] - 2026-12-17

### Fixed
- **Timer:** it rings.

## 1.1.0 (2026-11-02)
- **Home:** old
`;

test("unreleased first, then versions with dates", () => {
  const r = parseChangelog(MD);
  expect(r.map((x) => [x.id, x.name, x.date, x.unreleased])).toEqual([["unreleased", "Unreleased", null, true], ["v1.2.0", "1.2.0", "2026-12-17", false], ["v1.1.0", "1.1.0", "2026-11-02", false]]);
});
test("groups and entries", () => {
  const u = parseChangelog(MD)[0];
  expect(u.groups.map((g) => g.title)).toEqual(["Added", "Not yet released"]);
  expect(u.groups[0].entries).toEqual([{ area: "Packs", text: "pick one." }, { area: null, text: "Plain line that wraps." }]);
});
test("a list with no heading gets a default group", () => { expect(parseChangelog(MD)[2].groups[0].title).toBe("Changes"); });
test("empty releases are dropped", () => { expect(parseChangelog("## Unreleased\n\n## 1.0.0 - 2026-01-01\n- a")).toHaveLength(1); });
test("entry splits the bold area", () => { expect(entry("**Area:** x")).toEqual({ area: "Area", text: "x" }); expect(entry("**Area**: x").area).toBe("Area"); });
test("spans", () => { expect(spans("a **b** `c` d").map((s) => s.t)).toEqual(["text", "b", "text", "code", "text"]); });
test("longDate", () => { expect(longDate("2026-12-17")).toBe("17 December 2026"); expect(longDate("nope")).toBe("nope"); });
