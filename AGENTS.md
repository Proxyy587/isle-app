# Isle: agent context
Cross-platform notch / dynamic island (Tauri 2 + no-framework TypeScript + small Rust layer). App in `apps/isle`, marketing site in `apps/web`.

## Docs
Project docs (state, goals, changelog, design) are **private and kept outside git** (`/docs/` is git-ignored). If the owner's local `docs/isle/STATE.md` exists, read it first and trust it over memory; if it does not, ask the owner for it. Never commit anything under `docs/`.

## Do not hallucinate
- Only `apps/isle`, `apps/web`, this file, `CLAUDE.md`, `README.md`, `LICENSE.md`, `THIRD_PARTY.md` and `.github/workflows/isle.yml` are in this repository. Anything else on the owner's disk (`core/`, `apps/mac`, `apps/desktop`, `brand/`, `.claude/`) is a separate project: do not edit, commit or cite it as Isle.
- Open a file before claiming what it does. Say "not verified" for anything you did not run.
- Isle ships with six screens (Home, Clipboard, Shelf, Timer, Agents, Tools), but a screen is only a list of widgets the user can change: the model is `src/shell/screens.ts`, every widget is listed in `src/widgets/catalog.ts`. The default layout and the packs use the same pieces. Voice is on: the instant commands are `src/voice/instant.ts`, everything it can do is one table in `src/voice/tools.ts`, models are `src-tauri/src/brain/`. There is no Drop/pairing page in v1, no lyrics unless the user opted in, no Windows notch-gap layout yet.

## Rules
- Clean room: no code or assets from reference apps; WinFloat is inspiration only.
- OS-specific code only in `apps/isle/src-tauri/src/platform/`. The UI talks to the OS only through `src/platform/bridge.ts`.
- No new dependency without asking the owner. No GPL or source-available code.
- Never read agent credential or session files (`~/.claude`, `~/.codex`). Isle never writes them either; hook setup is a snippet the user pastes.
- Conventional Commits, one task per commit, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push, and never force-push, without the owner's OK. Never `git add` a whole folder blindly: stage named files so untracked private files are never committed.
- Before saying done run: `cd apps/isle && bunx tsc --noEmit && bun test src`, `cargo check` (and `cargo test`) in `src-tauri`, `bunx tsc --noEmit` in `apps/web` when it changed. Then verify in the real app (build, install to `/Applications/Isle.app`, drive it), not just tests.
- Stop only processes you started.

## Working with the owner
Rough prompts: plan, build and test yourself; do not quiz them. Keep reports short and outcome-first. Ask a question only when the next move is theirs (push, a design choice, signing in, an account), and only once.
