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
- Type: Geist Pixel (`public/assets/fonts`, SIL Open Font License) for headings, buttons and short lines, Geist for longer text.
- `Day.tsx` is a long section whose picture stands still while scrolling turns the clock; it dresses the page (`dress()` in `sky.ts`) and the embedded island in the colours of that hour. `Play.tsx` runs the app's own 2048 player (`src/lib/play.ts`, from `apps/isle/src/voice/slide.ts`). `Tools.tsx` shows the app's pixel drawings (`src/lib/harbour/art.ts`).
- The hero embeds the real app. `Voice.tsx` is a drawn sample, because voice is off in the embedded app; its wording follows `apps/isle/src/voice/tools.ts`.
- The live demos embed the Isle build from `public/app`. Refresh it with `bun run build` in `apps/isle`, then copy `apps/isle/dist` over `public/app`.
- `public/downloads/Isle-mac.zip` is not committed; add it to make the Download button work.
- Set `COFFEE_URL` in `src/lib/config.ts` to your own Buy Me a Coffee page.

## Feedback from the app
`api/feedback.ts` is a small Vercel function beside the static site. It passes what people write in Isle on to a Discord channel. Set `DISCORD_FEEDBACK_WEBHOOK` in the Vercel project (Settings, Environment Variables, mark it Sensitive) and redeploy. To be tagged on each one, also set `DISCORD_FEEDBACK_USER_ID` to your Discord user id. Never put the address in the code: this repository is public, and whoever has it can post to the channel or delete the webhook. Without it the function answers 503 and the app says the feedback could not be delivered.

Against spam: one person can send 3 messages in ten minutes and 10 a day, the same words arrive 3 times a day at most, and everybody together can send 30 an hour and 100 a day (`LIMITS` in `api/feedback.ts`). The counts are kept by the stats app (`apps/stats/src/lib/brake.ts`) as scrambled codes.
