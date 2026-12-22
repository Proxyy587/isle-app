# Isle

A smooth, customizable notch / dynamic island for macOS, with Windows and Linux builds in progress. Music, clipboard, file shelf, timer,
tasks, widgets and tools in one surface at the top of your screen, plus a view of your coding agents with one-press Allow / Deny for Claude Code.
Local-only, no account.

## Install

macOS and Linux:

```bash
curl -fsSL https://www.isleapp.site/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://www.isleapp.site/install.ps1 | iex
```

Or download an installer from [isleapp.site/download](https://isleapp.site/download/).

Releases are built by GitHub Actions; see the [code signing policy](CODE_SIGNING.md).

## Code

- `apps/isle`: the app (Tauri 2, TypeScript UI, small Rust layer).
- `apps/web`: the marketing site (Next.js static export).

Status: the macOS app is in daily testing; Windows and Linux compile in CI but have not been run by hand. Design notes and project docs are kept privately and are not part of this repository.
