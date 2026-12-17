import { bridge } from "../platform/bridge";
import { notices } from "../shell/notices";
import { esc } from "../shell/ui";
import { icons } from "../shell/icons";
import { agentCounts } from "../widgets/agents/widget";
import type { Page } from "./types";

// Tools: four small live cards. Audio (system volume and mute), Camera (a mirror and a snapshot, only while the card is
// open), Agents (what is running, with a jump to the Agents page) and Notifications (Isle's own history of alerts).
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "now" : m < 60 ? `${m} min` : `${Math.round(m / 60)} h`; };
const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M15.4 9a4 4 0 0 1 0 6M17.8 6.6a7.4 7.4 0 0 1 0 10.8"/></svg>';
const MUTED = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.2a2 2 0 0 1 2-2h1.6l1.2-1.6h6.4l1.2 1.6H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.4" r="3.4"/></svg>';
const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 1.7H4.4zM10 20.2h4"/></svg>';

export const tools: Page = {
  id: "tools", name: "Tools", icon: "tools", width: 520, xl: 680,
  mount(el, ctx) {
    el.innerHTML = `<div class="tgrid">
      <section class="tl" data-card="audio"><header><span class="ti">${SPEAKER}</span><div><b>Audio</b><span class="dim">Output volume</span></div></header><div class="trow"><button class="ibtn tmute" data-mute aria-label="Mute"></button><input type="range" min="0" max="100" data-vol aria-label="Volume"><span class="tnum dim" data-vv></span></div></section>
      <section class="tl" data-card="camera"><header><span class="ti">${CAM}</span><div><b>Camera</b><span class="dim" data-cs>Mirror and snapshot</span></div></header><div class="cam" data-cam hidden><video muted playsinline></video></div><div class="trow"><button class="chip sm" data-copen>Open</button><button class="chip sm" data-snap hidden>Copy photo</button></div></section>
      <section class="tl" data-card="agents"><header><span class="ti">${icons.agents}</span><div><b>Agents</b><span class="dim" data-as></span></div></header><div class="trow"><button class="chip sm" data-go="agents">Open Agents</button></div></section>
      <section class="tl" data-card="notes"><header><span class="ti">${BELL}</span><div><b>Notifications</b><span class="dim">Alerts from Isle</span></div></header><div class="nlist" data-nl></div><div class="trow"><button class="chip sm" data-nclear>Clear</button></div></section></div>`;
    const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
    let alive = true, vol = { level: 0, muted: false }, stream: MediaStream | null = null, lastSend = 0, release: (() => void) | null = null;

    // audio
    const vr = $<HTMLInputElement>("[data-vol]");
    const drawVol = () => { vr.value = String(vol.level); vr.style.setProperty("--v", `${vol.muted ? 0 : vol.level}%`); $("[data-vv]").textContent = vol.muted ? "Muted" : `${Math.round(vol.level)}%`; $("[data-mute]").innerHTML = vol.muted || vol.level === 0 ? MUTED : SPEAKER; };
    const audioCard = $("[data-card=audio]");
    bridge.volume().then((v) => { if (!alive) return; if (!v) { audioCard.querySelector(".dim")!.textContent = "Not available on this system yet"; audioCard.querySelector<HTMLElement>(".trow")!.hidden = true; return; } vol = v; drawVol(); });
    vr.addEventListener("input", () => { vol = { level: Number(vr.value), muted: false }; drawVol(); const n = performance.now(); if (n - lastSend > 80) { lastSend = n; bridge.setVolume(vol.level, false); } });
    vr.addEventListener("change", () => bridge.setVolume(vol.level, vol.muted));
    $("[data-mute]").addEventListener("click", () => { vol = { ...vol, muted: !vol.muted }; drawVol(); bridge.setVolume(vol.level, vol.muted); });

    // camera: only runs while the preview is open; closes with the page or the island
    const camBox = $("[data-cam]"), video = camBox.querySelector("video")!, copen = $("[data-copen]"), snap = $("[data-snap]");
    const stopCam = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; camBox.hidden = true; snap.hidden = true; copen.textContent = "Open"; $("[data-cs]").textContent = "Mirror and snapshot"; release?.(); release = null; };
    copen.addEventListener("click", async () => {
      if (stream) { stopCam(); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: false });
        if (!alive) { stopCam(); return; }
        video.srcObject = stream; await video.play(); camBox.hidden = false; snap.hidden = false; copen.textContent = "Close"; $("[data-cs]").textContent = "Camera is on"; release = ctx.hold();
      } catch { $("[data-cs]").textContent = bridge.native ? "No camera access. Allow it in System Settings" : "No camera available"; }
    });
    snap.addEventListener("click", async () => {
      const c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d")!.drawImage(video, 0, 0);
      c.toBlob(async (b) => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": b! })]); ctx.toast("Photo copied"); } catch { ctx.toast("Could not copy the photo"); } }, "image/png");
    });
    const offX = ctx.onExpand(() => {}); // placeholder so the card survives a resize without tearing the stream

    // agents
    const drawAgents = () => { const c = agentCounts(); $("[data-as]").textContent = c.running + c.waiting ? `${c.running} working${c.waiting ? `, ${c.waiting} waiting` : ""}` : "None running"; };
    $("[data-go=agents]").addEventListener("click", () => ctx.goto("agents"));

    // notifications
    const drawN = () => { const l = notices.all().slice(0, 3); $("[data-nl]").innerHTML = l.length ? l.map((n) => `<div class="nrow"><span>${esc(n.text)}</span><span class="dim tnum">${ago(n.t)}</span></div>`).join("") : `<span class="dim">Nothing yet</span>`; $("[data-nclear]").hidden = !l.length; };
    $("[data-nclear]").addEventListener("click", () => notices.clear());
    const offN = notices.subscribe(drawN);
    drawAgents(); drawN(); const t = setInterval(() => { if (ctx.isOpen()) drawAgents(); else if (stream) stopCam(); }, 1500);
    return () => { alive = false; clearInterval(t); offN(); offX(); stopCam(); };
  },
};
