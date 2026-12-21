import "./style.css";
import { Island } from "./shell/island";
import { loadSettings, presetPatch, type ThemeId } from "./shell/settings";
import { STAGE, bridge } from "./platform/bridge";
import { home } from "./pages/home";
import { timer, startAlarm } from "./pages/timer";
import { clipboard, startClipboard } from "./pages/clipboard";
import { shelf, startShelf, setShelfDrag } from "./pages/shelf";
import "./widgets/core";
import { startAgents } from "./widgets/agents/widget";
import { startMusic } from "./shell/music";
import { agents } from "./pages/agents";
import { tools } from "./pages/tools";
import { setScanning, onAgentAsk, onAgentAskDone } from "./widgets/agents/store";
import { settingsPage } from "./pages/settings";

const stage = document.getElementById("stage")!;
if (!bridge.native) document.documentElement.classList.add("dev");
// Embedded demo (the public try-it page): a transparent stage that scales to the frame and is driven by the page around it.
const query = new URLSearchParams(location.search);
const embed = query.has("embed");
if (embed) {
  document.documentElement.classList.add("embed");
  const fit = () => document.documentElement.style.setProperty("--k", String(Math.min(query.has("fill") ? 1.7 : 1, innerWidth / 840)));
  addEventListener("resize", fit); fit();
}
stage.style.width = `${STAGE.w}px`; stage.style.height = `${STAGE.h}px`;

const settings = loadSettings();
const all = [home, clipboard, shelf, timer, agents, tools];
const island = new Island(stage, all, settings, settingsPage);
(window as unknown as { isle: Island }).isle = island;

startClipboard({ max: settings.clipboardMax, keepMs: settings.clipboardKeepHours * 3600_000 }, (t) => island.toast(t));
bridge.onToggle(() => island.toggle());
bridge.setAutoUpdate(settings.autoUpdate);
bridge.setScreenshotCopy(settings.screenshotCopy);
bridge.onScreenshot(() => island.toast("Screenshot copied"));
if (settings.taskbarLyrics && settings.lyrics === "on") void bridge.taskbarLyrics(true); // bring the taskbar strip back after a restart
bridge.onUpdate((u) => island.showUpdate(u));
startShelf((n) => island.toast(n === 1 ? "Added to shelf" : `${n} files added`));
startAgents((waiting, running) => { const n = running + waiting; island.ctx.live("agents", n > 0, waiting ? `${waiting} waiting` : `${running} working`); }, () => island.ctx.isOpen());
setScanning(settings.agentScan);
onAgentAsk((a) => island.showAsk(a));
onAgentAskDone((id) => island.askDone(id));
startMusic(() => island.ctx.isOpen(), (on, text, art) => island.ctx.live("music", on, text, art));
startAlarm((t) => island.ctx.alert(t));
if (embed) {
  const first = (query.get("theme") ?? "pixel") as ThemeId;
  island.ctx.update({ ...presetPatch(first), pinned: true });
  if (query.has("intro")) island.intro();
  island.reveal(query.get("page") ?? "home");
  addEventListener("message", (e) => {
    const d = e.data as { isle?: string; id?: string } | null;
    if (d?.isle === "theme" && d.id) island.ctx.update(presetPatch(d.id as ThemeId));
    else if (d?.isle === "page" && d.id) island.reveal(d.id);
  });
} else island.intro();
bridge.onDrag((over) => { if (over) island.reveal("shelf"); setShelfDrag(over); });
