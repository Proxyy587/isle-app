import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A database of its own in a temporary folder, never the real one.
const dir = mkdtempSync(join(tmpdir(), "isle-brake-")), was = process.env.TURSO_DATABASE_URL;
let brake: typeof import("./brake").brake, POST: typeof import("../app/api/brake/route").POST, db: typeof import("./db").db;
beforeAll(async () => { process.env.TURSO_DATABASE_URL = `file:${join(dir, "t.db")}`; ({ db } = await import("./db")); ({ brake } = await import("./brake")); ({ POST } = await import("../app/api/brake/route")); });
afterAll(() => { db().close(); if (was === undefined) delete process.env.TURSO_DATABASE_URL; else process.env.TURSO_DATABASE_URL = was; rmSync(dir, { recursive: true, force: true }); });
const k = (c: string) => c.repeat(64), MIN = 60_000, count = async () => Number((await db().execute("SELECT count(*) c FROM brakes")).rows[0]!.c);

test("counts up to the limit, then says which one is used up, until the window ends", async () => {
  for (let i = 0; i < 3; i++) expect(await brake([[k("a"), 10 * MIN, 3], [k("b"), 60 * MIN, 100]], 1000 + i)).toBe(-1);
  expect(await brake([[k("a"), 10 * MIN, 3], [k("b"), 60 * MIN, 100]], 2000)).toBe(0);
  expect(await brake([[k("a"), 10 * MIN, 3]], 1000 + 10 * MIN)).toBe(-1);
});
test("somebody who is stopped does not use up what everybody shares", async () => {
  for (let i = 0; i < 20; i++) await brake([[k("c"), MIN, 1], [k("d"), MIN, 2]], 5000);
  expect(await brake([[k("e"), MIN, 1], [k("d"), MIN, 2]], 5001)).toBe(-1);
  expect(await brake([[k("f"), MIN, 1], [k("d"), MIN, 2]], 5002)).toBe(1);
});
test("twenty at the same moment still get only three through", async () => {
  const r = await Promise.all(Array.from({ length: 20 }, () => brake([[k("9"), MIN, 3]], 6000)));
  expect(r.filter((x) => x === -1)).toHaveLength(3);
});
test("nothing is kept after its window", async () => { expect(await count()).toBeGreaterThan(0); await brake([[k("0"), MIN, 1]], 1e12); expect(await count()).toBe(1); });
test("anything that is not a count is turned away", async () => {
  const ask = async (b: unknown) => (await POST(new Request("http://x/api/brake", { method: "POST", body: typeof b === "string" ? b : JSON.stringify(b) }))).status;
  for (const bad of ["{", {}, { hits: [] }, { hits: "x" }, { hits: [["abc", 1000, 1]] }, { hits: [[k("a"), 1, 1]] }, { hits: [[k("a"), 1e12, 1]] }, { hits: [[k("a"), 1000, 0]] }, { hits: Array(7).fill([k("a"), 1000, 1]) }]) expect(await ask(bad)).toBe(400);
  expect(await ask({ hits: [[k("1"), 1000, 1]] })).toBe(200);
});
