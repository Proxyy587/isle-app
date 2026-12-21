import { bridge } from "../platform/bridge";
import { esc } from "../shell/ui";
import { defineTool, svg } from "./kit";
import { allReady, diskRow, lightRow, manualRow, meanBrightness, micRow, rmsLevel, type Row } from "./readycheck-model";

// Ready check: a live look at the camera plus a short list, before you record or join a call.
// The camera and microphone are opened only while this panel is open. Nothing is recorded, stored or sent.
defineTool({
  id: "readycheck", name: "Ready check", tint: "#2f6b57", sub: "Camera, mic, light and space",
  icon: svg('<path d="M5 12.5l4.2 4.2L19 7.4"/><circle cx="12" cy="12" r="9"/>'),
  open({ body }) {
    body.innerHTML = `<video class="rc-video" muted playsinline></video><div class="tp-note" data-msg>Starting the camera…</div><div class="tp-list" data-rows></div><div class="tp-row"><span data-verdict></span></div>`;
    const video = body.querySelector<HTMLVideoElement>("video")!, msg = body.querySelector<HTMLElement>("[data-msg]")!, rowsEl = body.querySelector<HTMLElement>("[data-rows]")!, verdict = body.querySelector<HTMLElement>("[data-verdict]")!;
    let stream: MediaStream | null = null, alive = true, bright: number | null = null, disk: number | null = null, mic: Row = micRow(null, null), level = 0, timer = 0, ac: AudioContext | null = null;
    const ticks = { "m-frame": false, "m-dnd": false };
    const cv = document.createElement("canvas"); cv.width = 64; cv.height = 36; const g = cv.getContext("2d", { willReadFrequently: true });
    const paint = () => {
      const rows: Row[] = [lightRow(bright), mic, diskRow(disk), manualRow("m-frame", "Framing", ticks["m-frame"], "Eyes in the top third, head centred"), manualRow("m-dnd", "Notifications", ticks["m-dnd"], "Turn on Do Not Disturb yourself")];
      rowsEl.innerHTML = rows.map((r) => {
        const manual = r.id.startsWith("m-");
        const meter = r.id === "mic" && stream ? ` <small class="tnum">${"▮".repeat(Math.round(level * 8)).padEnd(8, "▯")}</small>` : "";
        const inner = `<i></i><span>${esc(r.label)}<br><small>${esc(r.detail)}</small></span>${meter}`;
        return manual ? `<button class="rc-check ${r.state}" data-tick="${r.id}" aria-pressed="${r.state === "ok"}">${inner}</button>` : `<div class="rc-check ${r.state}">${inner}</div>`;
      }).join("");
      verdict.textContent = allReady(rows) ? "You look ready" : "";
      verdict.className = "tp-ok";
    };
    rowsEl.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tick]"); if (b) { const k = b.dataset.tick as keyof typeof ticks; ticks[k] = !ticks[k]; paint(); } });
    const sample = () => {
      if (g && video.videoWidth) { g.drawImage(video, 0, 0, 64, 36); bright = meanBrightness(g.getImageData(0, 0, 64, 36).data); }
      paint();
    };
    void bridge.diskFree().then((d) => { disk = d; if (alive) paint(); });
    void (async () => {
      let busy: string | null = null; try { busy = (await bridge.inUse()).mic; } catch { /* unknown */ }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: true });
        if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.srcObject = stream; await video.play(); msg.hidden = true;
        const a = stream.getAudioTracks()[0]; mic = micRow(a?.label || null, busy);
        if (a) { ac = new AudioContext(); const an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(new MediaStream([a])).connect(an); const buf = new Uint8Array(an.fftSize); timer = window.setInterval(() => { an.getByteTimeDomainData(buf); level = rmsLevel(buf); sample(); }, 400); }
        else timer = window.setInterval(sample, 600);
      } catch (e) {
        const n = (e as DOMException)?.name; video.hidden = true;
        msg.textContent = n === "NotAllowedError" ? "Camera or microphone access is blocked in your system's privacy settings" : n === "NotFoundError" ? "No camera or microphone found" : n === "NotReadableError" ? "Another app is using the camera" : "The camera could not start";
        mic = micRow(null, null); paint();
      }
    })();
    paint();
    return () => { alive = false; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; void ac?.close(); };
  },
});
