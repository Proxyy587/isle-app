import { bridge, type Stats, type SysNotice } from "../platform/bridge";
import { notices } from "../shell/notices";
import { esc } from "../shell/ui";
import { load, save } from "../shell/store";
import { timerSummary } from "../pages/timer";
import { register, widget } from "./registry";
import "./tasks"; import "./notes"; import "./clock"; import "./agents/widget"; import "./thismac"; import "./awake"; import "./metronome"; import "./tuner";

// The built-in widgets beyond Tasks, Notepad, Clock and Agents: System, Time, Focus, Audio, Camera, Notifications.
// Each one is a small live view that only works while the island is open.
const s = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  system: s('<rect x="4" y="5" width="16" height="11" rx="2.4"/><path d="M9 20h6M12 16v4"/>'),
  time: s('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'),
  focus: s('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/>'),
  audio: s('<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M15.4 9a4 4 0 0 1 0 6M17.8 6.6a7.4 7.4 0 0 1 0 10.8"/>'),
  mic: s('<rect x="9" y="3.8" width="6" height="10.4" rx="3"/><path d="M5.8 11.6a6.2 6.2 0 0 0 12.4 0M12 17.8v2.6"/>'),
  muted: s('<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  camera: s('<path d="M4 8.2a2 2 0 0 1 2-2h1.6l1.2-1.6h6.4l1.2 1.6H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.4" r="3.4"/>'),
  bell: s('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 1.7H4.4zM10 20.2h4"/>'),
  tasks: s('<path d="M5 7.5l1.6 1.6L9.5 6M5 15.5l1.6 1.6 2.9-3M13 8h6M13 16h6"/>'),
  notes: s('<path d="M6 4.5h9l3 3V19.5H6z"/><path d="M9 11h6M9 15h4"/>'),
  clock: s('<circle cx="12" cy="12" r="8"/><path d="M12 7v5l-3 2"/>'),
  agents: s('<rect x="4.4" y="8" width="15.2" height="11" rx="3.4"/><path d="M12 8V4.8"/><circle cx="9.4" cy="13.4" r=".9"/><circle cx="14.6" cy="13.4" r=".9"/>'),
};
/** Run now and every `ms` while the island is open (a closed island does no work). Returns stop. */
const whileOpen = (isOpen: () => boolean, ms: number, f: () => void) => { f(); const id = setInterval(() => { if (isOpen()) f(); }, ms); return () => clearInterval(id); };
const rate = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : `${(b / 1e3).toFixed(0)} KB/s`);

register({
  id: "system", name: "System", tint: "#2f6b57", icon: ICON.system,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-head">System</div><div class="w-body" data-b></div>`;
    const b = el.querySelector<HTMLElement>("[data-b]")!; let alive = true, t = 0;
    const row = (k: string, v: string, p: number) => `<div class="stat"><div><span>${k}</span><b class="tnum">${v}</b></div><div class="meter${p > 0.85 ? " hot" : ""}"><i style="--p:${Math.min(1, Math.max(0, p))}"></i></div></div>`;
    const draw = (x: Stats | null) => { b.innerHTML = x ? row("CPU", `${Math.round(x.cpu)}%`, x.cpu / 100) + row("Memory", `${x.ramUsed.toFixed(1)} of ${x.ramTotal.toFixed(0)} GB`, x.ramUsed / x.ramTotal) + `<div class="stat"><div><span>Network</span><b class="tnum">↓ ${rate(x.netDown)}  ↑ ${rate(x.netUp)}</b></div></div>` : `<span class="w-empty">Not available here</span>`; };
    const loop = async () => { if (ctx.isOpen()) { const x = await bridge.stats(); if (alive) draw(x); } if (alive) t = window.setTimeout(loop, 2000); };
    void loop();
    return () => { alive = false; clearTimeout(t); };
  },
});

register({
  id: "time", name: "Time", tint: "#5b2aa6", icon: ICON.time,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-head">Time</div><div class="bigtime"><b class="tnum" data-t></b><span class="dim" data-d></span></div>`;
    const t = el.querySelector<HTMLElement>("[data-t]")!, d = el.querySelector<HTMLElement>("[data-d]")!;
    const tick = () => {
      const n = new Date();
      t.textContent = n.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: ctx.settings.hour12 }).replace(/ ?[AP]M/i, "");
      d.textContent = `${ctx.settings.hour12 ? n.toLocaleTimeString(undefined, { hour: "numeric", hour12: true }).replace(/[0-9\s]/g, "") + " · " : ""}${n.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}`;
    };
    tick(); const id = setInterval(() => { if (ctx.isOpen()) tick(); }, 1000);
    return () => clearInterval(id);
  },
});

register({
  id: "focus", name: "Focus", tint: "#9a6a12", icon: ICON.focus,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-head">Focus</div><div class="bigtime"><b class="tnum" data-t></b><span class="dim" data-d></span></div><button class="chip sm" data-go>Open timer</button>`;
    const t = el.querySelector<HTMLElement>("[data-t]")!, d = el.querySelector<HTMLElement>("[data-d]")!;
    const tick = () => { const x = timerSummary(); t.textContent = x || "Ready"; d.textContent = x ? "Running" : "No timer running"; };
    el.querySelector("[data-go]")!.addEventListener("click", () => ctx.goto("timer"));
    tick(); const id = setInterval(() => { if (ctx.isOpen()) tick(); }, 500);
    return () => clearInterval(id);
  },
});

register({
  id: "audio", name: "Audio", tint: "#2a6a9a", icon: ICON.audio,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-head">Audio</div><div class="w-sub" data-vv>Output volume</div><div class="trow2"><button class="ibtn" data-mute aria-label="Mute"></button><input type="range" min="0" max="100" data-vol aria-label="Volume"></div><div class="microw" data-mic hidden></div>`;
    const q = <T extends HTMLElement>(x: string) => el.querySelector<T>(x)!, vr = q<HTMLInputElement>("[data-vol]");
    let vol = { level: 0, muted: false }, last = 0, alive = true, touched = -1e9, canSense = false;
    const draw = () => { vr.value = String(vol.level); vr.style.setProperty("--v", `${vol.muted ? 0 : vol.level}%`); q("[data-vv]").textContent = vol.muted ? "Muted" : `${Math.round(vol.level)}%`; q("[data-mute]").innerHTML = vol.muted || vol.level === 0 ? ICON.muted : ICON.audio; };
    // Follow changes made elsewhere (keyboard keys, the system mixer), except while this slider is being moved.
    const off = whileOpen(() => ctx.isOpen(), 1500, () => {
      bridge.volume().then((v) => { if (!alive || performance.now() - touched < 1500) return; q(".trow2").hidden = !v; if (!v) { q("[data-vv]").textContent = bridge.native ? "No sound output found" : "Not available here"; return; } vol = v; draw(); });
      if (canSense) bridge.inUse().then((u) => { if (!alive) return; const m = q("[data-mic]"); m.hidden = false; m.classList.toggle("on", !!u.mic); m.innerHTML = `${ICON.mic}<span>${u.mic ? `Mic in use by ${esc(u.mic)}` : "Mic is not in use"}</span>`; });
    });
    bridge.capabilities().then((c) => { canSense = c.notifications; }).catch(() => {});
    vr.addEventListener("input", () => { touched = performance.now(); vol = { level: Number(vr.value), muted: false }; draw(); const n = performance.now(); if (n - last > 80) { last = n; bridge.setVolume(vol.level, false); } });
    vr.addEventListener("change", () => bridge.setVolume(vol.level, vol.muted));
    q("[data-mute]").addEventListener("click", () => { touched = performance.now(); vol = { ...vol, muted: !vol.muted }; draw(); bridge.setVolume(vol.level, vol.muted); });
    return () => { alive = false; off(); };
  },
});

register({
  id: "camera", name: "Camera", tint: "#7a3a5a", icon: ICON.camera,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-head">Camera</div><div class="w-sub" data-cs>Mirror and snapshot</div><video class="camv" muted playsinline hidden></video><div class="camb"><button class="chip sm" data-open>Open</button><button class="chip sm" data-snap hidden>Copy photo</button></div>`;
    const q = <T extends HTMLElement>(x: string) => el.querySelector<T>(x)!, video = q<HTMLVideoElement>("video"), open = q("[data-open]"), snap = q("[data-snap]"), st = q("[data-cs]");
    let stream: MediaStream | null = null, rel: (() => void) | null = null, alive = true, note = "";
    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; video.hidden = true; snap.hidden = true; open.textContent = "Open"; st.hidden = false; st.textContent = "Mirror and snapshot"; el.classList.remove("camon"); rel?.(); rel = null; };
    open.addEventListener("click", async () => {
      if (stream) { stop(); return; }
      note = "";
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: false });
        if (!alive) { stop(); return; }
        video.srcObject = stream; await video.play(); video.hidden = false; snap.hidden = false; open.textContent = "Close"; st.hidden = true; el.classList.add("camon"); rel = ctx.hold();
      } catch (e) {
        const why = (e as DOMException)?.name; stop(); note = why === "NotFoundError" ? "No camera found" : why === "NotReadableError" || why === "AbortError" ? "Another app is using the camera" : why === "NotAllowedError" ? "Camera access is blocked in your system's privacy settings" : "The camera could not start"; st.textContent = note;
      }
    });
    snap.addEventListener("click", () => {
      const c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d")!.drawImage(video, 0, 0);
      c.toBlob(async (b) => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": b! })]); ctx.toast("Photo copied"); } catch { ctx.toast("Could not copy the photo"); } }, "image/png");
    });
    const id = setInterval(() => { if (!ctx.isOpen() && stream) stop(); }, 1500);
    const off = whileOpen(() => ctx.isOpen(), 2500, () => { if (!stream) bridge.inUse().then((u) => { if (alive && !stream) { st.textContent = u.camera ? `In use by ${u.camera}` : note || "Mirror and snapshot"; st.classList.toggle("warm", !!u.camera); } }); });
    return () => { alive = false; clearInterval(id); off(); stop(); };
  },
});

const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "now" : m < 60 ? `${m} min` : `${Math.round(m / 60)} h`; };
register({
  id: "notifications", name: "Notifications", tint: "#a04a2a", icon: ICON.bell,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-top"><span class="w-head">Notifications</span><button class="wlink" data-clear hidden>Clear</button></div><div class="w-body" data-l></div>`;
    const l = el.querySelector<HTMLElement>("[data-l]")!, clr = el.querySelector<HTMLElement>("[data-clear]")!;
    // Isle's own alerts plus, once the owner turned it on, what other apps sent. Those are read fresh and never saved.
    let sys: SysNotice[] = [], can = false, denied = false, alive = true, html = "", cleared = load<number>("notices.cleared", 0);
    const draw = () => {
      const rows = [...notices.all().map((n) => ({ t: n.t, app: "Isle", title: n.text, text: "" })), ...(ctx.settings.sysNotices ? sys.filter((n) => n.at > cleared).map((n) => ({ t: n.at, app: n.app, title: n.title, text: n.text })) : [])].sort((x, y) => y.t - x.t).slice(0, 30);
      clr.hidden = !rows.length;
      const ask = can && (!ctx.settings.sysNotices || denied);
      const next = rows.map((n) => `<div class="nrow2"><div class="nh"><span>${esc(n.app || "App")}</span><span class="tnum">${ago(n.t)}</span></div><b>${esc(n.title)}</b>${n.text ? `<p>${esc(n.text)}</p>` : ""}</div>`).join("")
        + (ask ? `<div class="nask"><span>${denied ? "Windows is blocking this. Allow notification access in its privacy settings, then try again." : "See notifications from your other apps here."}</span><button class="chip sm" data-sys>${denied ? "Try again" : "Show them"}</button></div>` : rows.length ? "" : `<span class="w-empty">Nothing new</span>`);
      if (next !== html) { html = next; l.innerHTML = next; } // only when it changed, so scrolling is not disturbed
    };
    const pull = (ask = false) => { if (!can || !ctx.settings.sysNotices) { draw(); return; } void bridge.notifications(ask).then((n) => { if (!alive) return; denied = !n; sys = n ?? []; draw(); }); };
    l.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("[data-sys]")) { ctx.update({ sysNotices: true }); pull(true); } });
    clr.addEventListener("click", () => { cleared = Date.now(); save("notices.cleared", cleared); notices.clear(); draw(); });
    draw(); bridge.capabilities().then((c) => { can = c.notifications; if (alive) pull(); }).catch(() => {});
    const off = whileOpen(() => ctx.isOpen(), 4000, () => pull()), un = notices.subscribe(draw);
    return () => { alive = false; off(); un(); };
  },
});

for (const id of ["tasks", "notes", "clock", "agents"] as const) { const w = widget(id); if (w) w.icon = ICON[id]; }

// Tools beyond the basics (src/tools): Prompter, Ready check, Colour, Voice memo, Transform, Generate.
import "../tools";
