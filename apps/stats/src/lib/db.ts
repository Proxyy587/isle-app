import { createClient, type Client } from "@libsql/client";

let client: Client | null = null;
let ready: Promise<void> | null = null;

/** One shared connection. Without TURSO_DATABASE_URL it uses a local file, so `bun run dev` works with nothing set up. */
export function db(): Client {
  client ??= createClient({ url: process.env.TURSO_DATABASE_URL || "file:local.db", authToken: process.env.TURSO_AUTH_TOKEN || undefined });
  return client;
}

/** Creates the table the first time it is needed. */
export function ensure(): Promise<void> {
  ready ??= (async () => {
    const c = db();
    await c.execute(`CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      type TEXT NOT NULL,
      path TEXT,
      referrer TEXT,
      country TEXT,
      browser TEXT,
      os TEXT,
      device TEXT,
      visitor TEXT,
      platform TEXT,
      version TEXT
    )`);
    await c.execute("CREATE INDEX IF NOT EXISTS events_ts ON events (type, ts)");
    // Installs that opted in to "Share anonymous usage" in the app: a random id, never tied to a person.
    await c.execute(`CREATE TABLE IF NOT EXISTS installs (
      id TEXT PRIMARY KEY,
      first_seen INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      pings INTEGER NOT NULL DEFAULT 1,
      version TEXT,
      os TEXT,
      arch TEXT,
      country TEXT
    )`);
  })();
  return ready;
}

export interface EventRow { type: "view" | "download"; path?: string; referrer?: string; country?: string; browser?: string; os?: string; device?: string; visitor?: string; platform?: string; version?: string }

export async function record(e: EventRow): Promise<void> {
  await ensure();
  await db().execute({
    sql: "INSERT INTO events (ts, type, path, referrer, country, browser, os, device, visitor, platform, version) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    args: [Date.now(), e.type, e.path ?? null, e.referrer ?? null, e.country ?? null, e.browser ?? null, e.os ?? null, e.device ?? null, e.visitor ?? null, e.platform ?? null, e.version ?? null],
  });
}

export async function recordInstall(i: { id: string; version: string; os: string; arch: string; country: string }): Promise<void> {
  await ensure();
  const now = Date.now();
  await db().execute({
    sql: `INSERT INTO installs (id, first_seen, last_seen, pings, version, os, arch, country) VALUES (?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen, pings=pings+1, version=excluded.version, os=excluded.os, arch=excluded.arch, country=excluded.country`,
    args: [i.id, now, now, 1, i.version, i.os, i.arch, i.country],
  });
}
