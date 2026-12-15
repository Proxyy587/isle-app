# Isle: agent context
Cross-platform notch / dynamic island (Tauri 2 + TypeScript + small Rust layer), in `apps/isle`.
**Read `docs/isle/STATE.md` first** (done, unverified, gotchas), then `docs/isle/architecture.md` and `design-v2.md`.

Rules: clean room (`docs/isle/originality.md`); OS-specific code only in `src-tauri/src/platform/`; no new dependency without asking;
never read agent credential files; Conventional Commits, one task per commit; run `bunx tsc --noEmit`, `bun test src` and `cargo check` before saying done;
verify in the real app, not just tests; update `docs/isle/STATE.md` when you finish; never push without the owner's OK.
