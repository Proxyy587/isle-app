import { bridge, type Display } from "../platform/bridge";
import { icons } from "../shell/icons";
import { PALETTES, glowColours, parseMix, ring } from "../shell/glow";
import { DEFAULTS, PRESETS, presetPatch, SETTINGS_KEY, THEMES, type Settings } from "../shell/settings";
import { POINTERS, pointerFill, pointerSvg } from "../hand/pointers";
import { esc, holdWhileTyping } from "../shell/ui";
import { keyOwner, modelsHtml } from "./models";
import { drop, keep, LONG, memos, MOST } from "../voice/memory";
import { waits } from "../voice/session";
import type { Access, Provider, SpeechSupport, UsedBook } from "../platform/assist";
import { micFix, type MicPage } from "../voice/micfix";
import { tokens } from "../widgets/agents/tokenstore";
import { historyHtml, usageHtml, type Span } from "./usage";
import { clearDiary, diary } from "../voice/diary";
import { describe, dropRoutine, keepRoutine, LONG_NAME, LONG_WORDS, MOST_ROUTINES, routines } from "../voice/routines";
import { voiceMark } from "../shell/voicemark";
import type { EarState } from "../platform/assist";
import { FIRST_MB, MORE_MB, NATURAL, PREFIX, type NaturalState } from "../platform/natural";
import { packById } from "../shell/packs";
import { applyPack, canUndoPack, packCards, undoPack } from "./packs";
import { clearClipboard } from "./clipboard";
import { linksHtml } from "./links";
import { refreshLinks } from "../voice/links";
import type { Connection } from "../platform/links";
import { copyHookSetup, copyToolSetup, testHook, type Setup } from "./agents";
import { glyph } from "../shell/glyphs";
import { MAX_SCREENS, PLAYER_PAGE, addScreen, defaultScreens, moveScreen, opensAt, patchScreen, removeScreen, type Screen } from "../shell/screens";
import { screens } from "../shell/screenstore";
import { setScanning } from "../widgets/agents/store";
import { KINDS } from "./feedback-model";
import { feedbackAbout } from "./feedback";
import { GROUPS, findRows, rowsOf, type Card, type Group, type Row } from "./settings-rows";
import type { Page } from "./types";
export { settingSpecs, settingsIndex } from "./settings-rows";

/** A mouse with its right button lit. */
const MOUSE = '<svg class="rcm" viewBox="0 0 24 24" aria-hidden="true"><path class="on" d="M12 3h1a5 5 0 0 1 5 5v2h-6Z"/><rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v7M6 10h12"/></svg>';
/** Rows only a Mac can keep to. */
const MAC_ONLY = new Set<string>(["volumeGlance", "brightnessGlance", "powerGlance", "deviceGlance", "calendarGlance", "calendarLead", "notchW", "notchH", "hideFull", "shotCorner"]);
/** The usual places, then each screen by name when there is more than one. A chosen screen that is unplugged stays in the list. */
const displayOpts = (opts: readonly (readonly [string, string])[], now: string, here: Display[]) => {
  const l = opts.filter(([k]) => k !== "builtin" || now === k || here.some((d) => d.builtin)), more = here.length > 1 ? here.map((d) => [d.id, d.name] as const) : [];
  return [...l, ...more, ...(l.some(([k]) => k === now) || more.some(([k]) => k === now) ? [] : [[now, "Unplugged screen"] as const])];
};
const SWATCHES = ["#0A84FF", "#30D158", "#FF9F0A", "#FF453A", "#BF5AF2", "#F5F5F7"];
const HELLO = "Hi, I am Isle. Tell me what you need, and I will take care of it.";
let lastGroup = "voice";
/** A natural voice on its way. Goes on when Settings are closed. */
let getting: { id: string; part: number } | null = null;
/** The better ear on its way, the same. */
let earing: { part: number } | null = null;
/** The layout before the last delete or restore made here, for one Undo. */
let undoScreens: Screen[] | null = null;
export const SETTINGS_GROUP_EVENT = "isle:settings-group";
/** Jump Settings to a group (works while the page is already open). */
export function showSettingsGroup(id: string) { lastGroup = id; window.dispatchEvent(new CustomEvent(SETTINGS_GROUP_EVENT, { detail: id })); }
/** What "Reset" on a page took away, for one Undo. */
let undoReset: { id: string; was: Partial<Settings> } | null = null;
export const settingsPage: Page = {
  id: "settings", name: "Settings", icon: "gear", width: 640,
  mount(el, ctx) {
    let entry = 0, allHistory = false, ear: EarState = { can: false, ready: false, bytes: 0 };
    let group = lastGroup, hasHaptics = false, hasHotkey = true, hasTaskbar = false, hasNotices = false, hasShots = false, isMac = false, screensHere: Display[] = [], version = "", brains: Provider[] | null = null, access: Access = { touch: true, see: true, reopen: false }, book: UsedBook | null = null, span: Span = "30", saying = "", own: NaturalState = { ready: false, have: [], bytes: 0 }, open = "", moreModels = false, typing: "" | "voiceFastModel" | "voiceNormalModel" = "", query = "";
    const s = ctx.settings as unknown as Record<string, unknown>;
    el.innerHTML = `<div class="settings"><div class="sside"><label class="sfind">${glyph("search")}<input data-find placeholder="Search" aria-label="Search settings" spellcheck="false" autocomplete="off"></label><nav class="snav" data-nav></nav><div class="snav sfoot" data-foot><button type="button" data-customise title="Right-clicking the island does the same"><i class="sni" style="--tint:#8E8E93">${glyph("layout")}</i><span>Customise</span></button></div></div><div class="spanel" data-panel></div></div>`;
    el.addEventListener("click", (e) => { if ((e.target as Element).closest("[data-customise]")) ctx.edit(); else if ((e.target as Element).closest("[data-feedback]")) { feedbackAbout((e.target as Element).closest<HTMLElement>("[data-feedback]")!.dataset.feedback!); ctx.goto("feedback"); } else if ((e.target as Element).closest("[data-news]")) ctx.goto("news"); });
    const side = el.querySelector<HTMLElement>(".sside")!, foot = side.querySelector<HTMLElement>("[data-foot]")!, nav = el.querySelector<HTMLElement>("[data-nav]")!, panel = el.querySelector<HTMLElement>("[data-panel]")!;
    const find = el.querySelector<HTMLInputElement>("[data-find]")!, st = ctx.settings;

    const mix = () => { const m = parseMix(st.glowMix); return m.length ? m : [...PALETTES.spectrum.c].slice(0, 3); };
    const ctl = (r: Row) => {
      const v = s[r.k as string];
      if (r.kind === "choice") return `<div class="seg sm plain" data-choice="${r.k}">${(r.k === "display" ? displayOpts(r.opts, String(v), screensHere) : r.opts).filter(([val]) => val !== "hotkey" || hasHotkey || v === "hotkey").map(([val, n]) => `<button type="button" data-v="${esc(val)}" aria-selected="${val === v}">${esc(n)}</button>`).join("")}</div>`;
      if (r.kind === "range") return `<input type="range" data-range="${r.k}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}" style="--v:${((Number(v) - r.min) / (r.max - r.min)) * 100}%"><span class="tnum" data-out="${r.k}">${r.fmt ? r.fmt(Number(v)) : v}</span>`;
      if (r.kind === "switch") return `<button class="sw" role="switch" data-sw="${r.k}" aria-checked="${!!v}" aria-label="${esc(r.label)}"></button>`;
      if (r.kind === "theme") return `<div class="themes">${THEMES.map((t) => { const P = PRESETS[t.id]; return `<button class="theme${P.surface === "glass" ? " glassy" : ""}" data-theme="${t.id}" role="radio" aria-checked="${v === t.id}" style="--tb:${P.bgColor};--ti:${P.ink};--ta:${P.accent};--tl:${P.live};--tr:${Math.round(14 * P.roundness)}px;--tf:${P.face === "pixel" ? "Pixelify Sans" : P.face === "mono" ? "ui-monospace, Menlo, monospace" : "inherit"}" title="${t.name}"><em class="mini"><u></u><u></u><u></u><s></s><s></s><s></s><s></s><i></i></em><b>${t.name}</b><span>Aa ${P.surface === "glass" ? "glass" : P.face === "pixel" ? "pixel" : P.face === "mono" ? "mono" : t.id === "harbour" ? "sky" : "solid"}</span></button>`; }).join("")}</div>`;
      if (r.kind === "color") { const cur = String(v ?? ""), own = !!cur && !SWATCHES.some((c) => c.toLowerCase() === cur.toLowerCase()); return `<div class="swatches dots">${SWATCHES.map((c) => `<button class="swatch" data-color="${c}" style="--c:${c}" role="radio" aria-checked="${cur.toLowerCase() === c.toLowerCase()}" aria-label="${c}"></button>`).join("")}<label class="swatch pick${own ? "" : " off"}" style="--c:${own ? cur : "#0A84FF"}" aria-label="Custom colour" title="Custom colour"><input type="color" data-colorpick value="${own ? cur : "#0A84FF"}"></label></div>`; }
      if (r.kind === "palette") return `<div class="pals" role="radiogroup" aria-label="Palette">${[...Object.entries(PALETTES).map(([id, p]) => [id, p.name]), ["accent", "Accent"], ["mix", "Custom"]].map(([id, n]) => `<button class="pal" data-pal="${id}" role="radio" aria-checked="${!st.glowColor && v === id}"><i style="background:${ring(glowColours({ glowColor: "", glowPalette: id as Settings["glowPalette"], glowMix: st.glowMix, accent: st.accent }))}"></i><span>${n}</span></button>`).join("")}</div>`;
      if (r.kind === "pointer") return `<div class="ptrs" role="radiogroup" aria-label="Pointer">${POINTERS.map(([id, n]) => `<button class="ptr" data-pointer="${id}" role="radio" aria-checked="${v === id}"><i>${pointerSvg(id, pointerFill(st.voicePointerColour, st.accent))}</i><span>${n}</span></button>`).join("")}</div>`;
      if (r.kind === "mix") { const m = mix(); return `<div class="swatches dots mix">${m.map((c, i) => `<label class="swatch" style="--c:${c}" title="Change this colour" aria-label="Colour ${i + 1}"><input type="color" data-mix="${i}" value="${c}"></label>`).join("")}${m.length < 6 ? `<button class="swatch add" data-mixadd aria-label="Add a colour" title="Add a colour">+</button>` : ""}${m.length > 1 ? `<button class="swatch add" data-mixless aria-label="Remove the last colour" title="Remove the last colour">−</button>` : ""}</div>`; }
      if (r.kind === "text") return `<input class="stext" data-text="${r.k}" value="${esc(String(v ?? ""))}" placeholder="${esc(r.ph)}" maxlength="400" spellcheck="false" autocomplete="off">`;
      if (r.kind === "access" || r.kind === "talk" || r.kind === "ahead" || r.kind === "memory") return `<button class="sw" role="switch" data-sw="${r.k}" aria-checked="${!!v}" aria-label="${esc(r.label)}"></button>`;
      if (r.kind === "packs") return "";
      if (r.kind === "page") { const at = opensAt(screens.all(), String(v ?? "")) ?? "", opt = (id: string, n: string) => `<option value="${esc(id)}"${id === at ? " selected" : ""}>${esc(n)}</option>`;
        return `<select class="msel fit" data-openat="${r.k}" aria-label="${esc(r.label)}">${opt("", "Last used")}<optgroup label="Your screens">${screens.visible().map((x) => opt(x.id, x.name)).join("")}</optgroup><optgroup label="Only one widget">${opt(PLAYER_PAGE, "Now playing")}</optgroup></select>`; }
      const custom = !SWATCHES.some((c) => c.toLowerCase() === String(v).toLowerCase());
      return `<div class="swatches dots" role="radiogroup" aria-label="Accent">${SWATCHES.map((c) => `<button class="swatch" data-accent="${c}" style="--c:${c}" role="radio" aria-checked="${String(v).toLowerCase() === c.toLowerCase()}" aria-label="${c}"></button>`).join("")}<label class="swatch pick${custom ? "" : " off"}" style="--c:${/^#[0-9a-f]{6}$/i.test(String(v)) ? v : "#0A84FF"}" aria-label="Custom accent" title="Custom colour"><input type="color" data-accentpick value="${/^#[0-9a-f]{6}$/i.test(String(v)) ? v : "#0A84FF"}"></label></div>`;
    };
    const mac = /mac/i.test(navigator.platform), linux = /linux/i.test(navigator.platform), TICK = '<svg viewBox="0 0 12 12"><path d="M2.5 6.3 5 8.8 9.5 3.6"/></svg>';
    /** The switch, the two keys, and whatever is still missing, one button each. */
    const talkHtml = (r: Row) => {
      const keys = (k: string, what: string) => `<div>${(mac ? ["⌃", "⌥", k] : ["Ctrl", "Alt", k]).map((x) => `<kbd>${x}</kbd>`).join("")}<span>${what}</span></div>`;
      const top = `<div class="srow"><div class="what"><b>${esc(r.label)}</b><span>${esc(r.hint ?? "")}</span></div><div class="val">${ctl(r)}</div></div>`; if (!st.voice) return top;
      const need = (name: string, why: string, button: string) => `<div class="pmt"><i></i><div><b>${name}</b><span>${why}</span></div>${button}</div>`;
      const brain = brains && !brains.some((b) => b.id === st.voiceBrain && b.ready) && st.voiceBrain !== "none" ? need("AI model", brains.some((b) => b.ready) ? "Pick the one Isle may use" : "Sign in to Claude Code, or add another one", `<button class="chip sm pri" data-tomodel>Choose…</button>`) : "";
      const allow = !st.voiceScreen ? "" : access.reopen ? need("One more step", "macOS counts what you allowed once Isle has opened again", `<button class="chip sm pri" data-reopen>Reopen</button>`)
        : `${access.touch ? "" : need("Accessibility", "To click and type for you", `<button class="chip sm pri" data-access>Allow…</button>`)}${access.see ? "" : need("Screen Recording", "To see the app it works in", `<button class="chip sm pri" data-sight>Allow…</button>`)}`;
      // It hears already, only not as well as it could: an offer, not something that is missing.
      const fix = ears && micFix(ears.hint), works = ears?.permission === "granted" && fix?.page === "speech";
      const mic = fix && !works ? need("Microphone", esc(ears!.hint), `<button class="chip sm pri" data-micfix="${fix.page}">${fix.button}</button>`) : "";
      const more = works ? `<div class="srow permit col"><div class="val"><div class="pmt"><div><b>Hear better, if you like</b><span>It works offline now. Windows’ online speech is better, and sends your voice to Microsoft</span></div><button class="chip sm" data-micfix="speech">${fix!.button}</button></div></div></div>` : "";
      const left = mic + brain + allow; const how = linux ? `<p class="vready">Isle’s menu in the tray has “Tell Isle what to do” and the microphone. For keys of your own, make shortcuts in your system’s keyboard settings that run <code>isle --isle-voice talk</code>, <code>dictate</code> or <code>mute</code></p>`
        : `<div class="vkeys">${keys("V", "Hold and ask. Tap for a conversation")}${keys("D", "Hold or tap, and it types while you speak")}${keys("M", "Microphone off, and on again")}</div>`;
      return `${top}${how}${more}${left ? `<div class="srow permit col"><div class="val">${left}</div></div>` : brains ? `<p class="vready"><i>${TICK}</i>Ready. Try “what is on my screen?”</p>` : ""}`;
    };
    const addRoutine = () => { const [n, w] = ["name", "words"].map((x) => panel.querySelector<HTMLInputElement>(`[data-routine="${x}"]`)); if (!n?.value.trim()) return n?.focus(); if (!w?.value.trim()) return w?.focus(); if (keepRoutine({ name: n.value, words: w.value })) { (document.activeElement as HTMLElement | null)?.blur(); n.value = w.value = ""; draw(); } };
    /** Connections (MCP): what is kept, whether one is being added, and the one whose removal was pressed once. */
    let links: Connection[] = [], adding = false, dropping = "";
    const shown = () => panel.isConnected && group === "links" && !query.trim();
    const connections = async () => { links = await bridge.assist.links.all().catch(() => links); void refreshLinks(bridge.assist.links); if (shown()) { const i = panel.querySelector<HTMLInputElement>("[data-link]"), was = i?.value ?? "", in_ = !!i && document.activeElement === i; draw(); const now = panel.querySelector<HTMLInputElement>("[data-link]"); if (now && was) now.value = was; if (in_) now?.focus(); } };
    const addLink = async () => {
      const i = panel.querySelector<HTMLInputElement>("[data-link]"); if (!i || adding) return; const t = i.value.trim(); if (!t) return i.focus(); adding = true; i.blur(); i.value = ""; draw();
      try { const got = await bridge.assist.links.add(t); adding = false; await connections(); const bad = links.find((l) => got.includes(l.name) && l.error); ctx.toast(bad ? bad.error : `${got.join(" and ")} connected`); }
      catch (e) { adding = false; ctx.toast(String(e)); if (shown()) { draw(); const n = panel.querySelector<HTMLInputElement>("[data-link]"); if (n) n.value = t; } }
    };
    const addMemo = () => { const i = panel.querySelector<HTMLInputElement>("[data-memo]"); if (!i?.value.trim()) return i?.focus(); if (keep(i.value)) { i.blur(); i.value = ""; draw(); } };
    /** What cannot be undone asks once more, in place. True on the second press. */
    const sure = (b: HTMLElement, ask: string) => { if (b.dataset.sure) return true; const was = b.textContent; b.dataset.sure = "1"; b.textContent = ask; setTimeout(() => { delete b.dataset.sure; b.textContent = was; }, 4000); return false; };
    /** The five voices, each to be heard with one press. Before the first one is here: how to get it. */
    const voiceHtml = () => {
      const now = NATURAL.find(([id]) => st.voiceVoice === PREFIX + id)?.[0] ?? NATURAL.find(([v]) => own.have.includes(v))?.[0] ?? "";
      const bar = (part: number) => `<span class="vbar" role="progressbar" aria-valuenow="${Math.round(part * 100)}"><i style="width:${(part * 100).toFixed(1)}%"></i></span>`;
      if (!own.ready) return `<div class="srow"><div class="what"><b>${getting ? "Getting the voice" : "Natural voice"}</b>${getting ? bar(getting.part) : `<span>Sounds like a person and needs no internet. In English. ${FIRST_MB} MB from Hugging Face, once. Until then your computer's own voice speaks</span>`}</div><div class="val">${getting ? `<button class="chip sm" data-stopvoice>Stop</button>` : `<button class="chip sm pri" data-getvoice="${NATURAL[0]![0]}">Get it</button>`}</div></div>`;
      return `<div class="srow col"><div class="val"><div class="vcs" role="radiogroup" aria-label="Voice">${NATURAL.map(([id, n]) => `<button class="vc" data-vc="${id}" role="radio" aria-checked="${now === id}"${getting ? " disabled" : ""}><i>${voiceMark(saying === id ? "talk" : "rest")}</i><b>${n}</b>${getting?.id === id ? bar(getting.part) : own.have.includes(id) ? "" : `<span>${MORE_MB} MB</span>`}</button>`).join("")}</div></div><div class="what"><span>Made on this computer, in English. Other languages use your computer's own voice. <button class="lnk" data-dropvoice>Remove these voices</button></span></div></div>`;
    };
    /** The speech model: how to get it, how far it is, that it is there. Nothing where it cannot run. */
    const earHtml = () => {
      if (!ear.can) return ""; const mb = Math.round(ear.bytes / 1e6), part = earing?.part ?? 0, sub = earing ? (part >= 1 ? `<span data-earsay>Getting it ready for this Mac. This takes a moment, once</span>` : `<span class="vbar" data-earbar role="progressbar" aria-valuenow="${Math.round(part * 100)}"><i style="width:${(part * 100).toFixed(1)}%"></i></span>`)
        : `<span>${ear.ready ? "An open speech model listens on this Mac. No internet, no tokens" : `A free, open speech model for dictation and requests. Hears accents and noisy rooms better, on this Mac, with no tokens. ${mb} MB from Hugging Face, once`}</span>`;
      return `<div class="srow"><div class="what"><b>Better hearing</b>${sub}</div><div class="val">${earing ? (part >= 1 ? "" : `<button class="chip sm" data-stopear>Stop</button>`) : ear.ready ? `<button class="chip sm" data-dropear>Remove</button>` : `<button class="chip sm pri" data-getear>Get it</button>`}</div></div>`;
    };
    const getEar = async () => {
      if (earing) return; earing = { part: 0 }; draw();
      try {
        await bridge.assist.ear.get((part) => { if (!earing) return; const was = earing.part; earing.part = part; if (part >= 1 && was < 1) { if (panel.isConnected && group === "voice") draw(); return; } const b = panel.querySelector<HTMLElement>("[data-earbar]"); if (b) { b.setAttribute("aria-valuenow", String(Math.round(part * 100))); b.firstElementChild!.setAttribute("style", `width:${(part * 100).toFixed(1)}%`); } });
        ctx.toast("Isle hears better now");
      } catch (e) { if (String(e) !== "Stopped") ctx.toast(String(e)); }
      earing = null; ear = await bridge.assist.ear.state().catch(() => ear); if (panel.isConnected && group === "voice") draw();
    };
    /** Says hello with a voice, and its bars move meanwhile. */
    const hello = async (id: string) => { saying = id; if (group === "voice") draw(); bridge.assist.say(HELLO, PREFIX + id); do await new Promise((x) => setTimeout(x, 250)); while (saying === id && (await bridge.assist.saying().catch(() => false))); if (saying === id) { saying = ""; if (panel.isConnected && group === "voice") draw(); } };
    /** Fetches a natural voice, shows how far it is, and says hello with it. */
    const getVoice = async (id: string) => {
      if (getting) return; const first = !own.ready; getting = { id, part: 0 }; draw(); let got = false;
      try {
        await bridge.assist.natural.get(id, (part) => { if (!getting) return; getting.part = part; const b = panel.querySelector<HTMLElement>(".vbar"); if (b) { b.setAttribute("aria-valuenow", String(Math.round(part * 100))); b.firstElementChild!.setAttribute("style", `width:${(part * 100).toFixed(1)}%`); } });
        ctx.update({ voiceVoice: PREFIX + id, ...(first ? { voiceSpeak: true } : {}) }); got = true;
      } catch (e) { if (String(e) !== "Stopped") ctx.toast(String(e)); }
      getting = null; own = await bridge.assist.natural.state().catch(() => own); if (panel.isConnected && group === "voice") draw(); if (got) void hello(id);
    };
    /** The models a person may already have, each with what it needs. The chosen one opens to show its two model names, or its key. */
    const brainHtml = (r: Row) => modelsHtml({ brains, current: st.voiceBrain, models: st, more: moreModels, open, typing }, r.hint ?? "");
    const rowHtml = (r: Row, away = false) => {
      const name = esc(away ? r.full ?? r.label : r.label), hint = r.hint ? `<span>${esc(r.hint)}</span>` : "", what = `<div class="what"><b>${name}</b>${hint}</div>`;
      if (away && ["packs", "brain", "theme"].includes(r.kind)) return `<div class="srow">${what}<div class="val"><button class="chip sm" data-goto="${GROUPS.find((g) => rowsOf(g).includes(r))!.id}">Open</button></div></div>`;
      if (r.kind === "brain") return brainHtml(r);
      if (r.kind === "talk" && !away) return talkHtml(r);
      if (r.kind === "voice") return voiceHtml();
      if (r.kind === "ear") return earHtml();
      if (r.kind === "ahead") { // how long it really takes here, once there is something to go by
        const w = waits().slice(-12).map((x) => x.ms).sort((a, b) => a - b), mid = w[Math.floor(w.length / 2)] ?? 0;
        return `<div class="srow"><div class="what"><b>${name}</b>${hint}${w.length > 3 ? `<span>Lately it began to answer ${(mid / 1000).toFixed(1)} s after your last word</span>` : ""}</div><div class="val">${ctl(r)}</div></div>`;
      }
      if (r.kind === "memory" && !away) { const l = memos();
        return `<div class="srow">${what}<div class="val">${ctl(r)}</div></div>${!st.voiceRemember ? "" : `${l.map((m, i) => `<div class="srow memo"><div class="what"><b>${esc(m.text)}</b>${m.app ? `<span>Only in ${esc(m.app)}</span>` : ""}</div><div class="val"><button class="ibtn" data-dropmemo="${i}" aria-label="Forget this" title="Forget this">${glyph("trash")}</button></div></div>`).join("")}${l.length < MOST ? `<div class="srow memo"><div class="keyrow"><input class="stext" data-memo placeholder="${l.length ? "Something else to remember" : "I sign emails with Best, Sam"}" aria-label="Something to remember" maxlength="${LONG}" autocomplete="off"><button class="chip sm" data-addmemo>Add</button></div></div>` : ""}`}`; }
      if (r.kind === "routines") { const l = routines(); // what is in each is there to read, so nobody has to run it to find out
        return `<div class="srow">${what}</div>${away ? "" : `${l.map((x) => `<div class="srow memo"><div class="what"><b>${esc(x.name)}</b><span>${esc(describe(x).slice(0, 200))}</span></div><div class="val"><button class="ibtn" data-droproutine="${esc(x.name)}" aria-label="Remove ${esc(x.name)}" title="Remove">${glyph("trash")}</button></div></div>`).join("")}${l.length < MOST_ROUTINES ? `<div class="srow memo"><div class="keyrow rout"><input class="stext" data-routine="name" placeholder="Name" aria-label="Name of the routine" maxlength="${LONG_NAME}" autocomplete="off"><input class="stext" data-routine="words" placeholder="Open Mail and Slack, volume to 20" aria-label="What it does" maxlength="${LONG_WORDS}" autocomplete="off"><button class="chip sm" data-addroutine>Add</button></div></div>` : ""}`}`; }
      if (r.kind === "links") return `<div class="srow">${what}${away ? `<div class="val"><button class="chip sm" data-goto="links">Open</button></div>` : ""}</div>${away ? "" : linksHtml(links, adding, dropping)}`;
      if (r.kind === "packs") return `<div class="srow col bare"><div class="val">${packCards(st.pack)}</div><div class="what"><span>A pack replaces your screens. Undo brings them back</span></div>${canUndoPack() ? `<div class="val"><button class="chip sm" data-undopack>Undo last pack</button></div>` : ""}</div>`;
      if (r.kind === "theme") return `<div class="srow col bare"><div class="val">${ctl(r)}</div></div>`;
      if (r.kind === "palette" || r.kind === "pointer") return `<div class="srow col">${what}<div class="val">${ctl(r)}</div></div>`;
      return `<div class="srow">${what}<div class="val">${ctl(r)}</div></div>`;
    };
    const has = (r: Row) => (r.k !== "haptics" || hasHaptics) && (r.k !== "taskbarLyrics" || hasTaskbar) && (r.k !== "sysNotices" || hasNotices) && (r.k !== "screenshotCopy" || hasShots) && (isMac || !MAC_ONLY.has(r.k));
    const cardHtml = (c: Card, away = false) => {
      const rows = c.rows.filter((r) => has(r) && (away || !r.when || r.when(st))); if (!rows.length || (!away && c.when && !c.when(st))) return "";
      const plain = rows.every((r) => ["packs", "theme", "brain"].includes(r.kind));
      return `${c.title ? `<h4>${c.title}</h4>` : ""}<div class="scard${plain ? " plain" : ""}">${rows.map((r) => rowHtml(r, away)).join("")}</div>`;
    };
    /** How to get to the customise window, shown and said, with a button for whoever would rather press one. */
    const clickCard = () => `<div class="rcard"><div class="rcpic" aria-hidden="true"><i></i>${MOUSE}</div><div class="what"><b>Right-click the island to customise it</b><span>Anywhere on it, any time. Add, move and resize widgets, and make new screens</span></div><button class="chip sm pri" data-customise>Open</button></div>`;
    /** What a page has beside its settings. */
    const more = (id: string): string => {
      if (id === "usage") return usageHtml(book, span, diary()) + historyHtml(diary(), st.voiceDiary, entry, allHistory);
      if (id === "links") return st.agentTools ? `<div class="scard"><div class="srow"><div class="what"><b>Add it to your agent</b><span>Copies what to run or paste, once. New sessions then have Isle</span></div><div class="val"><button class="chip sm" data-copytool="claude">Claude Code</button><button class="chip sm" data-copytool="codex">Codex</button><button class="chip sm" data-copytool="json">Cursor</button></div></div></div>` : "";
      if (id === "agents") return `<h4>Questions</h4><div class="scard"><div class="srow"><div class="what"><b>Answer Claude Code from here</b><span>Copy the setup and paste it into ~/.claude/settings.json once. Isle never changes that file. Try it sends a pretend question</span></div><div class="val"><button class="chip sm" data-testhook>Try it</button><button class="chip sm" data-copyhook>Copy setup</button></div></div></div>`;
      if (id === "feedback") return `<div class="fbs">${KINDS.map(([k, , , title, text, icon]) => `<button type="button" class="fbs-c" data-feedback="${k}"><i>${glyph(icon)}</i><span><b>${title}</b><small>${text}</small></span><em>${glyph("right")}</em></button>`).join("")}</div><p class="fbs-n">Add up to four pictures, and an email if you want an answer. Nothing is sent before you press Send.</p>`;
      if (id === "clip") return `<div class="scard"><div class="srow"><div class="what"><b>History</b></div><div class="val"><button class="chip sm warn" data-clear>Clear clipboard history</button></div></div></div>`;
      if (id === "about") return `<div class="scard"><div class="srow"><div class="what"><b>Isle${version ? ` ${esc(version)}` : ""}</b><span data-upnote></span></div><div class="val"><button class="chip sm" data-news>What's new</button><button class="chip sm" data-check>Check for updates</button></div></div>
          <div class="srow"><div class="what"><b>Start over</b><span>Every setting back to how it came. Your screens stay</span></div><div class="val"><button class="chip sm" data-reset>Reset all settings</button></div></div>
          <div class="srow"><div class="what"><b>Quit Isle</b></div><div class="val"><button class="chip sm warn" data-quit>${icons.power}Quit</button></div></div></div>`;
      if (id === "tabs") {
        const list = screens.all(), GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';
        return `${clickCard()}<div class="scard plist" data-plist>${list.map((x) => { const n = esc(x.name); return `<div class="srow prow" data-pid="${x.id}"><span class="grip" data-grip role="button" tabindex="0" aria-label="Drag to move ${n}">${GRIP}</span><i class="pico">${glyph(x.icon)}</i><div class="what"><b>${n}</b></div><div class="val pagerow"><button class="chip sm" data-editscreen="${x.id}">Edit</button><button class="ibtn" data-rmscreen="${x.id}" aria-label="Delete ${n}" title="Delete">${glyph("trash")}</button><button class="sw" role="switch" data-page="${x.id}" aria-checked="${!x.hidden}" aria-label="Show ${n}"></button></div></div>`; }).join("")}</div><div class="scard">          <div class="srow"><div class="what"><b>${list.length} of ${MAX_SCREENS} screens</b></div><div class="val">${undoScreens ? `<button class="chip sm" data-undoscreens>Undo</button>` : ""}<button class="chip sm" data-restorescreens>Restore default</button><button class="chip sm" data-newscreen${list.length >= MAX_SCREENS ? " disabled" : ""}>Add a screen</button></div></div></div>`;
      }
      return "";
    };
    /** The values "Reset" would put back on this page, or null when it is as it came. */
    const fresh = (g: Group): Partial<Settings> | null => {
      if (g.id === "packs" || g.id === "tabs") return null;
      const d: Partial<Settings> = g.id === "look" ? { ...presetPatch(DEFAULTS.theme) } : {}, out = d as Record<string, unknown>;
      for (const r of rowsOf(g)) if (!["brain", "access", "voice", "talk", "memory", "routines", "links"].includes(r.kind) && !(r.k in d)) { out[r.k] = DEFAULTS[r.k]; if (r.kind === "range") for (const a of r.also ?? []) out[a] = DEFAULTS[a]; }
      for (const k of ["shareUsage", "countTokens", "autoUpdate"]) delete out[k];
      return Object.keys(out).some((k) => s[k] !== out[k]) ? d : null;
    };

    const draw = () => {
      const searching = !!query.trim(); lastGroup = group;
      const tab = (g: Group) => `<button data-g="${g.id}" class="${g.gap ? "gap" : ""}" aria-label="${g.name}" style="--tint:${g.tint}"><i class="sni">${glyph(g.icon)}</i><span>${g.name}</span></button>`;
      if (!nav.firstChild) { nav.innerHTML = GROUPS.filter((g) => !g.foot).map(tab).join(""); foot.insertAdjacentHTML("beforeend", GROUPS.filter((g) => g.foot).map(tab).join("")); }
      side.querySelectorAll<HTMLElement>("[data-g]").forEach((b) => b.setAttribute("aria-selected", String(!searching && b.dataset.g === group)));
      ctx.glowPreview?.(!searching && group === "glow");
      if (searching) {
        const got = findRows(query);
        panel.innerHTML = got.map((x) => (x.rows.length ? cardHtml({ title: x.group.name, rows: x.rows }, true) : `<h4>${x.group.name}</h4><div class="scard"><div class="srow"><div class="what"><b>${x.group.name}</b><span>${x.group.about}</span></div><div class="val"><button class="chip sm" data-goto="${x.group.id}">Open</button></div></div></div>`)).join("") || `<p class="snone">Nothing called “${esc(query.trim())}”</p>`;
        return;
      }
      const g = GROUPS.find((x) => x.id === group) ?? GROUPS[0]!, back = undoReset?.id === g.id;
      panel.innerHTML = `<header class="shd"><div><h3>${g.name}</h3><p>${g.about}</p></div>${back ? `<button class="chip sm" data-unreset>Undo reset</button>` : fresh(g) ? `<button class="chip sm" data-resetgroup>Reset</button>` : ""}</header>${g.id === "look" ? clickCard() : ""}${g.cards.map((c) => cardHtml(c)).join("")}${more(g.id)}`;
    };
    /** Opening asks several things at once. Their answers are drawn together, not each with a page of its own. */
    let due = 0; const later = () => { due ||= window.setTimeout(() => { due = 0; if (panel.isConnected) draw(); }, 16); };
    bridge.capabilities().then((c) => { hasHaptics = c.haptics; hasHotkey = !c.docked; hasTaskbar = c.taskbar; hasNotices = c.notifications; hasShots = c.screenshots; isMac = c.glyphs === "symbols" || !bridge.native; later(); if (isMac && bridge.native) void bridge.shotCorner().then((on) => { if (on !== ctx.settings.shotCorner) { ctx.update({ shotCorner: on }); later(); } }); }).catch(() => {});
    bridge.displays().then((l) => { screensHere = l; later(); }).catch(() => {});
    /** Only when the group is looked at: finding the tools and asking local servers is not free. */
    const look = (again = true): Promise<void> => { const found = bridge.assist.providers().then((p) => { brains = p; if (group === "voice") later(); if (again && p.some((x) => x.id === "opencode" && x.ready && !x.models.length)) setTimeout(() => { if (group === "voice" && panel.isConnected) void look(false); }, 2500); }).catch(() => { brains = []; later(); }); void permits(); void bridge.assist.ear.state().then((e) => { ear = e; if (group === "voice" && panel.isConnected) later(); }).catch(() => {}); void bridge.assist.natural.state().then((n) => { own = n; if (group === "voice") later(); }).catch(() => {}); return found; };
    /** While something is missing it is looked at again and again, so the page follows the switch in System Settings. */
    let permitT = 0, ears: SpeechSupport | null = null;
    const permits = async () => { clearTimeout(permitT); const [a, e] = await Promise.all([bridge.assist.access().catch(() => null), bridge.assist.speechSupport().catch(() => null)]); if (!panel.isConnected) return;
      const heard = !!e && (e.hint !== ears?.hint || e.permission !== ears?.permission); if (e) ears = e; if (heard && group === "voice" && !panel.contains(document.activeElement?.closest("input[type=text], .stext, select") ?? null)) draw(); if (a && (a.touch !== access.touch || a.see !== access.see || a.reopen !== access.reopen)) { access = a; if (group === "voice" && !panel.contains(document.activeElement?.closest("input[type=text], .stext, select") ?? null)) draw(); } if (group === "voice" && ((a && !(a.touch && a.see)) || (ears && micFix(ears.hint)))) permitT = setTimeout(() => void permits(), 2500) as unknown as number; };
    const tally = async () => { book = await bridge.assist.usage().catch(() => ({ days: {} })); if (panel.isConnected && group === "usage") draw(); };
    if (group === "voice") void look(); if (group === "usage") void tally(); if (group === "links") void connections();
    bridge.version().then((v) => { version = v; if (group === "about") later(); });

    const go = (id: string) => { group = id; undoReset = null; query = find.value = ""; draw(); if (id === "voice") void look(); if (id === "usage") void tally(); if (id === "links") void connections(); panel.scrollTop = 0; panel.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" }); };
    side.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-g]"); if (b && (b.dataset.g !== group || query)) { ctx.haptic("tick"); go(b.dataset.g!); } });
    find.addEventListener("input", () => { query = find.value; draw(); panel.scrollTop = 0; });
    find.addEventListener("focus", () => { if (!find.dataset.held) { find.dataset.held = "1"; holdWhileTyping(find, ctx.hold); } });
    find.addEventListener("keydown", (e) => { if (e.key === "Escape" && find.value) { e.stopPropagation(); find.value = query = ""; draw(); } });
    /** Settings the native side keeps too. */
    const tell = (k: string, on: boolean) => { if (k === "agentScan") setScanning(on); if (k === "autoUpdate") bridge.setAutoUpdate(on); if (k === "shotCorner") void bridge.shotCorner(on); if (k === "downloadGlance") bridge.setDownloads(on); if (k === "paste") bridge.paste.keys(on, false); };
    const put = (d: Partial<Settings>) => { ctx.update(d); for (const [k, v] of Object.entries(d)) if (typeof v === "boolean") tell(k, v); if ("screenshotCopy" in d || "shotStay" in d) bridge.setScreenshots(ctx.settings.screenshotCopy, ctx.settings.shotStay !== "0"); ctx.haptic("snap"); draw(); };
    /** A switch or slider keeps its own animation, so only the Reset button is drawn again. */
    const resetChip = () => { const hd = panel.querySelector(".shd"), g = GROUPS.find((x) => x.id === group); if (!hd || !g || query) return; undoReset = null; const on = !!fresh(g), b = hd.querySelector("button"); if (b && (!on || b.dataset.unreset !== undefined)) b.remove(); if (on && !hd.querySelector("button")) hd.insertAdjacentHTML("beforeend", `<button class="chip sm" data-resetgroup>Reset</button>`); };
    // A day under the pointer, or under the keyboard, is read out above the bars.
    const point = (e: Event) => { const out = panel.querySelector<HTMLElement>("[data-uread]"); if (out) out.textContent = (e.type === "pointerleave" ? null : (e.target as HTMLElement).closest<HTMLElement>("[data-day]")?.dataset.day) ?? out.dataset.rest!; };
    for (const t of ["pointerover", "pointerleave", "focusin"]) panel.addEventListener(t, point);
    panel.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; const d = (e.target as HTMLElement).dataset; if (d.memo !== undefined) addMemo(); else if (d.link !== undefined) void addLink(); else if (d.routine) addRoutine(); });
    panel.addEventListener("input", (e) => {
      const t = e.target as HTMLInputElement; const k = t.dataset.range; if (!k) return;
      const r = GROUPS.flatMap(rowsOf).find((x) => x.k === k) as Extract<Row, { kind: "range" }>;
      const val = Number(t.value); t.style.setProperty("--v", `${((val - r.min) / (r.max - r.min)) * 100}%`);
      panel.querySelector(`[data-out="${k}"]`)!.textContent = r.fmt ? r.fmt(val) : String(val);
      ctx.update({ [k]: val, ...Object.fromEntries((r.also ?? []).map((a) => [a, val])) } as Partial<Settings>); resetChip();
    });
    panel.addEventListener("change", (e) => { const t = e.target as HTMLInputElement; if (t.dataset.openat) { t.blur(); ctx.update({ [t.dataset.openat]: t.value }); return; } if (t.dataset.model) { const k = t.dataset.model as "voiceFastModel" | "voiceNormalModel"; t.blur(); if (t.value === "?") { typing = k; draw(); panel.querySelector<HTMLInputElement>(`[data-text="${k}"]`)?.focus(); } else ctx.update({ [k]: t.value }); return; } if (t.dataset.text) { ctx.update({ [t.dataset.text]: t.value.trim() } as Partial<Settings>); if (typing === t.dataset.text) { typing = ""; draw(); } return; } if (t.dataset.mix) { const m = mix(); m[Number(t.dataset.mix)] = t.value; ctx.update({ glowMix: m.join(",") }); draw(); return; } if (t.dataset.colorpick !== undefined) { ctx.update({ glowColor: t.value }); draw(); } if (t.dataset.accentpick !== undefined) { ctx.update({ accent: t.value }); draw(); } });
    panel.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const gt = t.closest<HTMLElement>("[data-goto]"); if (gt) { go(gt.dataset.goto!); return; }
      if (t.closest("[data-resetgroup]")) { const g = GROUPS.find((x) => x.id === group)!, d = fresh(g); if (d) { undoReset = { id: group, was: Object.fromEntries(Object.keys(d).map((k) => [k, s[k]])) as Partial<Settings> }; put(d); } return; }
      if (t.closest("[data-unreset]")) { const was = undoReset?.was; undoReset = null; if (was) put(was); return; }
      const pl = t.closest<HTMLElement>("[data-pal]"); if (pl) { ctx.update({ glowPalette: pl.dataset.pal as Settings["glowPalette"], ...(pl.dataset.pal === "mix" ? { glowMix: mix().join(",") } : {}) }); ctx.haptic("tick"); draw(); return; }
      if (t.closest("[data-mixadd]")) { const m = mix(); ctx.update({ glowMix: [...m, SWATCHES[m.length % 5]!].join(",") }); draw(); return; }
      if (t.closest("[data-mixless]")) { ctx.update({ glowMix: mix().slice(0, -1).join(",") }); draw(); return; }
      const ch = t.closest<HTMLElement>("[data-v]");
      if (ch) { const k = (ch.parentElement as HTMLElement).dataset.choice!; ctx.update({ [k]: ch.dataset.v } as Partial<Settings>); ctx.haptic("tick"); draw(); return; }
      const sw = t.closest<HTMLElement>("[data-sw]");
      if (sw) { const k = sw.dataset.sw!, on = sw.getAttribute("aria-checked") !== "true"; sw.setAttribute("aria-checked", String(on)); ctx.update({ [k]: on } as Partial<Settings>); if (k === "countTokens" && !on) tokens.forget().catch((e) => ctx.toast(String(e))); tell(k, on); if (!query && (k === "voice" || k === "glowVoice" || k === "voiceSpeak" || k === "voiceCut" || k === "voiceScreen" || k === "voiceCursor" || k === "agentTools")) setTimeout(draw, 220); else resetChip(); return; }
      const pk = t.closest<HTMLElement>("[data-pack]");
      if (pk) { const p = packById(pk.dataset.pack!); if (p) { applyPack(ctx, p); ctx.haptic("snap"); ctx.toast(`${p.name} pack`); draw(); } return; }
      if (t.closest("[data-undopack]")) { if (undoPack(ctx)) { ctx.toast("Pack undone"); draw(); } return; }
      const th = t.closest<HTMLElement>("button[data-theme]"); // not the <html data-theme> ancestor: it made every other click reset the look
      if (th) { ctx.update(presetPatch(th.dataset.theme as Settings["theme"])); ctx.haptic("tick"); draw(); return; }
      const co = t.closest<HTMLElement>("[data-color]");
      if (co) { ctx.update({ glowColor: co.dataset.color! }); ctx.haptic("tick"); draw(); return; }
      const pt = t.closest<HTMLElement>("[data-pointer]");
      if (pt) { ctx.update({ voicePointer: pt.dataset.pointer as Settings["voicePointer"] }); ctx.haptic("tick"); draw(); return; }
      const ac = t.closest<HTMLElement>("[data-accent]");
      if (ac) { ctx.update({ accent: ac.dataset.accent! }); ctx.haptic("tick"); draw(); return; }
      const pg = t.closest<HTMLElement>("[data-page]");
      if (pg) {
        const id = pg.dataset.page!, was = screens.all(), next = patchScreen(was, id, { hidden: !was.find((x) => x.id === id)?.hidden });
        if (next === was) { ctx.toast("Keep at least one tab"); return; }
        screens.set(next); ctx.haptic("snap"); draw(); return;
      }
      const ed = t.closest<HTMLElement>("[data-editscreen]"); if (ed) { ctx.edit(ed.dataset.editscreen!); return; }
      const rm = t.closest<HTMLElement>("[data-rmscreen]");
      if (rm) { const was = screens.all(), next = removeScreen(was, rm.dataset.rmscreen!); if (next === was) { ctx.toast("Keep at least one tab"); return; } undoScreens = was; screens.set(next); draw(); return; }
      if (t.closest("[data-undoscreens]")) { if (undoScreens) { screens.set(undoScreens); undoScreens = null; draw(); } return; }
      if (t.closest("[data-restorescreens]")) { undoScreens = screens.all(); screens.set(defaultScreens()); ctx.toast("Default layout restored"); draw(); return; }
      if (t.closest("[data-newscreen]")) { const r = addScreen(screens.all()); if (r.id) { screens.set(r.list); ctx.edit(r.id); } return; }
      if (t.closest("[data-testhook]")) { void testHook(ctx); return; }
      const cp = t.closest<HTMLElement>("[data-copytool]"); if (cp) { void copyToolSetup(ctx, cp.dataset.copytool as Setup); return; }
      if (t.closest("[data-copyhook]")) { void copyHookSetup(ctx); return; }
      const br = t.closest<HTMLElement>("[data-brain]");
      if (br) {
        const id = br.dataset.brain!, p = brains?.find((x) => x.id === id);
        if (id !== "none" && !p?.ready) { ctx.toast(p?.hint ?? "Not ready"); void look(); return; }
        typing = "";
        open = ""; if (ctx.settings.voiceBrain !== id) ctx.update({ voiceBrain: id, voiceFastModel: "", voiceNormalModel: "" }); ctx.haptic("tick"); draw(); return;
      }
      if (t.closest("[data-sight]")) { void bridge.assist.sight(true).then(permits); ctx.toast("Switch Isle on in the window that opens"); return; }
      const mf = t.closest<HTMLElement>("[data-micfix]"); if (mf) { void bridge.assist.speechSettings(mf.dataset.micfix as MicPage).then(permits, (x) => ctx.toast(String(x))); return; }
      if (t.closest("[data-access]")) { void bridge.assist.allowed(true).then(permits); ctx.toast("Switch Isle on in the window that opens"); return; }
      if (t.closest("[data-reopen]")) { bridge.assist.restart(); return; }
      const vc = t.closest<HTMLElement>("[data-vc]"); if (vc) { const id = vc.dataset.vc!; ctx.haptic("tick"); if (!own.have.includes(id)) { void getVoice(id); return; } if (saying === id) { saying = ""; bridge.assist.say("", ""); draw(); return; } ctx.update({ voiceVoice: PREFIX + id }); void hello(id); return; }
      if (t.closest("[data-tomodel]")) { panel.querySelector(".mlist")?.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
      const sp = t.closest<HTMLElement>("[data-spanv]"); if (sp) { span = sp.dataset.spanv as Span; ctx.haptic("tick"); draw(); return; }
      const cu = t.closest<HTMLElement>("[data-clearusage]"); if (cu) { if (!sure(cu, "Press again to clear the count")) return; bridge.assist.clearUsage().then(tally).catch((e) => ctx.toast(String(e))); return; }
      const dm = t.closest<HTMLElement>("[data-dropmemo]"); if (dm) { drop(Number(dm.dataset.dropmemo)); ctx.haptic("tick"); draw(); return; }
      const dr = t.closest<HTMLElement>("[data-droproutine]"); if (dr) { dropRoutine(dr.dataset.droproutine!); ctx.haptic("tick"); draw(); return; }
      if (t.closest("[data-addroutine]")) { addRoutine(); return; }
      const en = t.closest<HTMLElement>("[data-entry]"); if (en) { entry = entry === Number(en.dataset.entry) ? 0 : Number(en.dataset.entry); ctx.haptic("tick"); draw(); return; }
      if (t.closest("[data-allhistory]")) { allHistory = true; draw(); return; }
      const hc = t.closest<HTMLElement>("[data-clearhistory]"); if (hc) { if (!sure(hc, "Press again to clear it")) return; clearDiary(); draw(); return; }
      if (t.closest("[data-addmemo]")) { addMemo(); return; }
      if (t.closest("[data-addlink]")) { void addLink(); return; }
      const ln = t.closest<HTMLElement>("[data-lnk]"), was = dropping; dropping = "";
      if (ln) {
        const id = ln.dataset.id!, what = ln.dataset.lnk, L = bridge.assist.links; ctx.haptic("tick");
        if (what === "on") { const on = ln.getAttribute("aria-checked") !== "true"; ln.setAttribute("aria-checked", String(on)); setTimeout(() => void L.set(id, on).then(connections), 200); }
        else if (what === "again") { ln.textContent = "Trying…"; (ln as HTMLButtonElement).disabled = true; void L.check(id).catch((e) => ctx.toast(String(e))).then(connections); }
        else if (was === id) void L.remove(id).then(connections); else { dropping = id; draw(); } // its key goes with it, so one press is not enough
        return;
      }
      if (was) draw();
      if (t.closest("[data-getear]")) { void getEar(); return; } if (t.closest("[data-stopear]")) { bridge.assist.ear.stop(); return; }
      const de = t.closest<HTMLElement>("[data-dropear]"); if (de) { if (!sure(de, "Press again to remove")) return; bridge.assist.ear.remove().catch((e) => ctx.toast(String(e))).then(async () => { ear = await bridge.assist.ear.state().catch(() => ear); draw(); }); return; }
      const gv = t.closest<HTMLElement>("[data-getvoice]"); if (gv) { void getVoice(gv.dataset.getvoice!); return; }
      if (t.closest("[data-stopvoice]")) { bridge.assist.natural.stop(); return; }
      const dv = t.closest<HTMLElement>("[data-dropvoice]"); if (dv) { if (!sure(dv, "Press again to remove them")) return; bridge.assist.natural.remove().then(async () => { if (st.voiceVoice.startsWith(PREFIX)) ctx.update({ voiceVoice: "" }); own = await bridge.assist.natural.state(); draw(); ctx.toast("Natural voices removed"); }).catch((e) => ctx.toast(String(e))); return; }
      if (t.closest("[data-moremodels]")) { moreModels = !moreModels; open = ""; draw(); return; }
      const su = t.closest<HTMLElement>("[data-setup], [data-changekey]");
      if (su) {
        const id = su.dataset.setup ?? su.dataset.changekey!, p = brains?.find((x) => x.id === id);
        if (p?.kind === "key") { open = open === id ? "" : id; draw(); panel.querySelector<HTMLInputElement>(open === "custom" ? "[data-base]" : "[data-key]")?.focus(); return; }
        void look().then(() => { const now = brains?.find((x) => x.id === id); ctx.toast(now?.ready ? `${now.name} is ready` : `${now?.name ?? "It"} is not ready yet`); }); return;
      }
      const sk = t.closest<HTMLElement>("[data-savekey]");
      if (sk) {
        const id = sk.dataset.savekey!, input = panel.querySelector<HTMLInputElement>("[data-key]")!, base = panel.querySelector<HTMLInputElement>("[data-base]")?.value.trim() ?? "";
        if (!input.value.trim() && !base) return;
        const owner = id === "custom" ? null : keyOwner(input.value), right = owner && owner !== id ? brains?.find((x) => x.id === owner) : null;
        if (right) { bridge.assist.setKey(right.id, input.value.trim(), "").then(() => { input.value = ""; open = ""; ctx.update({ voiceBrain: right.id, voiceFastModel: "", voiceNormalModel: "" }); ctx.toast(`That is a key for ${right.name}, so ${right.name} is set up`); void look(); }).catch((err) => ctx.toast(String(err))); return; }
        bridge.assist.setKey(id, input.value.trim(), base).then(() => { input.value = ""; open = ""; ctx.update({ voiceBrain: id, voiceFastModel: "", voiceNormalModel: "" }); ctx.toast("Saved on this computer"); void look(); }).catch((err) => ctx.toast(String(err)));
        return;
      }
      const fk = t.closest<HTMLElement>("[data-forgetkey]");
      if (fk) { bridge.assist.setKey(fk.dataset.forgetkey!, "", "").then(() => { ctx.update({ voiceBrain: "" }); ctx.toast("Key removed"); void look(); }).catch((err) => ctx.toast(String(err))); return; }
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
        const at = [...list.children].indexOf(row), id = row.dataset.pid!;
        row.style.transform = ""; row.classList.remove("drag");
        if (screens.all().findIndex((x) => x.id === id) !== at) { screens.set(moveScreen(screens.all(), id, at)); ctx.haptic("snap"); }
        draw();
      };
      grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
    });
    // Keep the island open while a field is being typed in or a key is being pasted.
    panel.addEventListener("focusin", (e) => { const f = e.target as HTMLElement; if ((f.classList.contains("stext") || f.classList.contains("msel")) && !f.dataset.held) { f.dataset.held = "1"; holdWhileTyping(f, ctx.hold); } });
    draw();
    const jump = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id && (id !== group || query)) go(id); };
    window.addEventListener(SETTINGS_GROUP_EVENT, jump);
    return () => { clearTimeout(permitT); ctx.glowPreview?.(false); window.removeEventListener(SETTINGS_GROUP_EVENT, jump); };
  },
};
