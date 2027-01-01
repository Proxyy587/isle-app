import { db } from "./db";

/** A scrambled key, how long its window lasts, and how many fit in it. */
export type Hit = [key: string, ms: number, max: number];
let ready: Promise<unknown> | null = null;

/**
 * Counts one message against each limit, in order, and stops at the first that is used up: its place in the list, or -1.
 * A limit after that one is not touched, so one person who keeps trying does not use up what everybody shares.
 */
export async function brake(hits: Hit[], now = Date.now()): Promise<number> {
  ready ??= db().execute("CREATE TABLE IF NOT EXISTS brakes (key TEXT PRIMARY KEY, n INTEGER NOT NULL, ends INTEGER NOT NULL)").catch((e) => { ready = null; throw e; });
  await ready;
  await db().execute({ sql: "DELETE FROM brakes WHERE ends <= ?", args: [now] });
  for (const [i, [key, ms, max]] of hits.entries()) {
    const r = await db().execute({ sql: "INSERT INTO brakes (key, n, ends) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = n + 1 RETURNING n", args: [key, now + ms] });
    if (Number(r.rows[0]!.n) > max) return i;
  }
  return -1;
}
