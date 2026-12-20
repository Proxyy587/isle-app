// The taskbar lyrics strip: a click-through window over the empty left part of the Windows taskbar that shows the line
// being sung. It only runs after the owner turned "Lyrics on the taskbar" on, which also opts in to the lrclib.net lookup.
import { loadSettings, SETTINGS_KEY } from "./shell/settings";
import { startMusic, music } from "./shell/music";
import { activeIndex, cached, fetchLyrics, trackKey } from "./shell/lyrics";

const root = document.getElementById("stage")!;
root.removeAttribute("style");
root.className = "tbl";
const text = document.createElement("span");
text.className = "tbl-text";
root.append(text);

// Follow the system colour of the taskbar: light text on a dark taskbar, dark text on a light one.
const scheme = matchMedia("(prefers-color-scheme: dark)");
const paintScheme = () => document.documentElement.classList.toggle("tbl-light", !scheme.matches);
scheme.addEventListener("change", paintScheme); paintScheme();

let shown = "";
function show(line: string) {
  if (line === shown) return;
  shown = line;
  text.classList.remove("in");
  if (!line) { text.textContent = ""; return; }
  // A new line fades up into place (a short crossfade, so the eye follows the song).
  text.textContent = line;
  void text.offsetWidth;
  text.classList.add("in");
}

const RETRY_MS = 15_000;
let wanted = "", askedAt = 0;
function tick() {
  const allowed = loadSettings().lyrics === "on";
  const m = music.get();
  if (!allowed || !m || !m.playing) return show("");
  const key = trackKey(m);
  const hit = cached(m);
  if (!hit) { if (wanted !== key || Date.now() - askedAt > RETRY_MS) { wanted = key; askedAt = Date.now(); void fetchLyrics(m); } return show(`${m.title} · ${m.artist}`); }
  if (hit.status !== "ok" || !hit.synced) return show(`${m.title} · ${m.artist}`); // no timed lyrics: say what is playing
  const i = activeIndex(hit.lines, music.position());
  show(i >= 0 ? hit.lines[i]!.s || "♪" : `${m.title} · ${m.artist}`);
}

startMusic(() => true, () => {});
setInterval(tick, 150);
addEventListener("storage", (e: StorageEvent) => { if (e.key === SETTINGS_KEY) tick(); });
