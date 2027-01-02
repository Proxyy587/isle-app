import { newsSeen } from "./pages/news";
import { feedbackDrag, feedbackDrop } from "./pages/feedback";
import { startPing } from "./shell/ping";
import "./style.css";
import { Island } from "./shell/island";
import { loadSettings, presetPatch, type ThemeId } from "./shell/settings";
import { STAGE, bridge } from "./platform/bridge";
import { startAlarm, startTimerLive } from "./pages/timer";
import { SmartPaste } from "./pages/paste";
import { startClipboard } from "./pages/clipboard";
import { startShelf, setShelfDrag, shelfCarrying, toShelf } from "./pages/shelf";
import { share, startShare } from "./widgets/share/store";
import { shotDrop } from "./shot/page";
import { openNewest, setNewest, shot } from "./shot/store";
import { shareDrag, shareDrop, shareInView, shareShelf } from "./widgets/share/widget";
import "./widgets/core";
import { startAgents } from "./widgets/agents/widget";
import { startMusic } from "./shell/music";
import { startSystem } from "./shell/system";
import { startSubs } from "./widgets/subs/store";
import { ASK_EVENT } from "./widgets/skipper/widget";
import { startSongPeek } from "./shell/songpeek";
import { startSoon } from "./shell/soon";
import { chime, hush, ring } from "./shell/chime";
import { startDay } from "./day/runner";
import { findScreen } from "./shell/screens";
import { screens } from "./shell/screenstore";
import { setScanning, onAgentAsk, onAgentAskDone } from "./widgets/agents/store";
import { PACK_ASKED_KEY } from "./pages/packs";
import { settingSpecs, settingsPage } from "./pages/settings";
import { VoiceSession } from "./voice/session";
import { Guests } from "./voice/guest";
import { VOICE } from "./voice/flag";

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
screens.start(settings.pages, !embed); // the demo on the website always starts from the shipped layout and saves nothing
const island = new Island(stage, settings, settingsPage);
(window as unknown as { isle: Island }).isle = island;

startClipboard({ max: settings.clipboardMax, keepMs: settings.clipboardKeepHours * 3600_000 }, (t) => island.toast(t), (src, blob) => { if (Date.now() - shotAt < 5000) return; setNewest({ blob }); island.screenshot(src); });
// On a Mac the file says it first; the copy that follows is the same picture.
let shotAt = 0;
bridge.onShot((path) => { shotAt = Date.now(); setNewest({ path }); void bridge.shelf.thumb(path, 256).then((t) => { if (t) island.screenshot(t.url); }); });
island.onShot = (over) => {
  const how = island.ctx.settings.shotPress, path = shot.newest()?.path;
  if (how === "beautify") { void openNewest(true).catch((e) => island.toast(String(e))); island.reveal("w:shot"); } else if (over) return;
  else if (how === "shelf" && path && hasShelf()) { toShelf([path]); island.reveal("shelf"); } else if (how === "open" && path) bridge.open(path); else island.reveal("clipboard");
};
if (!embed) (window as unknown as { islePaste: SmartPaste }).islePaste = new SmartPaste({
  get settings() { return island.ctx.settings; }, update: (p) => island.ctx.update(p), isOpen: () => island.ctx.isOpen(), page: () => island.pageId(), reveal: (id) => island.reveal(id), goto: (id) => island.goto(id, island.ctx.isOpen()),
  close: () => island.close(), glance: (g) => island.glance(g), endGlance: (id) => island.endGlance(id), haptic: (k) => island.ctx.haptic(k), hold: () => island.ctx.hold(),
});
bridge.onToggle(() => island.toggle());
bridge.feedback.onAsk(() => island.reveal("feedback"));
if (!embed) island.place();
bridge.setAutoUpdate(settings.autoUpdate);
bridge.setScreenshots(settings.screenshotCopy, settings.shotStay !== "0");
if (settings.downloadGlance) bridge.setDownloads(true);
startPing(() => island.ctx.settings.shareUsage === true);
if (settings.taskbarLyrics && settings.lyrics === "on") void bridge.taskbarLyrics(true); // bring the taskbar strip back after a restart
bridge.onUpdate((u) => island.showUpdate(u));
/** Files can be dropped only while a Shelf is on one of the screens. */
const hasShelf = () => !!findScreen(screens.all(), "shelf");
startShelf((n) => island.toast(n === 1 ? "Added to shelf" : `${n} files added`));
shareShelf(hasShelf); startShare(island.ctx, shareInView, () => island.reveal("w:share"));
startAgents((waiting, running) => { const n = running + waiting; island.ctx.live("agents", n > 0, waiting ? `${waiting} waiting` : `${running} working`); }, () => island.ctx.isOpen());
setScanning(settings.agentScan);
onAgentAsk((a) => island.showAsk(a));
onAgentAskDone((id) => island.askDone(id));
startMusic(() => island.ctx.isOpen(), (on, text, art) => island.ctx.live("music", on, text, art));
startSystem(island.ctx); startSongPeek(island.ctx); startSoon(island.ctx); startSubs(island.ctx, () => island.reveal("subs"));
startAlarm((t) => { island.ctx.alert(t); if (island.ctx.settings.chime && !embed) { if (/^Alarm/.test(t)) ring(); else void chime(0.2); } });
addEventListener("pointerdown", hush, true); addEventListener("keydown", hush, true); // any touch answers a ringing alarm
startTimerLive((on, text) => island.ctx.live("timer", on, text));
if (VOICE && !embed) {
  // Voice does nothing until one of its keys is pressed: no microphone, no model, no timer before then.
  const voice = new VoiceSession({
    get settings() { return island.ctx.settings; }, update: (p) => island.ctx.update(p), reveal: (id) => island.reveal(id), close: () => island.close(), expand: (on) => island.setExpanded(on),
    current: () => island.screenId(), edit: (id) => island.ctx.edit(id ?? island.screenId()), screens: () => screens.all(), specs: settingSpecs,
  }, bridge.assist);
  startDay(island.ctx, (steps) => voice.unattended(steps), (id) => island.reveal(id));
  bridge.onVoiceKey((k) => voice.key(k));
  voice.onView((v) => island.setVoice(v)); voice.onLevel((l) => island.setVoiceLevel(l)); island.onVoice = (a) => voice.press(a);
  // Typed, or the microphone pressed, on Skipper's own tab.
  addEventListener(ASK_EVENT, (e) => { const d = (e as CustomEvent<{ text?: string; mic?: boolean }>).detail; if (d.mic) voice.key("tap"); else if (d.text) void voice.type(d.text); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !voice.quietly) { e.stopImmediatePropagation(); voice.cancel(); } }, true);
  // Claude Code, Codex and the like may borrow Isle's eyes and hands, if that is switched on and the person lets them in.
  const guests = new Guests(voice, () => island.ctx.settings.agentTools), t = bridge.tools;
  t?.onCall((v) => { void guests.call(v).then((r) => t.answer(v.id, r)); }); t?.onGone((id) => guests.gone(id));
  (window as unknown as { isleVoice: VoiceSession }).isleVoice = voice; // the browser demo and hand tests drive it with isleVoice.handle("...")
}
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
} else {
  // Somebody new has nothing to catch up on; everybody else sees once what the update brought.
  if (!localStorage.getItem("isle.intro.seen")) newsSeen(); else if (bridge.native || query.has("news")) setTimeout(() => island.news(true), 2800);
  island.intro();
  // First run: once the intro has played, offer a pack (never again; Settings keeps it).
  if (!localStorage.getItem(`isle.${PACK_ASKED_KEY}`) && (bridge.native || query.has("packs"))) setTimeout(() => island.reveal("pack"), 2600);
}
// Files held over the notch: with a device connected, Share shows where they can go. Otherwise they are for the Shelf.
bridge.onDrag((at) => {
  if (shelfCarrying()) return; // files leaving the shelf
  if (feedbackDrag(!!at)) return;
  if (at && !shareInView()) { if (share.to().length) island.reveal("w:share"); else if (hasShelf()) island.reveal("shelf"); }
  setShelfDrag(!!at && !shareDrag(at)); if (!at) shareDrag(null);
});
bridge.onDrop((paths, at) => { if (shelfCarrying()) return; if (feedbackDrop(paths) || shotDrop(paths)) return; if (!shareDrop(paths, at) && hasShelf()) toShelf(paths); });
