# Changelog

What changed in Isle, newest first, written for people who use it. Every user-visible change adds a line under **Unreleased** in the same pull request; a release moves them under its version and date. The website's changelog page is built from this file.

Format: `- **Area:** what you can do now.` Use Added / Changed / Fixed. No internal jargon, no commit hashes.

## Unreleased

### Changed
- **Website:** a cleaner version of the same look. The wallpaper changes with the theme you try, and you can try all five Packs and answer a sample agent request.
- **Website:** the "Buy me a coffee" pop-up now opens only after a download, never by itself. The floating reminder is gone.

### Not yet released
- Voice control is built but switched off for v1.

## 0.1.19 - 2026-12-22

### Fixed
- **macOS:** downloads no longer open with "Isle is damaged".
- **Updates:** the notes in the update pop-up no longer arrive wrapped in quote marks.
- **Downloads:** a new version appears only once it is ready for every system, so the Mac download is never missing.

## 0.1.15 - 2026-12-22

### Added
- **Website:** a code signing policy page, with how to uninstall on each system.
- **One-line install** for macOS, Windows and Linux from the download page, without the security warnings. Run it again to update.
- **Share anonymous usage (off by default):** an optional switch in Settings > About. When you turn it on, Isle tells us once a day that it is installed, sending only a random number made on your computer, the Isle version, your system and chip. Nothing about what you do, copy or open. Turn it off and nothing is sent.
- **Website:** a small privacy-first counter for page views and download clicks (no cookies, no addresses stored, Do Not Track respected). The privacy page says exactly what it counts. The app itself sends none unless you turn on the switch above.
- **Website:** the features bento is back (live tiles running the real app), and a new "tools" section lets you browse every tool by kind.
- **Copy notice in the notch:** copying anything now shows "Copied" in the closed notch for a moment. Long text says how much: "Copied · 4,812 chars" or "Copied · 38 lines". Pictures say "Copied image".
- **Tuner:** a Tools widget that listens to your microphone while it is on and shows the note and how many cents sharp or flat. It works on your device and keeps and sends nothing.
- **Metronome:** a Tools widget with tempo from 30 to 300, tap tempo, a chosen number of beats per bar, and an accented first beat.
- **Keep awake:** a Tools widget that stops your computer sleeping for 15 minutes, an hour, or until you switch it off, with a small live dot while it runs. It is released when you quit Isle.
- **This Mac:** a new Tools widget with disk space, battery level and health, and live CPU, memory and network cards with a one-minute sparkline.
- **Generate:** make a UUID, a random password (length, character kinds, no look-alikes), the current Unix time or some filler text, and copy it in one tap. Everything is made on your computer.
- **Transform:** turn copied text into pretty or minified JSON, a decoded JWT payload (never verified or sent anywhere), URL or Base64 encoded or decoded, a date from a Unix time, or another letter case, then copy it in one tap.
- **Voice memo:** record a quick memo, play it back and delete it. Memos are saved as files on your computer and never uploaded.
- **Colour:** pick a colour from anywhere on your screen (Mac) or type one, copy it as hex, rgb or hsl, see its contrast against white and black text, and keep your last picks.
- **Ready check:** a live camera preview with a short checklist before you record or join a call: which microphone is in use, how well lit you are, free disk space, framing and notifications. The camera is only on while the panel is open, and nothing is recorded or saved.
- **Prompter:** a scrolling script that sits under the camera, with speed, text size, mirror, reading time and a list of saved scripts. Add it from Customise on the Tools tab.
- **Packs:** pick Everyday, Builder, Scholar, Studio or Listener and Isle sets your tabs, widgets, theme and accent in one go. Offered once after first launch; switch or undo any time in Settings > Packs.
- **Dock:** the page tabs are now a floating dock under the open island. Only the current tab shows its name; hover any tab to see its shortcut (Option or Alt plus 1 to 6).
- **Agents:** permission questions carry a small tag (Read-only, Writes files, Network, Runs a command), sessions show a ring for how full their context is, and Today adds 7-day totals when the agent service reports them.
- **Home:** a Now list at the top shows agents waiting on you, with Allow and Deny in the row, and work that just finished. It disappears when there is nothing to show.
- **Layout:** choose Island (tabs float under it), Command (tabs above the page with a search box) or Desk (a wider sheet with a tab rail) in Settings > Layout.
- **Look:** Settings > Theme has Black and Glass surfaces (Glass falls back to Black where the system cannot blur) and a row of accent dots with a custom colour.
- **Search:** press Cmd+K (Ctrl+K on Windows) while Isle is open to jump to any page, tool or setting by typing its name.
- **Agents:** switch between Sessions and Today with a small sliding tab; Today lists what ran today.
- **Cards:** every card (timer, clipboard preview, widgets, Today on Agents) now shares one rounded look with a thin inner edge, and numbers use one style.

### Fixed
- **Settings:** every section in the sidebar, including About, now fits without scrolling.
- **Tab switching:** moving between tabs of different heights no longer closes the island when the dock slides out from under the pointer. It waits a moment, and stays if the pointer finds it again.

### Changed
- **Website:** the closed-notch section is now a small desktop that cycles through music, timer, agent and copy; the tools section is a window with live search and coloured kinds; downloads are cards, with your own system featured; Packs show the widgets each one puts first; the Pages tour has a clearer caption.
- **Website:** the "Buy me a coffee" block and pop-up now show only on the home, pricing, setup and download pages, not on the changelog, privacy or terms.
- **Closed notch:** back to one pill in the notch, with nothing beside it. The side pills are removed. The Roundness setting now also rounds the closed notch up to its maximum.
- Screenshots can be copied to the clipboard automatically (macOS), and the Agents page is simpler.
- The macOS installer opens in a branded window.
- **Website:** a rebuilt landing page with live demos of the closed island, the six pages, Packs and agent approvals, plus a public changelog page built from this file.
