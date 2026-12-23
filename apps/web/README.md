# Isle website

Next.js (static export) + Tailwind CSS v4 + shadcn/ui components (Button, Dialog, Accordion).

```bash
bun install
bun run dev       # http://localhost:5173
bun run build     # static site in ./out
bun run start     # serves ./out on :5173
```

- Pages: `src/app/` (`/`, `/setup`, `/download`, `/pricing`). Shared pieces: `src/components/`.
- The look: centred pages with the island hanging from the top edge. `src/app/globals.css` holds the tokens, header, footer and inner pages, which follow the visitor's light or dark setting. `src/app/landing.css` holds the front page, which is always one sky. Tailwind is loaded for its theme and utilities only.
- The front page is one day. `Day.tsx` turns the scroll into a time, `src/lib/day.ts` says where the sun is and which colours show at that time, `Sky.tsx` draws it, and `src/lib/island.ts` drives the one embedded app through what each hour is about. The voice samples are worded as in `apps/isle/src/voice/tools.ts`; nothing is sent from the page. `Scene.tsx` is the still wallpaper on the setup page.
- The live demos embed the Isle build from `public/app`. Refresh it with `bun run build` in `apps/isle`, then copy `apps/isle/dist` over `public/app`.
- `public/downloads/Isle-mac.zip` is not committed; add it to make the Download button work.
- Set `COFFEE_URL` in `src/lib/config.ts` to your own Buy Me a Coffee page.
