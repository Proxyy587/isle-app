# Isle

**Tell your notch what to do, and it does it.** Isle is a dynamic island for macOS, with Windows and Linux builds in progress. Hold Control+Option+V
and speak: it sees the app in front, clicks, types and carries on until the job is done.

- "Play chess until you win" or "do today's Wordle"
- "Email Priya that I am ten minutes late"
- "Write a post about today's release"
- "Ask Claude to fix the login page in my shop project"
- "Add lyrics to my home screen and make the glow purple"

It uses the model you already have (Claude Code, Codex, OpenRouter, Ollama and more), asks before it sends, pays or deletes anything, waits while you
use the mouse, and stops when you say stop or press Esc.

The rest of the time it is a smooth, customizable notch: music and lyrics, clipboard, file shelf, timer, tasks, widgets and tools on screens you build
yourself, plus a view of your coding agents with one-press Allow / Deny for Claude Code. No account. Nothing leaves your computer until you pick a model.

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

## Credits

The better hearing is [Parakeet Ultra](https://huggingface.co/FluidInference/parakeet-ultra-coreml): Parakeet TDT 0.6b by NVIDIA, tuned by Moondream, made ready for Apple chips by FluidInference (CC BY 4.0).

The natural voice is [Pocket TTS](https://huggingface.co/kyutai/pocket-tts) by Kyutai (CC BY 4.0). Its voices come from the [VCTK corpus](https://datashare.ed.ac.uk/handle/10283/3443) (CC BY 4.0).

Status: the macOS app is in daily testing; Windows and Linux compile in CI but have not been run by hand. Design notes and project docs are kept privately and are not part of this repository.
