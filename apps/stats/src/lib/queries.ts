import { db, ensure } from "./db";

const DAY = 864e5;
export const RANGES = { "1": "24 hours", "7": "7 days", "30": "30 days", "90": "90 days" } as const;
export type Range = keyof typeof RANGES;

export interface Totals { views: number; visitors: number; downloads: number; downloaders: number }
export interface Day { day: string; views: number; visitors: number; downloads: number }
export interface Row { label: string; n: number }

const num = (v: unknown) => Number(v ?? 0);

/** Visitors are unique per day (the id changes daily), so a range adds up each day's uniques. */
async function totals(from: number, to: number): Promise<Totals> {
  const c = db();
  const v = await c.execute({ sql: "SELECT COUNT(*) n FROM events WHERE type='view' AND ts>=? AND ts<?", args: [from, to] });
  const u = await c.execute({ sql: "SELECT COUNT(*) n FROM (SELECT DISTINCT date(ts/1000,'unixepoch') d, visitor FROM events WHERE type='view' AND ts>=? AND ts<?)", args: [from, to] });
  const d = await c.execute({ sql: "SELECT COUNT(*) n FROM events WHERE type='download' AND ts>=? AND ts<?", args: [from, to] });
  const g = await c.execute({ sql: "SELECT COUNT(*) n FROM (SELECT DISTINCT date(ts/1000,'unixepoch') d, visitor FROM events WHERE type='download' AND ts>=? AND ts<?)", args: [from, to] });
  return { views: num(v.rows[0].n), visitors: num(u.rows[0].n), downloads: num(d.rows[0].n), downloaders: num(g.rows[0].n) };
}

async function top(col: string, type: "view" | "download", from: number, limit = 8): Promise<Row[]> {
  const r = await db().execute({ sql: `SELECT COALESCE(NULLIF(${col},''),'(none)') label, COUNT(*) n FROM events WHERE type=? AND ts>=? GROUP BY 1 ORDER BY n DESC LIMIT ${limit}`, args: [type, from] });
  return r.rows.map((x) => ({ label: String(x.label), n: num(x.n) }));
}

async function series(from: number, now: number): Promise<Day[]> {
  const r = await db().execute({
    sql: `SELECT date(ts/1000,'unixepoch') day,
            SUM(type='view') views, COUNT(DISTINCT CASE WHEN type='view' THEN visitor END) visitors, SUM(type='download') downloads
          FROM events WHERE ts>=? GROUP BY 1`, args: [from],
  });
  const by = new Map(r.rows.map((x) => [String(x.day), x]));
  const out: Day[] = [];
  for (let t = Math.floor(from / DAY) * DAY; t <= now; t += DAY) {
    const day = new Date(t).toISOString().slice(0, 10), x = by.get(day);
    out.push({ day, views: num(x?.views), visitors: num(x?.visitors), downloads: num(x?.downloads) });
  }
  return out;
}

async function hourly(from: number, now: number): Promise<Day[]> {
  const r = await db().execute({ sql: "SELECT ts/3600000 h, SUM(type='view') views, SUM(type='download') downloads FROM events WHERE ts>=? GROUP BY 1", args: [from] });
  const by = new Map(r.rows.map((x) => [num(x.h), x]));
  const out: Day[] = [];
  for (let h = Math.floor(from / 3600000); h <= Math.floor(now / 3600000); h++) {
    const x = by.get(h);
    out.push({ day: new Date(h * 3600000).toISOString().slice(5, 13).replace("T", " ") + ":00", views: num(x?.views), visitors: 0, downloads: num(x?.downloads) });
  }
  return out;
}

/** The opt-in app users. "Active" means pinged within that many days. */
async function installs(from: number, now: number) {
  const c = db();
  const one = async (sql: string, args: number[] = []) => num((await c.execute({ sql, args })).rows[0].n);
  const [total, d1, d7, d30, fresh, versions, systems, countries] = await Promise.all([
    one("SELECT COUNT(*) n FROM installs"),
    one("SELECT COUNT(*) n FROM installs WHERE last_seen>=?", [now - DAY]),
    one("SELECT COUNT(*) n FROM installs WHERE last_seen>=?", [now - 7 * DAY]),
    one("SELECT COUNT(*) n FROM installs WHERE last_seen>=?", [now - 30 * DAY]),
    one("SELECT COUNT(*) n FROM installs WHERE first_seen>=?", [from]),
    topInstalls("version", 6), topInstalls("os || ' ' || arch", 6), topInstalls("country", 8),
  ]);
  return { total, d1, d7, d30, fresh, versions, systems, countries };
}
async function topInstalls(col: string, limit: number): Promise<Row[]> {
  const r = await db().execute(`SELECT COALESCE(NULLIF(${col},''),'(none)') label, COUNT(*) n FROM installs GROUP BY 1 ORDER BY n DESC LIMIT ${limit}`);
  return r.rows.map((x) => ({ label: String(x.label), n: num(x.n) }));
}
/** Unique downloaders ever. The id changes daily, so this counts each person once per day they downloaded. */
async function downloadersEver(): Promise<number> {
  return num((await db().execute("SELECT COUNT(*) n FROM (SELECT DISTINCT date(ts/1000,'unixepoch') d, visitor FROM events WHERE type='download')")).rows[0].n);
}

export async function dashboard(range: Range) {
  await ensure();
  const now = Date.now(), days = Number(range), from = now - days * DAY, prevFrom = from - days * DAY;
  const [app, everDl, cur, prev, chart, pages, refs, countries, browsers, systems, devices, dlPlat, dlPages, recent] = await Promise.all([
    installs(from, now), downloadersEver(), totals(from, now + 1), totals(prevFrom, from),
    days === 1 ? hourly(from, now) : series(from, now),
    top("path", "view", from, 10), top("referrer", "view", from), top("country", "view", from, 10), top("browser", "view", from, 6), top("os", "view", from, 6), top("device", "view", from, 3),
    top("platform", "download", from, 6), top("path", "download", from, 6),
    db().execute({ sql: "SELECT ts, type, path, platform, country, os, browser FROM events WHERE ts>=? ORDER BY ts DESC LIMIT 12", args: [from] }),
  ]);
  return { app, everDl, cur, prev, chart, pages, refs, countries, browsers, systems, devices, dlPlat, dlPages, recent: recent.rows.map((x) => ({ ts: num(x.ts), type: String(x.type), path: String(x.path ?? ""), platform: String(x.platform ?? ""), country: String(x.country ?? ""), os: String(x.os ?? ""), browser: String(x.browser ?? "") })), days };
}
