import { bridge, type MemoFile } from "../platform/bridge";
import { esc } from "../shell/ui";
import { defineTool, svg } from "./kit";
import { clock, extOf, mimeForExt, pickMime, sizeLabel, whenLabel } from "./memo-model";

// Voice memo: record with the microphone, keep the file on this computer, play it back or delete it. Never uploaded.
defineTool({
  id: "memo", name: "Voice memo", tint: "#a04a2a", sub: "Record, replay, delete",
  icon: svg('<rect x="9" y="3.8" width="6" height="10.4" rx="3"/><path d="M5.8 11.6a6.2 6.2 0 0 0 12.4 0M12 17.8v2.6"/>'),
  open({ body, ctx }) {
    body.innerHTML = `<div class="tp-row"><button class="chip sm pri" data-rec>Record</button><span class="tnum" data-time></span><span class="tp-note" data-msg style="flex:1"></span></div><audio data-audio controls hidden style="width:100%;height:32px"></audio><div class="tp-list" data-list></div><div class="tp-note">Saved only on this computer. Nothing is uploaded.</div>`;
    const q = <T extends HTMLElement>(s: string) => body.querySelector<T>(s)!, audio = q<HTMLAudioElement>("[data-audio]"), rec = q("[data-rec]"), msg = q("[data-msg]");
    let mr: MediaRecorder | null = null, stream: MediaStream | null = null, chunks: Blob[] = [], t0 = 0, tick = 0, alive = true, url = "";
    const stopStream = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; clearInterval(tick); q("[data-time]").textContent = ""; };
    const list = async () => {
      const items: MemoFile[] = await bridge.memoList(); if (!alive) return;
      q("[data-list]").innerHTML = items.length ? items.map((m) => `<div class="tp-item"><span>${esc(whenLabel(m.at))}</span><span class="dim">${sizeLabel(m.size)}</span><button class="chip sm" data-play="${esc(m.name)}">Play</button><button class="chip sm warn" data-del="${esc(m.name)}">Delete</button></div>`).join("") : `<span class="tp-note">No memos yet</span>`;
    };
    const finish = async (ext: string, mime: string) => {
      const blob = new Blob(chunks, { type: mime }); chunks = [];
      if (blob.size) { try { await bridge.memoSave(ext, new Uint8Array(await blob.arrayBuffer())); ctx.toast("Memo saved"); } catch { msg.textContent = "Could not save the memo"; } }
      await list();
    };
    rec.addEventListener("click", async () => {
      if (mr && mr.state === "recording") { mr.stop(); return; }
      const f = typeof MediaRecorder === "undefined" ? null : pickMime((m) => MediaRecorder.isTypeSupported(m));
      if (!f) { msg.textContent = "Recording is not supported here"; return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { msg.textContent = (e as DOMException)?.name === "NotAllowedError" ? "Microphone access is blocked in your system's privacy settings" : "No microphone found"; return; }
      if (!alive) { stopStream(); return; }
      msg.textContent = ""; mr = new MediaRecorder(stream, { mimeType: f.mime }); chunks = [];
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = () => { stopStream(); rec.textContent = "Record"; void finish(f.ext, f.mime); };
      mr.start(); t0 = Date.now(); rec.textContent = "Stop"; tick = window.setInterval(() => { q("[data-time]").textContent = clock((Date.now() - t0) / 1000); }, 250);
    });
    q("[data-list]").addEventListener("click", async (e) => {
      const t = e.target as HTMLElement, p = t.closest<HTMLElement>("[data-play]"), d = t.closest<HTMLElement>("[data-del]");
      if (p) { const name = p.dataset.play!, bytes = await bridge.memoRead(name); if (!bytes || !alive) { msg.textContent = "That memo could not be opened"; return; } if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeForExt(extOf(name)) })); audio.src = url; audio.hidden = false; void audio.play().catch(() => {}); }
      if (d) { await bridge.memoDelete(d.dataset.del!); await list(); }
    });
    void list();
    return () => { alive = false; if (mr && mr.state === "recording") { mr.onstop = null; mr.stop(); } stopStream(); audio.pause(); if (url) URL.revokeObjectURL(url); };
  },
});
