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
import { settingsPage } from "./pages/settings";

const stage = document.getElementById("stage")!;
if (!bridge.native) document.documentElement.classList.add("dev");
stage.style.width = `${STAGE.w}px`; stage.style.height = `${STAGE.h}px`;

const settings = loadSettings();
const all = [home, clipboard, shelf, timer, widgets];
const island = new Island(stage, all, settings, settingsPage);
(window as unknown as { isle: Island }).isle = island;

startClipboard({ max: settings.clipboardMax, keepMs: settings.clipboardKeepHours * 3600_000 }, (t) => island.toast(t));
startShelf((n) => island.toast(n === 1 ? "Added to shelf" : `${n} files added`));
startAgents((n) => island.ctx.live("agents", n > 0, `${n} waiting`));
startAlarm((t) => island.ctx.alert(t));
island.intro();
bridge.onDrag((over) => { if (over) island.reveal("shelf"); });
