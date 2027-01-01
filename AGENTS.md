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
- Agent files (`~/.claude`, `~/.codex`, `~/.gemini`): never open a file with a sign-in, and never write any of them; hook setup is a snippet the user pastes. One exception, decided by the owner on 2027-01-01: once the person has switched on "Count tokens", `src-tauri/src/tokens.rs` may read the session logs for four things only: the time, the model, the token numbers and the id of an answer (kept as a hash, so nothing is counted twice). Never keep, show, log or send a word of a conversation, a path or a project name. The privacy page promises exactly this: change both together.
- Conventional Commits, one task per commit, trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push, and never force-push, without the owner's OK. Never `git add` a whole folder blindly: stage named files so untracked private files are never committed.
- Before saying done run: `cd apps/isle && bunx tsc --noEmit && bun test src`, `cargo check` (and `cargo test`) in `src-tauri`, `bunx tsc --noEmit` in `apps/web` when it changed. Then verify in the real app (build, install to `/Applications/Isle.app`, drive it), not just tests.
- Stop only processes you started.

## Making a release
When the owner asks for a release, do all of it yourself, in one go: **the code repository and the downloads repository get the same version at the same time**. Asking for a release is the OK to push. No key, no token and no step for the owner.
1. Work on `main`: no new branches and no pull requests. Review the whole diff and run the checks above.
2. Move the lines under **Unreleased** in `CHANGELOG.md` to `## 2.0.<n> - <date>`. `<n>` is the number of the next run of `release.yml` minus 24: `gh run list -w release.yml -L 1 --json number`, plus 1, minus 24. Commit with the named files and push to `main`.
3. The push starts `release.yml` in `Proxyy587/isle-app` (about 20 minutes, four builds). If nothing under `apps/isle` was in that push, start it: `gh workflow run release.yml -R Proxyy587/isle-app`. Wait for it in the background: `gh run watch <id> --exit-status`. If a build fails, fix it; the release stays a draft and nobody gets it. A failed run uses up its number, so correct the heading in the changelog.
4. The moment it is published, copy it: `gh workflow run releases.yml -R wannabeOSS/isle`. That takes about a minute and then starts `downloads.yml` there, which installs and updates Isle on real machines.
5. Check before reporting: both repositories show the same version as Latest, `https://github.com/<repo>/releases/latest/download/latest.json` answers for both without signing in, and `downloads.yml` passed.
6. Refresh the demo on the website from the released code (`bun run build` in `apps/isle`, then copy `dist` over `apps/web/public/app`) and push that.
7. Report the version, both links and anything not verified.

Every push to `main` that touches `apps/isle/**` or `release.yml` is a release to all users. Without a request for one, put `[skip ci]` in the message of the last commit. A push that only touches `apps/web` or `apps/stats` publishes just that site.

## Working with the owner
Rough prompts: plan, build and test yourself; do not quiz them. Keep reports short and outcome-first. Ask a question only when the next move is theirs (push, a design choice, signing in, an account), and only once.
