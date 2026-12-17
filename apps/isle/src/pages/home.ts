import { bridge, type Stats } from "../platform/bridge";
import { music } from "../shell/music";
import { icons } from "../shell/icons";
import { esc } from "../shell/ui";
import { timerSummary } from "./timer";
import { clipCount } from "./clipboard";
import { shelfCount } from "./shelf";
import { agentCounts } from "../widgets/agents/widget";
import { subscribeAgents, visibleRows } from "../widgets/agents/store";
import { hue, mark } from "../widgets/agents/view";
import type { Page } from "./types";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const rate = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : `${(b / 1e3).toFixed(0)} KB/s`);
const NOTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>';

// System history for the extended view's graphs. Sampled only while the island is open.
const hist = { cpu: [] as number[], down: [] as number[], up: [] as number[] };
const push = (a: number[], v: number) => { a.push(v); if (a.length > 40) a.shift(); };
function spark(a: number[], max?: number): string {
  if (a.length < 2) return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none"></svg>`;
  const m = max ?? Math.max(1, ...a);
  const pts = a.map((v, i) => `${((i / (a.length - 1)) * 100).toFixed(1)},${(38 - (Math.min(v, m) / m) * 34).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none"><path class="fill" d="M0,40 L${pts.join(" L")} L100,40Z"/><path d="M${pts.join(" L")}"/></svg>`;
}

// A bright version of the cover's average colour, used flat on the progress bar and the wave. Cheap: an 8x8 canvas.
function tint(img: HTMLImageElement): string | null {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 8;
    const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]!; gg += d[i + 1]!; b += d[i + 2]!; }
    const n = d.length / 4, mix = (v: number) => Math.round(Math.min(255, v / n + (255 - v / n) * 0.38));
    return `rgb(${mix(r)}, ${mix(gg)}, ${mix(b)})`;
  } catch { return null; }
}

const SRC_NAME: Record<string, string> = { Spotify: "Spotify", Music: "Apple Music" };

export const home: Page = {
  id: "home", name: "Home", icon: "home", width: 520, xl: 680,
  mount(el, ctx) {
    el.innerHTML = `<div class="home">
      <div class="player" data-player>
        <div class="prow">
          <div class="art" data-art>${NOTE}</div>
          <div class="meta"><b data-title>Nothing playing</b><span data-artist>Play something in Music or Spotify</span></div>
          <span class="bars" data-bars><s></s><s></s><s></s><s></s></span>
        </div>
        <div class="seek" data-seek hidden><span class="tnum" data-pos>0:00</span><div class="track" data-track><i></i></div><span class="tnum" data-dur>0:00</span></div>
        <div class="ctl" data-ctl hidden>
          <span class="src" data-src></span>
          <div class="mid">
            <button class="ibtn" data-c="prev" aria-label="Previous">${icons.prev}</button>
            <button class="ibtn pp" data-c="playpause" aria-label="Play or pause" data-pp>${icons.pause}</button>
            <button class="ibtn" data-c="next" aria-label="Next">${icons.next}</button>
          </div>
          <span class="rem tnum" data-rem></span>
        </div>
      </div>
      <div class="slot" data-stats></div></div>
      <div class="xrow xonly" data-x></div>`;
    const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
    const track = $("[data-track]"), player = $("[data-player]");
    let dragging = false, release: (() => void) | null = null, alive = true, artSrc = "";

    const setP = (pos: number, dur: number) => {
      track.style.setProperty("--p", String(dur ? Math.min(1, pos / dur) : 0));
      $("[data-pos]").textContent = fmt(pos); $("[data-dur]").textContent = fmt(dur); $("[data-rem]").textContent = dur ? `-${fmt(Math.max(0, dur - pos))}` : "";
    };
    const render = () => {
      const m = music.get();
      $("[data-title]").textContent = m?.title ?? "Nothing playing";
      $("[data-artist]").textContent = m ? m.artist : "Play something in Music or Spotify";
      const a = $("[data-art]"), src = music.art();
      if (src) {
        if (artSrc !== src) {
          artSrc = src; a.innerHTML = `<img alt="" src="${esc(src)}">`;
          const img = a.querySelector("img")!; img.onload = () => {
            const c = tint(img); if (c) player.style.setProperty("--art", c);
            if (document.documentElement.dataset.theme === "pixel") { // chunky 28 px mosaic of the cover
              const cv = document.createElement("canvas"); cv.width = cv.height = 28; cv.getContext("2d")!.drawImage(img, 0, 0, 28, 28);
              img.onload = null; img.src = cv.toDataURL();
            }
          };
        }
      } else { artSrc = ""; a.innerHTML = NOTE; player.style.removeProperty("--art"); }
      $("[data-bars]").classList.toggle("on", !!m?.playing && ctx.settings.musicBars);
      $("[data-seek]").hidden = !m; $("[data-ctl]").hidden = !m;
      $("[data-pp]").innerHTML = m?.playing ? icons.pause : icons.play;
      $("[data-src]").textContent = m?.app ? SRC_NAME[m.app] ?? m.app : "";
      if (m && !dragging) setP(music.position(), m.duration);
    };
    const seekTo = (e: PointerEvent) => {
      const m = music.get(); if (!m) return;
      const r = track.getBoundingClientRect();
      const t = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * m.duration;
      setP(t, m.duration); return t;
    };
    track.addEventListener("pointerdown", (e) => { if (!music.get()) return; dragging = true; release = ctx.hold(); track.classList.add("drag"); player.classList.add("dragging"); track.setPointerCapture(e.pointerId); seekTo(e); });
    track.addEventListener("pointermove", (e) => { if (dragging) seekTo(e); });
    track.addEventListener("pointerup", (e) => {
      if (!dragging) return; dragging = false; track.classList.remove("drag"); player.classList.remove("dragging");
      const t = seekTo(e); if (t !== undefined) { music.command({ seek: t }); music.seekedTo(t); }
      release?.(); release = null;
    });
    el.querySelectorAll<HTMLButtonElement>("[data-c]").forEach((b) => b.addEventListener("click", () => music.command(b.dataset.c as "playpause" | "next" | "prev")));
    const offMusic = music.subscribe(render);
    const tick = () => { const m = music.get(); if (m && !dragging) setP(music.position(), m.duration); };

    const statsEl = $("[data-stats]"), xEl = $("[data-x]"), home_el = $(".home");
    let last: Stats | null = null;
    const drawX = () => {
      if (!ctx.expanded()) return;
      const ag = agentCounts(), tm = timerSummary();
      xEl.innerHTML = `<div class="xtile"><span class="label">CPU</span><b class="tnum" style="font-size:22px;font-weight:600">${last ? Math.round(last.cpu) : 0}%</b>${spark(hist.cpu, 100)}</div>
        <div class="xtile"><span class="label">Network</span><div class="tnum dim">↓ ${last ? rate(last.netDown) : "0"}<br>↑ ${last ? rate(last.netUp) : "0"}</div>${spark(hist.down)}</div>
        <div class="xtile"><span class="label">Right now</span><div class="today">
          <div><span class="dim">Agents</span><b>${ag.running + ag.waiting ? `${ag.running} running${ag.waiting ? `, ${ag.waiting} waiting` : ""}` : "None"}</b></div>
          <div><span class="dim">Timer</span><b class="tnum">${tm || "Off"}</b></div>
          <div><span class="dim">Clipboard</span><b>${clipCount()} ${clipCount() === 1 ? "item" : "items"}</b></div>
          <div><span class="dim">Shelf</span><b>${shelfCount()} ${shelfCount() === 1 ? "file" : "files"}</b></div></div></div>`;
    };
    const clockNow = () => {
      const d = new Date();
      return `<div class="clk"><b class="tnum">${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: ctx.settings.hour12 }).replace(/ ?[AP]M/i, "")}</b><span class="dim">${ctx.settings.hour12 ? d.toLocaleTimeString(undefined, { hour: "numeric", hour12: true }).replace(/[0-9 ]/g, "") : ""} ${d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span></div>`;
    };
    const drawSlot = () => {
      const mode = ctx.settings.homeSlot;
      home_el.classList.toggle("noslot", mode === "none"); statsEl.hidden = mode === "none";
      if (mode === "none") return;
      if (mode === "clock") { statsEl.innerHTML = clockNow(); return; }
      if (mode === "agents") {
        const rows = visibleRows().slice(0, 4);
        statsEl.innerHTML = `<span class="label">Agents</span>` + (rows.length ? rows.map((r) => `<div class="mini"><span class="mono sm" style="--h:${hue(r.agent.id)}">${mark(r.agent.id, r.agent.name)}<i class="dot ${r.state}"></i></span><span class="mt">${esc(r.agent.name)}</span><span class="dim">${r.state === "running" ? "Working" : r.state === "waiting" ? "Needs you" : "Idle"}</span></div>`).join("") : `<span class="dim">None running</span>`);
        return;
      }
      const s = last; if (!s) { statsEl.innerHTML = clockNow(); return; }
      const row = (k: string, v: string, p: number) => `<div class="stat"><div><span>${k}</span><b class="tnum">${v}</b></div><div class="meter${p > 0.85 ? " hot" : ""}"><i style="--p:${Math.min(1, p)}"></i></div></div>`;
      statsEl.innerHTML = row("CPU", `${Math.round(s.cpu)}%`, s.cpu / 100) + row("Memory", `${s.ramUsed.toFixed(1)} of ${s.ramTotal.toFixed(0)} GB`, s.ramUsed / s.ramTotal)
        + `<div class="stat"><div><span>Network</span><b class="tnum">↓ ${rate(s.netDown)}</b></div><div><span></span><span class="tnum">↑ ${rate(s.netUp)}</span></div></div>`;
    };
    const pollStats = async () => {
      const s = await bridge.stats(); if (!alive) return; last = s;
      if (s) { push(hist.cpu, s.cpu); push(hist.down, s.netDown); }
      drawSlot(); drawX();
    };
    const offAg = subscribeAgents(() => { if (ctx.settings.homeSlot === "agents") drawSlot(); });
    const offX = ctx.onExpand((on) => { if (on) drawX(); });
    // Adaptive loops: fast while open, slow while only the pill shows, stats only while open.
    let t2 = 0, t3 = 0;
    const loopStats = async () => { if (ctx.isOpen()) await pollStats(); if (alive) t2 = setTimeout(loopStats, ctx.isOpen() ? 2000 : 1000) as unknown as number; };
    const loopTick = () => { if (ctx.isOpen()) tick(); if (alive) t3 = setTimeout(loopTick, ctx.isOpen() ? 250 : 1500) as unknown as number; };
    render(); drawSlot(); loopStats(); loopTick();
    return () => { alive = false; clearTimeout(t2); clearTimeout(t3); offMusic(); offX(); offAg(); release?.(); };
  },
};
