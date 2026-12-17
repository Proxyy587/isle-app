# Isle website

Next.js (static export) + Tailwind CSS v4 + shadcn/ui components (Button, Dialog, Accordion).

```bash
bun install
bun run dev       # http://localhost:5173
bun run build     # static site in ./out
bun run start     # serves ./out on :5173
```

- Pages: `src/app/` (`/`, `/setup`, `/download`, `/pricing`). Shared pieces: `src/components/`.
- The styling is the original hand-written stylesheet, kept in `src/app/globals.css` and loaded through Tailwind's theme and utilities layers (Tailwind's preflight reset is left out on purpose, so the page renders exactly as before). New work can use Tailwind utilities alongside it.
- The live-app tiles embed the Isle build from `public/app`. Refresh it with `bun run build` in `apps/isle`, then copy `apps/isle/dist` over `public/app`.
- `public/downloads/Isle-mac.zip` is not committed; add it to make the Download button work.
- Set `COFFEE_URL` in `src/lib/config.ts` to your own Buy Me a Coffee page.
