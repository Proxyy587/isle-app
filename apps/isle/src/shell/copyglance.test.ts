import { expect, test } from "bun:test";
import { copyLabel } from "./copyglance";

test("short text is just Copied", () => { expect(copyLabel("hello")).toBe("Copied"); expect(copyLabel("")).toBe("Copied"); expect(copyLabel("   ")).toBe("Copied"); });
test("a long line reports its length", () => { expect(copyLabel("a".repeat(120))).toBe("Copied · 120 chars"); expect(copyLabel("a".repeat(4812))).toBe("Copied · 4,812 chars"); });
test("a huge paste is abbreviated", () => { expect(copyLabel("a".repeat(20_000))).toBe("Copied · 20k chars"); });
test("several lines report lines, not characters", () => { expect(copyLabel("a\nb\nc\nd")).toBe("Copied · 4 lines"); expect(copyLabel("a\n\n\nb\r\nc\nd\ne")).toBe("Copied · 5 lines"); });
test("two or three lines of short text stay Copied", () => { expect(copyLabel("a\nb\nc")).toBe("Copied"); });
