import { bridge } from "../platform/bridge";
import { icons } from "../shell/icons";
import { PRESETS, presetPatch, SETTINGS_KEY, THEMES, type Settings } from "../shell/settings";
import { esc } from "../shell/ui";
import { clearClipboard } from "./clipboard";
import { setScanning } from "../widgets/agents/store";
import type { Page } from "./types";

type Row =
  | { k: keyof Settings; label: string; hint?: string; kind: "choice"; opts: [string, string][] }
  | { k: keyof Settings; label: string; hint?: string; kind: "range"; min: number; max: number; step: number; fmt?: (v: number) => string }
  | { k: keyof Settings; label: string; hint?: string; kind: "switch" }
  | { k: keyof Settings; label: string; hint?: string; kind: "swatch" }
  | { k: keyof Settings; label: string; hint?: string; kind: "theme" };

const ms = (v: number) => `${v} ms`;
const GROUPS: { id: string; name: string; icon: string; rows: Row[] }[] = [
  { id: "open", name: "Opening", icon: icons.expand, rows: [
    { k: "openOn", label: "Open with", kind: "choice", opts: [["hover+click", "Hover"], ["click", "Click"], ["hotkey", "Hotkey"]], hint: "Hotkey is Control+Option+Space (Mac)" },
    { k: "hoverInMs", label: "Open delay", kind: "range", min: 0, max: 800, step: 20, fmt: ms },
    { k: "hoverOutMs", label: "Close delay", kind: "range", min: 0, max: 1500, step: 50, fmt: ms },
    { k: "pinned", label: "Keep open", kind: "switch", hint: "Stays open until you unpin or press Esc" },
    { k: "idleState", label: "When idle", kind: "choice", opts: [["sliver", "Line"], ["activity", "Live only"], ["hidden", "Hidden"]], hint: "What shows when nothing is happening" },
  ] },
  { id: "look", name: "Theme", icon: icons.widgets, rows: [
    { k: "theme", label: "Theme", kind: "theme" },
    { k: "surface", label: "Surface", kind: "choice", opts: [["solid", "Solid"], ["glass", "Glass"]], hint: "Glass blurs what is behind the island (macOS)" },
    { k: "glassTint", label: "Glass tint", kind: "range", min: 0, max: 0.9, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
    { k: "accent", label: "Accent", kind: "swatch" },
    { k: "shadow", label: "Shadow", kind: "range", min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  ] },
  { id: "layout", name: "Layout", icon: icons.layout, rows: [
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
    { k: "openStyle", label: "Opening animation", kind: "choice", opts: [["grow", "Grow"], ["drop", "Drop"], ["fade", "Fade"], ["none", "None"]] },
    { k: "feel", label: "Spring feel", kind: "choice", opts: [["snappy", "Snappy"], ["balanced", "Balanced"], ["soft", "Soft"]] },
    { k: "speed", label: "Speed", kind: "range", min: 0.6, max: 1.6, step: 0.1, fmt: (v) => `${v.toFixed(1)}×` },
    { k: "bounce", label: "Bounce", kind: "range", min: 0, max: 0.3, step: 0.02, fmt: (v) => `${Math.round(v * 100)}%` },
    { k: "blur", label: "Blur", kind: "range", min: 0, max: 16, step: 1, fmt: (v) => `${v} pt`, hint: "Softens pages as they change" },
  ] },
  { id: "music", name: "Music", icon: icons.music, rows: [
    { k: "musicActivity", label: "While music plays", kind: "choice", opts: [["keep", "Keep showing"], ["brief", "Show briefly"], ["off", "Don't show"]], hint: "Cover and bars beside the camera when the island is closed" },
    { k: "musicBars", label: "Bars follow the beat", kind: "switch", hint: "On a Mac the bars react to the song itself (needs audio permission). Elsewhere they sway" },
    { k: "homeSlot", label: "Home side panel", kind: "choice", opts: [["system", "System"], ["clock", "Clock"], ["agents", "Agents"], ["focus", "Focus"], ["tasks", "Tasks"], ["notes", "Notes"], ["none", "None"]], hint: "What sits beside the player. Right-click Home to drag one in. With None, lyrics use the space" },
    { k: "lyrics", label: "Lyrics", kind: "choice", opts: [["off", "Off"], ["ask", "Ask"], ["on", "On"]], hint: "Looks the song up on lrclib.net (sends title and artist). Ask checks once" },
  ] },
  { id: "agents", name: "Agents", icon: icons.agents, rows: [
    { k: "agentScan", label: "Detect running agents", kind: "switch", hint: "Claude Code, Codex, Gemini CLI, opencode and more show up by themselves. Only the process list is read" },
    { k: "agentsPill", label: "Show in the closed island", kind: "switch", hint: "A dot and count beside the camera while an agent works" },
    { k: "timerPill", label: "Show timer in the closed island", kind: "switch", hint: "The countdown stays visible while it runs" },
  ] },
  { id: "feel", name: "Feedback", icon: icons.feel, rows: [
    { k: "haptics", label: "Trackpad haptics", kind: "switch", hint: "A small tap when the island opens or an alarm rings. Never on clicks" },
    { k: "reduceMotion", label: "Reduce motion", kind: "choice", opts: [["system", "System"], ["on", "On"], ["off", "Off"]] },
    { k: "intro", label: "Intro animation", kind: "choice", opts: [["first-run", "First run"], ["always", "Always"], ["never", "Never"]] },
  ] },
  { id: "clip", name: "Clipboard", icon: icons.clipboard, rows: [
    { k: "clipboardMax", label: "Items kept", kind: "range", min: 10, max: 300, step: 10 },
    { k: "clipboardKeepHours", label: "Keep for", kind: "range", min: 0, max: 720, step: 24, fmt: (v) => (v === 0 ? "Until quit" : v < 48 ? `${v} h` : `${Math.round(v / 24)} days`) },
  ] },
];
const SWATCHES = ["#0A84FF", "#30D158", "#FF9F0A", "#FF453A", "#BF5AF2", "#F5F5F7"];
const PAGES: [string, string][] = [["home", "Home"], ["clipboard", "Clipboard"], ["shelf", "Shelf"], ["drop", "Drop"], ["timer", "Timer"], ["agents", "Agents"], ["widgets", "Widgets"]];
let lastGroup = "open";

export const settingsPage: Page = {
  id: "settings", name: "Settings", icon: "gear", width: 520,
  mount(el, ctx) {
    let group = lastGroup, hasHaptics = false;
    const s = ctx.settings as unknown as Record<string, unknown>;
    el.innerHTML = `<div class="settings"><nav class="snav" data-nav></nav><div class="spanel" data-panel></div></div>`;
    const nav = el.querySelector<HTMLElement>("[data-nav]")!, panel = el.querySelector<HTMLElement>("[data-panel]")!;
    const all = [...GROUPS.map((g) => ({ id: g.id, name: g.name, icon: g.icon })), { id: "tabs", name: "Tabs", icon: icons.home }, { id: "about", name: "About", icon: icons.gear }];

    const ctl = (r: Row) => {
      const v = s[r.k as string];
      if (r.kind === "choice") return `<div class="seg sm plain" data-choice="${r.k}">${r.opts.map(([val, n]) => `<button type="button" data-v="${val}" aria-selected="${val === v}">${n}</button>`).join("")}</div>`;
      if (r.kind === "range") return `<input type="range" data-range="${r.k}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}" style="--v:${((Number(v) - r.min) / (r.max - r.min)) * 100}%"><span class="tnum" data-out="${r.k}">${r.fmt ? r.fmt(Number(v)) : v}</span>`;
      if (r.kind === "switch") return `<button class="sw" role="switch" data-sw="${r.k}" aria-checked="${!!v}" aria-label="${esc(r.label)}"></button>`;
      if (r.kind === "theme") return `<div class="themes">${THEMES.map((t) => { const P = PRESETS[t.id]; return `<button class="theme${P.surface === "glass" ? " glassy" : ""}" data-theme="${t.id}" role="radio" aria-checked="${v === t.id}" style="--tb:${P.bgColor};--ti:${P.ink};--ta:${P.accent};--tl:${P.live};--tr:${Math.round(14 * P.roundness)}px;--tf:${P.face === "pixel" ? "Pixelify Sans" : P.face === "mono" ? "ui-monospace, Menlo, monospace" : "inherit"}" title="${t.name}"><em class="mini"><u></u><u></u><u></u><s></s><s></s><s></s><s></s><i></i></em><b>${t.name}</b><span>Aa ${P.surface === "glass" ? "glass" : P.face === "pixel" ? "pixel" : P.face === "mono" ? "mono" : "solid"}</span></button>`; }).join("")}</div>`;
      return `<div class="swatches">${SWATCHES.map((c) => `<button class="swatch" data-accent="${c}" style="--c:${c}" role="radio" aria-checked="${String(v).toLowerCase() === c.toLowerCase()}" aria-label="${c}"></button>`).join("")}</div>`;
    };
    const rowHtml = (r: Row) => r.kind === "theme" ? `<div class="srow col"><div class="what"><b>${r.label}</b></div><div class="val">${ctl(r)}</div></div>` : `<div class="srow"><div class="what"><b>${r.label}</b>${r.hint ? `<span>${r.hint}</span>` : ""}</div><div class="val">${ctl(r)}</div></div>`;

    const draw = () => {
      lastGroup = group;
      nav.innerHTML = all.map((g) => `<button data-g="${g.id}" title="${g.name}" aria-label="${g.name}" aria-selected="${g.id === group}">${g.icon}<span>${g.name}</span></button>`).join("");
      const g = GROUPS.find((x) => x.id === group);
      if (g) {
        const rows = g.rows.filter((r) => r.k !== "haptics" || hasHaptics);
        panel.innerHTML = rows.map(rowHtml).join("") + (g.id === "clip" ? `<div class="srow"><div class="what"><b>History</b></div><div class="val"><button class="chip sm warn" data-clear>Clear clipboard history</button></div></div>` : "");
      } else if (group === "tabs") {
        const on = ctx.settings.pages;
        panel.innerHTML = PAGES.map(([id, name]) => `<div class="srow"><div class="what"><b>${name}</b></div><div class="val pagerow">
          <button class="ibtn" data-move="${id}:-1" aria-label="Move ${name} left" ${on.indexOf(id) <= 0 ? "disabled style=\"opacity:.25\"" : ""}>${icons.prev}</button>
          <button class="ibtn" data-move="${id}:1" aria-label="Move ${name} right" ${on.indexOf(id) < 0 || on.indexOf(id) === on.length - 1 ? "disabled style=\"opacity:.25\"" : ""}>${icons.next}</button>
          <button class="sw" role="switch" data-page="${id}" aria-checked="${on.includes(id)}" aria-label="Show ${name}"></button></div></div>`).join("");
      } else {
        panel.innerHTML = `<div class="about"><h2>Isle</h2><span class="dim">A notch for your desktop. Click the line at the top of the screen, or hover it.<br>Right-click the island for these settings. Esc closes it.</span>
          <div class="chips"><button class="chip" data-reset>Reset settings</button><button class="chip warn" data-quit>${icons.power}Quit Isle</button></div></div>`;
      }
    };
    bridge.capabilities().then((c) => { hasHaptics = c.haptics; draw(); }).catch(() => {});

    nav.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-g]"); if (b) { group = b.dataset.g!; ctx.haptic("tick"); draw(); } });
    panel.addEventListener("input", (e) => {
      const t = e.target as HTMLInputElement; const k = t.dataset.range; if (!k) return;
      const r = GROUPS.flatMap((g) => g.rows).find((x) => x.k === k) as Extract<Row, { kind: "range" }>;
      const val = Number(t.value); t.style.setProperty("--v", `${((val - r.min) / (r.max - r.min)) * 100}%`);
      panel.querySelector(`[data-out="${k}"]`)!.textContent = r.fmt ? r.fmt(val) : String(val);
      ctx.update({ [k]: val } as Partial<Settings>);
    });
    panel.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const ch = t.closest<HTMLElement>("[data-v]");
      if (ch) { const k = (ch.parentElement as HTMLElement).dataset.choice!; ctx.update({ [k]: ch.dataset.v } as Partial<Settings>); ctx.haptic("tick"); draw(); return; }
      const sw = t.closest<HTMLElement>("[data-sw]");
      if (sw) { const k = sw.dataset.sw!, on = sw.getAttribute("aria-checked") !== "true"; sw.setAttribute("aria-checked", String(on)); ctx.update({ [k]: on } as Partial<Settings>); if (k === "agentScan") setScanning(on); return; }
      const th = t.closest<HTMLElement>("[data-theme]");
      if (th) { ctx.update(presetPatch(th.dataset.theme as Settings["theme"])); ctx.haptic("tick"); draw(); return; }
      const ac = t.closest<HTMLElement>("[data-accent]");
      if (ac) { ctx.update({ accent: ac.dataset.accent! }); ctx.haptic("tick"); draw(); return; }
      const pg = t.closest<HTMLElement>("[data-page]");
      if (pg) {
        const id = pg.dataset.page!, cur = ctx.settings.pages, on = cur.includes(id);
        if (on && cur.length === 1) { ctx.toast("Keep at least one tab"); return; }
        ctx.update({ pages: on ? cur.filter((x) => x !== id) : PAGES.map(([p]) => p).filter((p) => p === id || cur.includes(p)) }); ctx.haptic("snap"); draw(); return;
      }
      const mv = t.closest<HTMLElement>("[data-move]");
      if (mv) {
        const [id, d] = mv.dataset.move!.split(":") as [string, string], cur = [...ctx.settings.pages], i = cur.indexOf(id), j = i + Number(d);
        if (i >= 0 && j >= 0 && j < cur.length) { [cur[i], cur[j]] = [cur[j]!, cur[i]!]; ctx.update({ pages: cur }); ctx.haptic("tick"); draw(); }
        return;
      }
      if (t.closest("[data-clear]")) { clearClipboard(); ctx.toast("Cleared"); }
      else if (t.closest("[data-reset]")) { try { localStorage.removeItem(SETTINGS_KEY); } catch { /* ignore */ } location.reload(); }
      else if (t.closest("[data-quit]")) bridge.quit();
    });
    draw();
    return () => {};
  },
};
