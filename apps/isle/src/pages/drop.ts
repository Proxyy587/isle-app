import { bridge, type DropDevice, type DropState, type Xfer } from "../platform/bridge";
import { icons } from "../shell/icons";
import { esc } from "../shell/ui";
import type { Page } from "./types";

// ---- state shared by the page and the shell (kept at module level so transfers continue while another page is open) ----
let state: DropState | null = null;
const xfers = new Map<string, Xfer>();
const subs = new Set<() => void>();
let selected = "";
export let dropActive = false;
export const dropDevices = () => state?.devices ?? [];
const notify = () => subs.forEach((f) => f());

const USED = "isle.drop.used";
const used = () => { try { return !!localStorage.getItem(USED); } catch { return false; } };
/** Drop only listens on the network once you have opened the Drop page (and from then on at every launch). */
async function refresh() { state = await bridge.dropState(); if (state && !state.devices.some((d) => d.fp === selected)) selected = (state.devices.find((d) => d.online) ?? state.devices[0])?.fp ?? ""; notify(); }

/** Start listening (idempotent). Called once at boot when the user has paired a device, or when the page first opens. */
let started = false;
export function startDrop(onReceived: (name: string) => void, onFailed: (name: string, why: string) => void, onAsk: (x: Xfer) => void = () => {}) {
  if (started) return; started = true;
  bridge.onXfer((x) => {
    const prev = xfers.get(x.id);
    xfers.set(x.id, x);
    if (xfers.size > 12) for (const k of xfers.keys()) { const st = xfers.get(k)?.state; if (st !== "active" && st !== "ask") { xfers.delete(k); break; } }
    if (x.state === "ask" && prev?.state !== "ask") onAsk(x);
    if (x.state === "done" && prev?.state !== "done" && x.dir === "recv") onReceived(x.name);
    if (x.state === "failed" && prev?.state !== "failed") onFailed(x.name, x.why ?? "failed");
    notify();
  });
  bridge.onPeers(() => refresh());
  bridge.onDrop((paths) => { if (dropActive && selected && paths.length) { bridge.dropSend(selected, paths).catch((e) => onFailed("", String(e))); } });
  if (used()) refresh();
}
export const hasPairedDevice = () => dropDevices().length > 0;

const fmtBytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const fmtSpeed = (b: number) => `${b >= 1e6 ? (b / 1e6).toFixed(b >= 1e8 ? 0 : 1) : (b / 1e3).toFixed(0)} ${b >= 1e6 ? "MB" : "KB"}/s`;
const fmtEta = (s: number) => (!isFinite(s) ? "" : s < 90 ? `${Math.max(1, Math.round(s))} s left` : `${Math.round(s / 60)} min left`);
const kind = (n: string) => (/phone|iphone|pixel|galaxy|android|ipad|tablet/i.test(n) ? icons.phone : icons.drop);

export const drop: Page = {
  id: "drop", name: "Drop", icon: "drop", width: 520, xl: 680,
  mount(el, ctx) {
    dropActive = true;
    try { localStorage.setItem(USED, "1"); } catch { /* private mode */ }
    let pairing: { svg: string; url: string; until: number } | null = null, tick = 0, msg = "", fresh = false;
    const draw = () => {
      const keep = el.querySelector<HTMLInputElement>("[data-link]"), typed = keep?.value ?? "", focused = !!keep && document.activeElement === keep;
      const devs = state?.devices ?? [];
      const list = [...xfers.values()].reverse().slice(0, 4);
      const rows = devs.map((d: DropDevice) => `<div class="drow${d.fp === selected ? " sel" : ""}${d.online ? " on" : ""}" data-fp="${d.fp}" role="radio" aria-checked="${d.fp === selected}" tabindex="0">
          <span class="dmark">${kind(d.name)}<i></i></span>
          <span class="dname"><b>${esc(d.name)}</b><small>${d.online ? "Ready" : "Not nearby"}${d.addr && d.online ? ` · ${esc(d.addr.split(":")[0])}` : ""}</small></span>
          <button class="ibtn" data-forget title="Forget this device" aria-label="Forget ${esc(d.name)}">${icons.x}</button></div>`).join("");
      const sec = pairing ? Math.max(0, Math.ceil((pairing.until - Date.now()) / 1000)) : 0;
      const xs = list.map((x) => {
        const pct = x.total ? Math.min(100, (x.done / x.total) * 100) : 100;
        const sub = x.state === "ask" ? `wants to send ${fmtBytes(x.total)}` : x.state === "active" && x.dir === "send" && x.done === 0 && x.bps === 0 ? "Waiting for the other device" : x.state === "failed" ? esc(x.why ?? "Failed") : x.state === "done" ? `${fmtBytes(x.total)} · done` : `${fmtBytes(x.done)} of ${fmtBytes(x.total)} · ${fmtSpeed(x.bps)} ${fmtEta((x.total - x.done) / Math.max(1, x.bps))}`;
        return `<div class="xrow ${x.state}" data-id="${esc(x.id)}"><span class="xdir">${x.state === "ask" ? "?" : x.dir === "send" ? "↑" : "↓"}</span><span class="dname"><b>${esc(x.name)}</b><small>${x.dir === "send" ? "To" : "From"} ${esc(x.peer)} · ${sub}</small></span>
          ${x.state === "ask" ? `<span class="askbtns"><button class="chip sm" data-no="${esc(x.id)}">Decline</button><button class="chip sm pri" data-yes="${esc(x.id)}">Accept</button></span>` : ""}${x.state === "done" && x.path ? `<button class="chip sm" data-show="${esc(x.path)}">Show</button>` : ""}<div class="bar"><i style="width:${pct}%"></i></div></div>`;
      }).join("");
      el.innerHTML = `<div class="dropp">
        <div class="dtop"><div class="dtitle"><b>${devs.length ? "Drop files here" : "Send files between your devices"}</b>
          <small>${devs.length ? `to ${esc(devs.find((d) => d.fp === selected)?.name ?? "a device")}. Anything, any size.` : "Pair once with a QR code. After that, just drop."}</small></div>
          <button class="chip ${pairing ? "" : "pri"}" data-pair>${icons.qr}<span>${pairing ? "Hide code" : "Pair a device"}</span></button></div>
        ${pairing ? `<div class="pairbox${fresh ? " in" : ""}"><div class="qr">${pairing.svg}</div><div class="pairhelp"><b>Scan with your phone's camera</b><small>Nothing to install. The first time, the phone says the connection is not private: choose Show Details, then Visit Website. That is expected, Isle makes its own certificate, and the code checks it really is your computer. Works once, expires in <span data-sec>${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}</span>.</small>
          <div class="linkrow"><input class="field" data-link placeholder="Another computer? Paste its link" spellcheck="false"><button class="chip sm" data-go>Pair</button></div>${msg ? `<small class="warn">${esc(msg)}</small>` : ""}</div></div>`
          : `<div class="zone${devs.length ? "" : " empty"}">${devs.length ? `<div class="drows" role="radiogroup" aria-label="Send to">${rows}</div>` : `<div class="empty-state">${icons.drop}<b>No devices yet</b><span>Pair a phone or another computer to send files at full network speed.</span></div>`}</div>`}
        ${xs ? `<div class="xfers">${xs}</div>` : ""}
        ${state ? `<div class="dpol"><div class="dprow"><span>Receiving</span><span class="dchips"><button class="chip sm" data-ask aria-pressed="${state.policy.ask}">Ask first</button></span></div>
          <div class="dprow"><span>Auto-accept up to</span><span class="dchips">${[5, 25, 100].map((n) => `<button class="chip sm" data-auto="${n}" aria-pressed="${state!.policy.autoMb === n}">${n} MB</button>`).join("")}</span></div>
          <div class="dprow"><span>Refuse over</span><span class="dchips">${[[0, "Off"], [1000, "1 GB"], [5000, "5 GB"], [20000, "20 GB"]].map(([n, l]) => `<button class="chip sm" data-max="${n}" aria-pressed="${state!.policy.maxMb === n}">${l}</button>`).join("")}</span></div></div>` : ""}
        <div class="dfoot">${icons.drop}<span>Received files go to <code>${esc(state?.recvDir?.replace(/^.*[\\/](Downloads[\\/].*)$/, "~/$1") ?? "Downloads/Isle")}</code></span></div></div>`;
      fresh = false;
      const input = el.querySelector<HTMLInputElement>("[data-link]");
      if (input && typed) { input.value = typed; if (focused) input.focus(); }
    };
    const clock = () => {
      if (!pairing) return;
      if (Date.now() > pairing.until) { pairing = null; clearInterval(tick); draw(); return; }
      const sec = Math.ceil((pairing.until - Date.now()) / 1000), n = el.querySelector("[data-sec]");
      if (n) n.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    };
    el.addEventListener("click", async (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-pair]")) {
        if (pairing) { pairing = null; clearInterval(tick); draw(); return; }
        const q = await bridge.dropPairQr(); msg = q ? "" : "Connect to a network to pair.";
        if (q) { pairing = { ...q, until: Date.now() + 120_000 }; clearInterval(tick); tick = window.setInterval(clock, 1000); fresh = true; }
        draw(); return;
      }
      if (t.closest("[data-go]")) {
        const v = el.querySelector<HTMLInputElement>("[data-link]")?.value.trim(); if (!v) return;
        try { const d = await bridge.dropPair(v); pairing = null; clearInterval(tick); selected = d.fp; await refresh(); ctx.toast(`Paired with ${d.name}`); ctx.haptic("success"); } catch (err) { msg = String(err).replace(/^Error: /, ""); draw(); }
        return;
      }
      if (t.closest("[data-forget]")) { const fp = t.closest<HTMLElement>("[data-fp]")?.dataset.fp; if (fp) { await bridge.dropForget(fp); await refresh(); } return; }
      const yes = t.closest<HTMLElement>("[data-yes]"), no = t.closest<HTMLElement>("[data-no]");
      if (yes || no) { const id = (yes ?? no)!.dataset.yes ?? (yes ?? no)!.dataset.no!; const x = xfers.get(id); if (x) xfers.set(id, { ...x, state: yes ? "active" : "failed", why: yes ? null : "declined" }); draw(); await bridge.dropAnswer(id, !!yes); return; }
      const pol = state?.policy;
      if (pol) {
        const set = async (p: Partial<typeof pol>) => { state!.policy = { ...pol, ...p }; draw(); await bridge.dropSetPolicy(state!.policy); };
        if (t.closest("[data-ask]")) { await set({ ask: !pol.ask }); return; }
        const au = t.closest<HTMLElement>("[data-auto]"); if (au) { await set({ autoMb: +au.dataset.auto! }); return; }
        const mx = t.closest<HTMLElement>("[data-max]"); if (mx) { await set({ maxMb: +mx.dataset.max! }); return; }
      }
      const show = t.closest<HTMLElement>("[data-show]"); if (show) { bridge.reveal(show.dataset.show!); return; }
      const row = t.closest<HTMLElement>("[data-fp]"); if (row) { selected = row.dataset.fp!; ctx.haptic("tick"); draw(); }
    });
    const sub = () => draw(); subs.add(sub); draw(); refresh();
    return () => { dropActive = false; clearInterval(tick); subs.delete(sub); };
  },
};
