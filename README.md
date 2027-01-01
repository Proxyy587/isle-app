<p align="center"><a href="https://www.isleapp.site"><img src="apps/web/public/assets/share/home.png" alt="hello, isle. A small island in your notch: music, meetings, timers, files and AI agents" width="820"></a></p>

<h1 align="center">isle</h1>
<p align="center"><b>A small island in your notch.</b><br>Your music, meetings, timers, files and AI agents, one glance away. For the rest, just say it.</p>

<p align="center">
  <a href="https://github.com/wannabeOSS/isle/releases/latest"><img src="https://img.shields.io/github/v/release/wannabeOSS/isle?label=newest&color=1f8fff&style=flat-square" alt="The newest version"></a>
  <img src="https://img.shields.io/badge/mac_%C2%B7_windows_%C2%B7_linux-0f1117?style=flat-square" alt="For Mac, Windows and Linux">
  <img src="https://img.shields.io/badge/free-no_account-2aa35a?style=flat-square" alt="Free, with no account">
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/source--available-do_not_copy-f08a3c?style=flat-square" alt="Source-available: read it, do not copy it"></a>
</p>

<p align="center">
  <a href="https://www.isleapp.site"><b>Website</b></a> &nbsp;·&nbsp;
  <a href="https://www.isleapp.site/download/"><b>Download</b></a> &nbsp;·&nbsp;
  <a href="https://www.isleapp.site/setup/"><b>Set it up</b></a> &nbsp;·&nbsp;
  <a href="https://www.isleapp.site/changelog/"><b>What is new</b></a> &nbsp;·&nbsp;
  <a href="https://www.producthunt.com/products/isle-2"><b>Product Hunt</b></a> &nbsp;·&nbsp;
  <a href="https://buymeacoffee.com/proxyy"><b>Buy me a coffee</b></a>
</p>

## Say it, and it does it

Hold Control+Option+V on a Mac and speak. Isle sees the app in front, clicks, types and carries on until the job is done.

- "Play chess until you win"
- "Email Priya that I am ten minutes late"
- "Ask Claude to fix the login page in my shop project"
- "Add lyrics to my home screen and make the glow purple"

It uses the model you already have (Claude Code, Codex, OpenRouter, Ollama and more). It asks before it sends, pays or deletes anything, waits while you use the mouse, and stops when you say stop or press Esc.

## The rest of the time

| | |
|---|---|
| **Music** | what is playing, with lyrics if you want them |
| **Clipboard and shelf** | what you copied, and a place for loose files |
| **Time** | timers, meetings, tasks and the weather |
| **Agents** | your coding agents at a glance, with Allow and Deny for Claude Code |
| **Your own screens** | widgets, tools and themes, arranged the way you like |

No account. Nothing leaves your computer until you pick a model.

## Get it

The easy way is the [download page](https://www.isleapp.site/download/). Or with one line, on Mac and Linux:

```bash
curl -fsSL https://www.isleapp.site/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://www.isleapp.site/install.ps1 | iex
```

Every version is also in [wannabeOSS/isle](https://github.com/wannabeOSS/isle/releases). Isle then updates itself. It is used daily on macOS; Windows and Linux are newer and less tried.

## The code

| Folder | What it is |
|---|---|
| [`apps/isle`](apps/isle) | the app: Tauri 2, TypeScript without a framework, and Rust |
| [`apps/web`](apps/web) | the website: Next.js |
| [`apps/stats`](apps/stats) | the download counter |

To run the app from the code you need [Bun](https://bun.sh) and [Rust](https://rustup.rs):

```bash
cd apps/isle && bun install && bun run tauri dev
```

## License: look, but do not copy

Isle is **source-available, not open source**. You may use it for free, read the code, and change it for yourself on your own computer. You may **not** share, publish or sell it, or put its code, design, artwork or texts in something that other people get, for money or for free. [The full license](LICENSE.md) has the details, and [these parts](THIRD_PARTY.md) were made by others.

Want to do something it does not allow, or seen a copy? [Tell us](https://github.com/wannabeOSS/isle/issues).

<sub><a href="https://www.isleapp.site/privacy/">Privacy</a> · <a href="https://www.isleapp.site/terms/">Terms</a> · <a href="CODE_SIGNING.md">Code signing</a> · <a href="CHANGELOG.md">Changelog</a></sub>
