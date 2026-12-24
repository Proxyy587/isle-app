# Isle website

Next.js (static export) + Tailwind CSS v4 + shadcn/ui components (Button, Dialog, Accordion).

```bash
bun install
bun run dev       # http://localhost:5173
bun run build     # static site in ./out
bun run start     # serves ./out on :5173
```

- Pages: `src/app/` (`/`, `/setup`, `/download`, `/pricing`). Shared pieces: `src/components/`.
- The look: the app's Harbour theme. The page takes the colours of the hour it is for the visitor (`src/lib/harbour/sky.ts`), its pictures are drawn in square dots (`Harbour.tsx`, `src/lib/harbour/scene.ts`, taken over from the app's weather widget), and the island hangs from the upper edge of the harbour. Always dark. `src/app/globals.css` holds the tokens, header, footer and inner pages; `src/app/landing.css` holds the landing sections. Tailwind is loaded for its theme and utilities only.
- Christmas: snow, a lit tree and a sleigh are there from 1 December to 6 January and go away by themselves (`festive()` in `sky.ts`).
- The hero embeds the real app. `Voice.tsx` is a drawn sample, because voice is off in the embedded app; its wording follows `apps/isle/src/voice/tools.ts`.
- The live demos embed the Isle build from `public/app`. Refresh it with `bun run build` in `apps/isle`, then copy `apps/isle/dist` over `public/app`.
- `public/downloads/Isle-mac.zip` is not committed; add it to make the Download button work.
- Set `COFFEE_URL` in `src/lib/config.ts` to your own Buy Me a Coffee page.
