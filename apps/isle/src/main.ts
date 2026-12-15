import "./style.css";
import { Island } from "./shell/island";
import { loadSettings } from "./shell/settings";
import { STAGE, bridge } from "./platform/bridge";
import { home } from "./pages/home";
import { timer, startAlarm } from "./pages/timer";
import { widgets } from "./pages/widgets";
import { clipboard, startClipboard } from "./pages/clipboard";
import { shelf, startShelf } from "./pages/shelf";
import "./widgets/tasks";
import "./widgets/notes";
import "./widgets/clock";
import { startAgents } from "./widgets/agents/widget";
import { startMusic } from "./shell/music";
import { agents } from "./pages/agents";
import { setScanning } from "./widgets/agents/store";
import { settingsPage } from "./pages/settings";

const stage = document.getElementById("stage")!;
if (!bridge.native) document.documentElement.classList.add("dev");
stage.style.width = `${STAGE.w}px`; stage.style.height = `${STAGE.h}px`;

const settings = loadSettings();
const all = [home, clipboard, shelf, timer, agents, widgets];
const island = new Island(stage, all, settings, settingsPage);
(window as unknown as { isle: Island }).isle = island;

startClipboard({ max: settings.clipboardMax, keepMs: settings.clipboardKeepHours * 3600_000 }, (t) => island.toast(t));
startShelf((n) => island.toast(n === 1 ? "Added to shelf" : `${n} files added`));
startAgents((waiting, running) => island.ctx.live("agents", running + waiting > 0, waiting ? `${waiting} waiting` : `${running} working`), () => island.ctx.isOpen());
setScanning(settings.agentScan);
startMusic(() => island.ctx.isOpen(), (on, text, art) => island.ctx.live("music", on, text, art));
startAlarm((t) => island.ctx.alert(t));
island.intro();
bridge.onDrag((over) => { if (over) island.reveal("shelf"); });
