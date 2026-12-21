# Isle stats

A small, private-by-design dashboard for the Isle website: page views, visitors, referrers, countries, devices, download clicks, and GitHub's own per-file download counts. Next.js + libSQL (Turso). No cookies, no IP addresses stored, no third parties.

## How it works
- **The site** sends one request per page (`POST /api/collect`) when `NEXT_PUBLIC_STATS_URL` is set at build time. Browsers that send Do Not Track are not counted.
- **Downloads** go through `GET /dl/<mac|mac-intel|win|linux>`, which records the click and redirects to the newest release file on GitHub.
- **Visitors** are an anonymous hash of the day, address and browser with a secret salt. It changes daily and the address is never stored, so visitors are unique per day.
- **The dashboard** is `/`, behind one password.

## Run it locally
```bash
cd apps/stats && bun install && bun run dev   # http://localhost:5180, password "dev" (dev only), data in local.db
```

## Deploy (Vercel)
1. Create a database at turso.tech (free). Copy its URL and an auth token.
2. New Vercel project from this repo, **Root Directory `apps/stats`**. Environment variables (see `.env.example`): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `STATS_SECRET` (long random), `STATS_PASSWORD`, `ALLOWED_ORIGINS`.
3. Give it an address (for example `stats.isleapp.site`).
4. In the **site** project add `NEXT_PUBLIC_STATS_URL=https://stats.isleapp.site` and redeploy. Tracking starts then.

The table is created automatically on the first event.
