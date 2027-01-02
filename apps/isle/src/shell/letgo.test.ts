import { describe, expect, test } from "bun:test";
import { letGo } from "./letgo";

/** Just enough of a container to see what is taken out. */
const box = (...types: number[]) => {
  const kids = types.map((nodeType) => ({ nodeType })), gone: number[] = [];
  return { gone, kids, get firstChild() { return kids[0] ?? null; }, get lastChild() { return kids.at(-1) ?? null; }, removeChild(n: { nodeType: number }) { gone.push(n.nodeType); kids.splice(kids.indexOf(n), 1); } };
};
const run = (b: ReturnType<typeof box>, forText?: boolean) => { letGo(b as unknown as Node, forText); return b.gone.length; };

describe("letting go of what was replaced", () => {
  test("everything is taken out one at a time", () => { const b = box(1, 3, 1); expect(run(b)).toBe(3); expect(b.kids.length).toBe(0); });
  test("an empty container is left alone", () => expect(run(box())).toBe(0));
  test("one piece of text is changed in place by new text, as a clock does every second", () => expect(run(box(3), true)).toBe(0));
  test("but not when elements are there, or when the new content is HTML", () => { expect(run(box(1), true)).toBe(1); expect(run(box(3, 1), true)).toBe(2); expect(run(box(3))).toBe(1); });
});
