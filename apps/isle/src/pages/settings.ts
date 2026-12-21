import { bridge } from "../platform/bridge";
import { icons } from "../shell/icons";
import { LAYOUTS } from "../shell/layout";
import { PRESETS, presetPatch, SETTINGS_KEY, THEMES, type Settings } from "../shell/settings";
import { esc, holdWhileTyping } from "../shell/ui";
import { VOICE } from "../voice/flag";
import { PACKS, packById } from "../shell/packs";
import { applyPack, canUndoPack, packCards, undoPack } from "./packs";
import { clearClipboard } from "./clipboard";
import { setScanning } from "../widgets/agents/store";
import type { Page } from "./types";

type Row =
  | { k: keyof Settings; label: string; hint?: string; kind: "choice"; opts: [string, string][] }
  | { k: keyof Settings; label: string; hint?: string; kind: "range"; also?: (keyof Settings)[]; min: number; max: number; step: number; fmt?: (v: number) => string }
  | { k: keyof Settings; label: string; hint?: string; kind: "switch" }
  | { k: keyof Settings; label: string; hint?: string; kind: "swatch" }
  | { k: keyof Settings; label: string; hint?: string; kind: "color" }
  | { k: keyof Settings; label: string; hint?: string; kind: "theme" }
  | { k: keyof Settings; label: string; hint?: string; kind: "text"; ph: string }
  | { k: keyof Settings; label: string; hint?: string; kind: "key" }
  | { k: keyof Settings; label: string; hint?: string; kind: "packs" };

const ms = (v: number) => `${v} ms`;
const GROUPS: { id: string; name: string; icon: string; rows: Row[] }[] = [
  { id: "packs", name: "Packs", icon: icons.widgets, rows: [{ k: "pack", label: "Pack", kind: "packs", hint: "Sets your tabs, widgets and colour in one go" }] },
  { id: "open", name: "Opening", icon: icons.expand, rows: [
    { k: "openOn", label: "Open with", kind: "choice", opts: [["hover+click", "Hover"], ["click", "Click"], ["hotkey", "Hotkey"]], hint: "Hotkey is Control+Option+Space (Mac)" },
    { k: "hoverInMs", also: ["hoverOutMs"], label: "Hover delay", kind: "range", min: 0, max: 800, step: 20, fmt: (v) => (v === 0 ? "None" : ms(v)), hint: "Wait before it opens and closes. 200 to 250 ms feels instant without opening by accident" },
    { k: "pinned", label: "Keep open", kind: "switch", hint: "Stays open until you unpin or press Esc" },
    { k: "idleState", label: "When idle", kind: "choice", opts: [["sliver", "Line"], ["activity", "Live only"], ["hidden", "Hidden"]], hint: "What shows when nothing is happening" },
  ] },
  { id: "look", name: "Theme", icon: icons.widgets, rows: [
    { k: "theme", label: "Theme", kind: "theme" },
    { k: "surface", label: "Surface", kind: "choice", opts: [["solid", "Black"], ["glass", "Glass"]], hint: "Glass is see-through and blurs what is behind the island. Where the system cannot blur (not macOS), it stays Black" },
    { k: "glassTint", label: "Glass tint", kind: "range", min: 0, max: 0.9, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
    { k: "accent", label: "Accent", kind: "swatch", hint: "Buttons, highlights and the live dot" },
    { k: "shadow", label: "Shadow", kind: "range", min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  ] },
  { id: "layout", name: "Layout", icon: icons.layout, rows: [
    { k: "layout", label: "Layout", kind: "choice", opts: LAYOUTS.map((l) => [l.id, l.name] as [string, string]), hint: "Island: tabs float under it. Command: tabs above the page with search. Desk: a wider sheet with a tab rail" },
    { k: "shape", label: "Shape", kind: "choice", opts: [["auto", "Auto"], ["notch", "Notch"], ["pill", "Pill"], ["flush", "Flush"]], hint: "Notch merges with the camera housing" },
    { k: "widthPct", label: "Width", kind: "range", min: 80, max: 140, step: 5, fmt: (v) => `${Math.round((v / 100) * 440)} pt`, hint: "How wide the open island is" },
    { k: "scale", label: "Size", kind: "range", min: 0.8, max: 1.3, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
    { k: "roundness", label: "Roundness", kind: "range", min: 0, max: 1.6, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
    { k: "density", label: "Density", kind: "choice", opts: [["compact", "Compact"], ["regular", "Regular"], ["comfortable", "Comfortable"]] },
    { k: "face", label: "Font", kind: "choice", opts: [["system", "System"], ["mono", "Mono"], ["pixel", "Pixel"]] },
    { k: "statusUpper", label: "Uppercase status lines", kind: "switch" },
    { k: "hour12", label: "12-hour clock", kind: "switch" },
  ] },
  { id: "motion", name: "Motion", icon: icons.motion, rows: [
    { k: "openStyle", label: "Opening animation", kind: "choice", opts: [["grow", "Grow"], ["fade", "Fade"], ["none", "None"]] },
    { k: "feel", label: "Spring feel", kind: "choice", opts: [["snappy", "Snappy"], ["balanced", "Balanced"], ["soft", "Soft"]] },
    { k: "speed", label: "Speed", kind: "range", min: 0.6, max: 1.6, step: 0.1, fmt: (v) => `${v.toFixed(1)}×` },
    { k: "bounce", label: "Bounce", kind: "range", min: 0, max: 0.3, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
    { k: "blur", label: "Blur", kind: "range", min: 0, max: 16, step: 1, fmt: (v) => `${v} pt`, hint: "Softens pages as they change" },
  ] },
  { id: "music", name: "Music", icon: icons.music, rows: [
    { k: "musicActivity", label: "While music plays", kind: "choice", opts: [["keep", "Keep showing"], ["brief", "Show briefly"], ["off", "Don't show"]], hint: "Cover and bars beside the camera when the island is closed" },
    { k: "musicBars", label: "Bars follow the beat", kind: "switch", hint: "On a Mac the bars react to the song itself (needs audio permission). Elsewhere they sway" },
    { k: "lyrics", label: "Lyrics", kind: "choice", opts: [["off", "Off"], ["ask", "Ask"], ["on", "On"]], hint: "Looks the song up on lrclib.net (sends title and artist). Ask checks once" },
    { k: "taskbarLyrics", label: "Lyrics on the taskbar", kind: "switch", hint: "Shows the line being sung beside the taskbar widgets. Turns Lyrics on" },
  ] },
  { id: "glow", name: "Glow", icon: icons.music, rows: [
    { k: "glow", label: "Glow", kind: "choice", opts: [["off", "Off"], ["subtle", "On"], ["full", "Bright"]], hint: "The soft light under the closed island while something is going on" },
    { k: "glowColor", label: "Colour", kind: "color", hint: "Auto follows your accent (green for agents and the mic)" },
    { k: "glowStrength", label: "Strength", kind: "range", min: 0.1, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
    { k: "glowSize", label: "Size", kind: "range", min: 0.5, max: 2, step: 0.1, fmt: (v) => `${v.toFixed(1)}×` },
    { k: "glowMusic", label: "While music plays", kind: "switch" },
    { k: "glowTimer", label: "While a timer runs", kind: "switch" },
    { k: "glowAgents", label: "While an agent works", kind: "switch" },
    { k: "glowMic", label: "While the mic is on", kind: "switch", hint: "Glows while any app uses the microphone (macOS and Windows)" },
  ] },
  { id: "agents", name: "Agents", icon: icons.agents, rows: [
    { k: "agentScan", label: "Detect running agents", kind: "switch", hint: "Finds Claude Code, Codex, Gemini CLI and more" },
    { k: "agentsPill", label: "Show in the closed island", kind: "switch", hint: "A dot beside the camera while one works" },
    { k: "timerPill", label: "Show timer in the closed island", kind: "switch", hint: "The countdown stays visible while it runs" },
  ] },
  { id: "feel", name: "Feedback", icon: icons.feel, rows: [
    { k: "sysNotices", label: "Notifications from other apps", kind: "switch", hint: "Lists them in the Notifications widget on Tools. They stay on this computer and are not saved" },
    { k: "haptics", label: "Trackpad haptics", kind: "switch", hint: "A small tap when the island opens or an alarm rings. Never on clicks" },
    { k: "reduceMotion", label: "Reduce motion", kind: "choice", opts: [["system", "System"], ["on", "On"], ["off", "Off"]] },
    { k: "intro", label: "Intro animation", kind: "choice", opts: [["first-run", "First run"], ["always", "Always"], ["never", "Never"]] },
  ] },
  { id: "voice", name: "Voice", icon: icons.mic, rows: [
    { k: "voice", label: "Talk to Isle", kind: "switch", hint: "Hold Control+Option+V (Mac), or choose Talk to Isle in the menu bar icon. Your recording is sent to OpenAI to become text, then thrown away. Off until you turn it on" },
    { k: "voiceMode", label: "What it does", kind: "choice", opts: [["commands", "Commands"], ["dictate", "Commands + typing"]], hint: "Commands only controls Isle. Typing also types what you say into the app in front (needs Accessibility on a Mac). Start with “Isle, …” for a command while typing" },
    { k: "voiceAssist", label: "Assistant", kind: "switch", hint: "“Isle, …” questions and unclear requests go to an OpenAI chat model. Only the words are sent, never audio" },
    { k: "voiceVocab", label: "Names and words", kind: "text", ph: "Abhijit, Tauri, Isle", hint: "Comma separated. The speech model spells them this way" },
    { k: "voiceModel", label: "Key", kind: "key", hint: "Your own OpenAI API key. Kept on this computer, never shown again, never sent anywhere but OpenAI" },
  ] },
  { id: "clip", name: "Clipboard", icon: icons.clipboard, rows: [
    { k: "screenshotCopy", label: "Copy screenshots automatically", kind: "switch", hint: "A new screenshot goes straight to the clipboard, ready to paste. It is also kept here" },
    { k: "clipboardMax", label: "Items kept", kind: "range", min: 10, max: 300, step: 10 },
    { k: "clipboardKeepHours", label: "Keep for", kind: "range", min: 0, max: 720, step: 24, fmt: (v) => (v === 0 ? "Until quit" : v < 48 ? `${v} h` : `${Math.round(v / 24)} days`) },
  ] },
];
const SWATCHES = ["#0A84FF", "#30D158", "#FF9F0A", "#FF453A", "#BF5AF2", "#F5F5F7"];
const PAGES: [string, string][] = [["home", "Home"], ["clipboard", "Clipboard"], ["shelf", "Shelf"], ["timer", "Timer"], ["agents", "Agents"], ["tools", "Tools"]];
let lastGroup = "packs";
export const SETTINGS_GROUP_EVENT = "isle:settings-group";
/** Every setting by name and the group it lives in, for the command palette. */
export function settingsIndex(): { group: string; groupName: string; label: string }[] {
  const out: { group: string; groupName: string; label: string }[] = [];
  for (const g of GROUPS) { if (g.id === "voice" && !VOICE) continue; out.push({ group: g.id, groupName: g.name, label: g.name }); for (const r of g.rows) if (r.label !== g.name) out.push({ group: g.id, groupName: g.name, label: r.label }); }
  out.push({ group: "tabs", groupName: "Tabs", label: "Tabs" }, { group: "about", groupName: "About", label: "About and updates" });
  return out;
}
/** Jump Settings to a group (works while the page is already open). */
export function showSettingsGroup(id: string) { lastGroup = id; window.dispatchEvent(new CustomEvent(SETTINGS_GROUP_EVENT, { detail: id })); }
const gl = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/** Sidebar entries: a coloured tile with a glyph that says what the group is, like a system settings app. */
const SIDE: { id: string; name: string; tint: string; icon: string }[] = [
  { id: "packs", name: "Packs", tint: "#FF9F0A", icon: gl('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><path d="M16.5 14v6M13.5 17h6"/>') },
  { id: "open", name: "Opening", tint: "#0A84FF", icon: gl('<path d="M6 4.5l11.5 5.6-5 1.6-1.6 5z"/>') },
  { id: "look", name: "Theme", tint: "#BF5AF2", icon: gl('<path d="M12 4a8 8 0 1 0 0 16c1.3 0 1.7-.9 1.2-1.8-.5-1.1.2-2.2 1.5-2.2H17a3 3 0 0 0 3-3c0-4-3.6-7-8-7z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="8" r="1"/><circle cx="16" cy="10.5" r="1"/>') },
  { id: "layout", name: "Layout", tint: "#30D158", icon: gl('<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 10h16M10 10v9"/>') },
  { id: "motion", name: "Motion", tint: "#FF9F0A", icon: gl('<path d="M3 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0"/>') },
  { id: "music", name: "Music", tint: "#FF375F", icon: gl('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>') },
  { id: "agents", name: "Agents", tint: "#5E5CE6", icon: gl('<rect x="4.4" y="8" width="15.2" height="11" rx="3.4"/><path d="M12 8V5"/><circle cx="9.4" cy="13.4" r=".9"/><circle cx="14.6" cy="13.4" r=".9"/>') },
  { id: "glow", name: "Glow", tint: "#FFCC00", icon: gl('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>') },
  { id: "feel", name: "Feedback", tint: "#64D2FF", icon: gl('<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="3.2"/>') },
  { id: "voice", name: "Voice", tint: "#FF453A", icon: gl('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>') },
  { id: "clip", name: "Clipboard", tint: "#FFD60A", icon: gl('<rect x="5.2" y="4.8" width="13.6" height="16" rx="2.6"/><rect x="8.8" y="2.8" width="6.4" height="4" rx="1.4"/>') },
  { id: "tabs", name: "Tabs", tint: "#8E8E93", icon: gl('<rect x="3.5" y="6" width="17" height="12" rx="3"/><path d="M3.5 10h17M9 6v4"/>') },
  { id: "about", name: "About", tint: "#98989D", icon: gl('<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.1"/>') },
];

export const settingsPage: Page = {
  id: "settings", name: "Settings", icon: "gear", width: 600,
  mount(el, ctx) {
    let group = lastGroup, hasHaptics = false, hasHotkey = true, hasTaskbar = false, hasNotices = false, hasShots = false, hasKey = false, version = "";
    const s = ctx.settings as unknown as Record<string, unknown>;
    el.innerHTML = `<div class="settings"><nav class="snav" data-nav></nav><div class="spanel" data-panel></div></div>`;
    const nav = el.querySelector<HTMLElement>("[data-nav]")!, panel = el.querySelector<HTMLElement>("[data-panel]")!;
    const all = SIDE.filter((x) => VOICE || x.id !== "voice").map((x) => ({ ...x, name: GROUPS.find((g) => g.id === x.id)?.name ?? x.name }));

    const ctl = (r: Row) => {
      const v = s[r.k as string];
      if (r.kind === "choice") return `<div class="seg sm plain" data-choice="${r.k}">${r.opts.filter(([val]) => val !== "hotkey" || hasHotkey || v === "hotkey").map(([val, n]) => `<button type="button" data-v="${val}" aria-selected="${val === v}">${n}</button>`).join("")}</div>`;
      if (r.kind === "range") return `<input type="range" data-range="${r.k}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}" style="--v:${((Number(v) - r.min) / (r.max - r.min)) * 100}%"><span class="tnum" data-out="${r.k}">${r.fmt ? r.fmt(Number(v)) : v}</span>`;
      if (r.kind === "switch") return `<button class="sw" role="switch" data-sw="${r.k}" aria-checked="${!!v}" aria-label="${esc(r.label)}"></button>`;
      if (r.kind === "theme") return `<div class="themes">${THEMES.map((t) => { const P = PRESETS[t.id]; return `<button class="theme${P.surface === "glass" ? " glassy" : ""}" data-theme="${t.id}" role="radio" aria-checked="${v === t.id}" style="--tb:${P.bgColor};--ti:${P.ink};--ta:${P.accent};--tl:${P.live};--tr:${Math.round(14 * P.roundness)}px;--tf:${P.face === "pixel" ? "Pixelify Sans" : P.face === "mono" ? "ui-monospace, Menlo, monospace" : "inherit"}" title="${t.name}"><em class="mini"><u></u><u></u><u></u><s></s><s></s><s></s><s></s><i></i></em><b>${t.name}</b><span>Aa ${P.surface === "glass" ? "glass" : P.face === "pixel" ? "pixel" : P.face === "mono" ? "mono" : "solid"}</span></button>`; }).join("")}</div>`;
      if (r.kind === "color") { const cur = String(v ?? ""); return `<div class="swatches"><button class="chip sm" data-color="" aria-checked="${cur === ""}" style="${cur === "" ? "outline:1.5px solid var(--accent)" : ""}">Auto</button>${SWATCHES.map((c) => `<button class="swatch" data-color="${c}" style="--c:${c}" role="radio" aria-checked="${cur.toLowerCase() === c.toLowerCase()}" aria-label="${c}"></button>`).join("")}<input type="color" data-colorpick value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : "#0A84FF"}" aria-label="Custom colour" style="width:26px;height:26px;border:0;padding:0;background:none;border-radius:50%"></div>`; }
      if (r.kind === "text") return `<input class="stext" data-text="${r.k}" value="${esc(String(v ?? ""))}" placeholder="${esc(r.ph)}" maxlength="400" spellcheck="false" autocomplete="off">`;
      if (r.kind === "key") return `<div class="keyrow"><input class="stext" type="password" data-key placeholder="${hasKey ? "Saved. Paste a new key to replace" : "sk-…"}" autocomplete="off" spellcheck="false"><button class="chip sm" data-savekey>Save</button>${hasKey ? `<button class="chip sm warn" data-forgetkey>Remove</button>` : ""}</div>`;
      if (r.kind === "packs") return "";
      const custom = !SWATCHES.some((c) => c.toLowerCase() === String(v).toLowerCase());
      return `<div class="swatches dots" role="radiogroup" aria-label="Accent">${SWATCHES.map((c) => `<button class="swatch" data-accent="${c}" style="--c:${c}" role="radio" aria-checked="${String(v).toLowerCase() === c.toLowerCase()}" aria-label="${c}"></button>`).join("")}<label class="swatch pick${custom ? "" : " off"}" style="--c:${/^#[0-9a-f]{6}$/i.test(String(v)) ? v : "#0A84FF"}" aria-label="Custom accent" title="Custom colour"><input type="color" data-accentpick value="${/^#[0-9a-f]{6}$/i.test(String(v)) ? v : "#0A84FF"}"></label></div>`;
    };
    const rowHtml = (r: Row) => r.kind === "packs" ? `<div class="srow col"><div class="what"><b>${esc(packById(ctx.settings.pack)?.name ?? "No pack chosen")}</b><span>${esc(r.hint ?? "")}. Replaces your tabs, Home and Tools widgets and colours${canUndoPack() ? "" : ""}</span></div><div class="val">${packCards(ctx.settings.pack)}</div>${canUndoPack() ? `<div class="val"><button class="chip sm" data-undopack>Undo last pack</button></div>` : ""}</div>` : r.kind === "theme" ? `<div class="srow col"><div class="what"><b>${r.label}</b></div><div class="val">${ctl(r)}</div></div>` : `<div class="srow"><div class="what"><b>${r.label}</b>${r.hint ? `<span>${r.hint}</span>` : ""}</div><div class="val">${ctl(r)}</div></div>`;

    const draw = () => {
      lastGroup = group;
      if (!nav.firstChild) nav.innerHTML = all.map((g) => `<button data-g="${g.id}" aria-label="${g.name}" style="--tint:${g.tint}"><i class="sni">${g.icon}</i><span>${g.name}</span></button>`).join("");
      nav.querySelectorAll<HTMLElement>("[data-g]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.g === group)));
      const g = GROUPS.find((x) => x.id === group);
      if (g) {
        const rows = g.rows.filter((r) => (r.k !== "haptics" || hasHaptics) && (r.k !== "taskbarLyrics" || hasTaskbar) && (r.k !== "sysNotices" || hasNotices) && (r.k !== "screenshotCopy" || hasShots));
        panel.innerHTML = rows.map(rowHtml).join("") + (g.id === "clip" ? `<div class="srow"><div class="what"><b>History</b></div><div class="val"><button class="chip sm warn" data-clear>Clear clipboard history</button></div></div>` : "");
      } else if (group === "tabs") {
        const on = ctx.settings.pages, off = PAGES.filter(([id]) => !on.includes(id));
        const row = (id: string, name: string, shown: boolean) => `<div class="srow prow" data-pid="${id}"><span class="grip${shown ? "" : " off"}" ${shown ? `data-grip role="button" tabindex="0" aria-label="Drag to move ${name}"` : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg></span><div class="what"><b>${name}</b></div><div class="val pagerow"><button class="sw" role="switch" data-page="${id}" aria-checked="${shown}" aria-label="Show ${name}"></button></div></div>`;
        const nm = (id: string) => PAGES.find(([p]) => p === id)![1];
        panel.innerHTML = `<div class="srow hintrow"><div class="what"><span>Drag the handle to put the tabs in the order you want. Use the switch to hide one.</span></div></div><div class="plist" data-plist>${on.filter((id) => PAGES.some(([p]) => p === id)).map((id) => row(id, nm(id), true)).join("")}</div>${off.map(([id, n]) => row(id, n, false)).join("")}`;
      } else {
        panel.innerHTML = `<div class="srow"><div class="what"><b>Update automatically</b><span>New versions download in the background and the notch tells you when one is ready${version ? `. You have ${version}` : ""}</span></div><div class="val"><button class="sw" role="switch" data-sw="autoUpdate" aria-checked="${!!s.autoUpdate}" aria-label="Update automatically"></button></div></div>
          <div class="srow"><div class="what"><b>Share anonymous usage</b><span>Once a day, sends only a random id, the Isle version, your system and chip. Nothing about what you do. Off until you turn it on</span></div><div class="val"><button class="sw" role="switch" data-sw="shareUsage" aria-checked="${!!s.shareUsage}" aria-label="Share anonymous usage"></button></div></div>
          <div class="srow"><div class="what"><b>Check now</b><span data-upnote></span></div><div class="val"><button class="chip sm" data-check>Check for updates</button></div></div>
          <div class="about"><h2>Isle</h2><span class="dim">A notch for your desktop. Click the line at the top of the screen, or hover it.<br>Right-click the island for these settings. Esc closes it.</span>
          <div class="chips"><button class="chip" data-reset>Reset settings</button><button class="chip warn" data-quit>${icons.power}Quit Isle</button></div></div>`;
      }
    };
    bridge.capabilities().then((c) => { hasHaptics = c.haptics; hasHotkey = !c.docked; hasTaskbar = c.taskbar; hasNotices = c.notifications; hasShots = c.screenshots; draw(); }).catch(() => {});
    bridge.voice.hasKey().then((k) => { hasKey = k; if (group === "voice") draw(); });
    bridge.version().then((v) => { version = v; if (group === "about") draw(); });

    nav.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-g]"); if (b && b.dataset.g !== group) { group = b.dataset.g!; ctx.haptic("tick"); draw(); panel.scrollTop = 0; panel.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.22,1,.36,1)" }); } });
    panel.addEventListener("input", (e) => {
      const t = e.target as HTMLInputElement; const k = t.dataset.range; if (!k) return;
      const r = GROUPS.flatMap((g) => g.rows).find((x) => x.k === k) as Extract<Row, { kind: "range" }>;
      const val = Number(t.value); t.style.setProperty("--v", `${((val - r.min) / (r.max - r.min)) * 100}%`);
      panel.querySelector(`[data-out="${k}"]`)!.textContent = r.fmt ? r.fmt(val) : String(val);
      ctx.update({ [k]: val, ...Object.fromEntries((r.also ?? []).map((a) => [a, val])) } as Partial<Settings>);
    });
    panel.addEventListener("change", (e) => { const t = e.target as HTMLInputElement; if (t.dataset.text) { ctx.update({ [t.dataset.text]: t.value.trim() } as Partial<Settings>); return; } if (t.dataset.colorpick !== undefined) { ctx.update({ glowColor: t.value }); draw(); } if (t.dataset.accentpick !== undefined) { ctx.update({ accent: t.value }); draw(); } });
    panel.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const ch = t.closest<HTMLElement>("[data-v]");
      if (ch) { const k = (ch.parentElement as HTMLElement).dataset.choice!; ctx.update({ [k]: ch.dataset.v } as Partial<Settings>); ctx.haptic("tick"); draw(); return; }
      const sw = t.closest<HTMLElement>("[data-sw]");
      if (sw) { const k = sw.dataset.sw!, on = sw.getAttribute("aria-checked") !== "true"; sw.setAttribute("aria-checked", String(on)); ctx.update({ [k]: on } as Partial<Settings>); if (k === "agentScan") setScanning(on); if (k === "autoUpdate") bridge.setAutoUpdate(on); if (k === "screenshotCopy") bridge.setScreenshotCopy(on); return; }
      const pk = t.closest<HTMLElement>("[data-pack]");
      if (pk) { const p = packById(pk.dataset.pack!); if (p) { applyPack(ctx, p); ctx.haptic("snap"); ctx.toast(`${p.name} pack`); draw(); } return; }
      if (t.closest("[data-undopack]")) { if (undoPack(ctx)) { ctx.toast("Pack undone"); draw(); } return; }
      const th = t.closest<HTMLElement>("button[data-theme]"); // not the <html data-theme> ancestor: it made every other click reset the look
      if (th) { ctx.update(presetPatch(th.dataset.theme as Settings["theme"])); ctx.haptic("tick"); draw(); return; }
      const co = t.closest<HTMLElement>("[data-color]");
      if (co) { ctx.update({ glowColor: co.dataset.color! }); ctx.haptic("tick"); draw(); return; }
      const ac = t.closest<HTMLElement>("[data-accent]");
      if (ac) { ctx.update({ accent: ac.dataset.accent! }); ctx.haptic("tick"); draw(); return; }
      const pg = t.closest<HTMLElement>("[data-page]");
      if (pg) {
        const id = pg.dataset.page!, cur = ctx.settings.pages, on = cur.includes(id);
        if (on && cur.length === 1) { ctx.toast("Keep at least one tab"); return; }
        ctx.update({ pages: on ? cur.filter((x) => x !== id) : PAGES.map(([p]) => p).filter((p) => p === id || cur.includes(p)) }); ctx.haptic("snap"); draw(); return;
      }
      if (t.closest("[data-savekey]")) {
        const input = panel.querySelector<HTMLInputElement>("[data-key]")!;
        if (!input.value.trim()) return;
        bridge.voice.setKey(input.value).then((ok) => { input.value = ""; hasKey = ok; ctx.toast("Key saved"); draw(); }).catch((err) => ctx.toast(String(err)));
        return;
      }
      if (t.closest("[data-forgetkey]")) { bridge.voice.setKey("").then(() => { hasKey = false; ctx.toast("Key removed"); draw(); }); return; }
      if (t.closest("[data-clear]")) { clearClipboard(); ctx.toast("Cleared"); }
      else if (t.closest("[data-reset]")) { try { localStorage.removeItem(SETTINGS_KEY); } catch { /* ignore */ } location.reload(); }
      else if (t.closest("[data-check]")) {
        const note = panel.querySelector("[data-upnote]"); if (note) note.textContent = "Checking…";
        const say = (t: string) => { const n = panel.querySelector("[data-upnote]"); if (n) n.textContent = t; };
        bridge.checkUpdate().then((found) => { say(found ? "A new version is available." : "You are on the latest version."); if (found) window.dispatchEvent(new Event("isle:update-reshow")); }).catch(() => say("Could not check. Are you online?"));
      }
      else if (t.closest("[data-quit]")) bridge.quit();
    });
    // Drag a tab handle to reorder: the row follows the pointer, the others make room, the order is saved on release.
    panel.addEventListener("pointerdown", (e) => {
      const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-grip]"), list = panel.querySelector<HTMLElement>("[data-plist]");
      if (!grip || !list || e.button !== 0) return;
      e.preventDefault();
      const row = grip.closest<HTMLElement>(".prow")!, y0 = e.clientY; let shift = 0;
      grip.setPointerCapture(e.pointerId); row.classList.add("drag");
      const move = (ev: PointerEvent) => {
        const dy = ev.clientY - y0 - shift; row.style.transform = `translateY(${dy}px) scale(1.02)`;
        const rows = [...list.children] as HTMLElement[], me = rows.indexOf(row), r = row.getBoundingClientRect(), mid = r.top + r.height / 2;
        const up = rows[me - 1], dn = rows[me + 1];
        if (up) { const u = up.getBoundingClientRect(); if (mid < u.top + u.height / 2) { const h = u.height; list.insertBefore(row, up); shift -= h; row.style.transform = `translateY(${ev.clientY - y0 - shift}px) scale(1.02)`; ctx.haptic("tick"); } }
        else if (dn) { /* top row */ }
        if (dn) { const d = dn.getBoundingClientRect(); if (mid > d.top + d.height / 2) { const h = d.height; list.insertBefore(dn, row); shift += h; row.style.transform = `translateY(${ev.clientY - y0 - shift}px) scale(1.02)`; ctx.haptic("tick"); } }
      };
      const up = () => {
        grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up);
        const next = ([...list.children] as HTMLElement[]).map((n) => n.dataset.pid!);
        row.style.transform = ""; row.classList.remove("drag");
        if (next.join() !== ctx.settings.pages.join()) { ctx.update({ pages: next }); ctx.haptic("snap"); }
        draw();
      };
      grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
    });
    // Keep the island open while a field is being typed in or a key is being pasted.
    panel.addEventListener("focusin", (e) => { const f = e.target as HTMLElement; if (f.classList.contains("stext") && !f.dataset.held) { f.dataset.held = "1"; holdWhileTyping(f, ctx.hold); } });
    draw();
    const jump = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id && id !== group) { group = id; draw(); } };
    window.addEventListener(SETTINGS_GROUP_EVENT, jump);
    return () => window.removeEventListener(SETTINGS_GROUP_EVENT, jump);
  },
};
