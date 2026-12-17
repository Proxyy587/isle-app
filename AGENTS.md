# Isle: agent context
Cross-platform notch / dynamic island (Tauri 2 + no-framework TypeScript + small Rust layer). App in `apps/isle`, marketing site in `apps/web`.

## Read in this order
1. `docs/isle/STATE.md`: what is true now, repo map, checks, verified vs not, gotchas. **Trust it over your memory.**
2. `docs/isle/goals.md`: goals, the owner's decided preferences, roadmap, release blockers.
3. `docs/isle/changelog.md` for what changed when; `docs/isle/approvals.md` for Allow/Deny; `docs/isle/architecture.md` and `design-v2.md` for structure and look.
   `docs/isle/history.md` is an archive and partly stale. `docs/isle/features.md`, `customization.md`, `phases.md`, `perf.md` describe the pre-v2 design.

## Do not hallucinate
- Only `apps/isle`, `apps/web`, `docs/isle`, this file, `CLAUDE.md`, `README.md`, `LICENSE` and `.github/workflows/isle.yml` are Isle. Everything else in this folder (`core/`, `apps/mac`, `apps/desktop`, top-level `docs/*.md`, `.claude/`, `brand/`, root `package.json` "belay") is the owner's separate Belay project and is untracked. Do not edit, commit or cite it as Isle, and ignore the Belay skills.
- Open a file before claiming what it does. Say "not verified" for anything you did not run. If you change behaviour, update `STATE.md` and add a line to `changelog.md` in the same commit.
- Pages are six (Home, Clipboard, Shelf, Timer, Agents, Tools). There is no Widgets page, no Drop/pairing page in v1, no lyrics unless the owner opted in, no Windows layout yet.

## Rules
- Clean room (`docs/isle/originality.md`): no code or assets from reference apps; WinFloat is inspiration only.
- OS-specific code only in `apps/isle/src-tauri/src/platform/`. The UI talks to the OS only through `src/platform/bridge.ts`.
- No new dependency without asking the owner. No GPL or source-available code.
- Never read agent credential or session files (`~/.claude`, `~/.codex`). Isle never writes them either; hook setup is a snippet the user pastes.
- Conventional Commits, one task per commit, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push, and never force-push, without the owner's OK. Do not commit the untracked Belay files.
- Before saying done run: `cd apps/isle && bunx tsc --noEmit && bun test src`, `cargo check` (and `cargo test`) in `src-tauri`, `bunx tsc --noEmit` in `apps/web` when it changed. Then verify in the real app (build, install to `/Applications/Isle.app`, drive it), not just tests.
- Stop only processes you started.

## Working with the owner
Rough prompts: plan, build and test yourself; do not quiz them. Keep reports short and outcome-first. Ask a question only when the next move is theirs (push, a design choice, signing in, an account), and only once.
