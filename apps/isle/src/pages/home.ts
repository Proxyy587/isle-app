import { music } from "../shell/music";
import { icons } from "../shell/icons";
import { esc } from "../shell/ui";
import { load, save } from "../shell/store";
import { activeIndex, cached, fetchLyrics, trackKey, type Lyr } from "../shell/lyrics";
import { mountBoard } from "../shell/board";
import { HOME_DEFAULT } from "../widgets/registry";
import { mountNow } from "./now";
import "../widgets/core";
import type { Page } from "./types";

const LYR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h7"/><circle cx="18" cy="16" r="2.4"/><path d="M20.4 16V9"/></svg>';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const NOTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>';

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
  id: "home", name: "Home", icon: "home", width: 380, xl: 680,
  mount(el, ctx) {
    const player0 = document.createElement("div"); player0.className = "player"; player0.dataset.player = "";
    player0.innerHTML = `<div class="prow">
          <div class="art" data-art>${NOTE}</div>
          <div class="meta"><b data-title>Nothing playing</b><span data-artist>Play something in any media app</span></div>
          <span class="bars" data-bars><s></s><s></s><s></s><s></s></span>
        </div>
        <div class="seek" data-seek hidden><span class="tnum" data-pos>0:00</span><div class="track" data-track><i></i></div><span class="tnum" data-dur>0:00</span></div>
        <div class="ctl" data-ctl hidden>
          <span class="lcell"><button class="ibtn lbtn" data-lbtn aria-label="Lyrics" aria-pressed="false" hidden>${LYR}</button><span class="src" data-src></span></span>
          <div class="mid">
            <button class="ibtn" data-c="prev" aria-label="Previous">${icons.prev}</button>
            <button class="ibtn pp" data-c="playpause" aria-label="Play or pause" data-pp>${icons.pause}</button>
            <button class="ibtn" data-c="next" aria-label="Next">${icons.next}</button>
          </div>
          <span class="rem tnum" data-rem></span>
        </div>`;
    const lyrNode = document.createElement("div"); lyrNode.className = "lyrics"; lyrNode.dataset.lyr = ""; lyrNode.hidden = true;
    const board = mountBoard(el, ctx, { id: "home", defaults: HOME_DEFAULT, lead: player0, leadName: "Now playing" });
    const offNow = mountNow(el, ctx);
    const home_el = el.querySelector<HTMLElement>(".board")!;
    const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
    const track = $("[data-track]"), player = player0;
    let dragging = false, release: (() => void) | null = null, alive = true, artSrc = "";

    const setP = (pos: number, dur: number) => {
      track.style.setProperty("--p", String(dur ? Math.min(1, pos / dur) : 0));
      $("[data-pos]").textContent = fmt(pos); $("[data-dur]").textContent = fmt(dur); $("[data-rem]").textContent = dur ? `-${fmt(Math.max(0, dur - pos))}` : "";
    };
    const render = () => {
      const m = music.get();
      $("[data-title]").textContent = m?.title ?? "Nothing playing";
      $("[data-artist]").textContent = m ? m.artist : "Play something in any media app";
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
      if (typeof placeLyrics === "function") placeLyrics();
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
    track.addEventListener("lostpointercapture", () => { dragging = false; track.classList.remove("drag"); player.classList.remove("dragging"); release?.(); release = null; }); // the system can take the pointer away mid-drag
    el.querySelectorAll<HTMLButtonElement>("[data-c]").forEach((b) => b.addEventListener("click", () => music.command(b.dataset.c as "playpause" | "next" | "prev")));
    const offMusic = music.subscribe(render);
    const tick = () => { const m = music.get(); if (m && !dragging) setP(music.position(), m.duration); syncLyrics(); };

    // ---- lyrics: a toggle in the control row; right of the player when the side slot is empty, else below it
    const lyrEl = lyrNode, lbtn = $<HTMLButtonElement>("[data-lbtn]");
    let lyrOn = load<boolean>("lyrics.on", false), lyrData: Lyr | null = null, lyrFor = "", lyrAct = -2, lyrAsk = false;
    const lyrShown = () => !!music.get() && ctx.settings.lyrics !== "off";
    const lyrLine = (i: number) => lyrEl.querySelector<HTMLElement>(`[data-i="${i}"]`);
    const placeLyrics = (force = false) => {
      const m = music.get(), show = lyrOn && lyrShown();
      lbtn.hidden = !lyrShown(); lbtn.setAttribute("aria-pressed", String(lyrOn));
      lyrEl.hidden = !show;
      const side = show && board.rightEmpty();
      board.row0.classList.toggle("lyr-side", side); home_el.classList.toggle("lyr-below", show && !side);
      if (show) { if (side) { if (lyrEl.parentElement !== board.row0) board.row0.append(lyrEl); } else if (lyrEl.previousElementSibling !== board.row0) board.row0.after(lyrEl); }
      if (!show || !m) return;
      const key = trackKey(m);
      if (ctx.settings.lyrics === "ask" && !cached(m)) {
        if (!lyrAsk || force) { lyrAsk = true; lyrEl.innerHTML = `<div class="lmsg"><b>Look up lyrics?</b><span class="dim">This sends the song title and artist to lrclib.net, an open lyrics service.</span><span class="chips"><button class="chip pri sm" data-allow>Allow</button><button class="chip sm" data-nolyr>Not now</button></span></div>`; lyrFor = ""; }
        return;
      }
      lyrAsk = false;
      if (lyrFor !== key || force) {
        lyrFor = key; lyrData = cached(m) ?? null; lyrAct = -2;
        if (!lyrData) { lyrEl.innerHTML = `<div class="lmsg"><span class="dim">Finding lyrics…</span></div>`; void fetchLyrics(m).then((r) => { if (lyrFor === key) { lyrData = r; paintLyrics(); } }); return; }
        paintLyrics();
      }
    };
    const paintLyrics = () => {
      const d = lyrData; if (!d) return;
      if (d.status === "error") { // offline or the service is down: say so and try again on its own
        lyrEl.innerHTML = `<div class="lmsg"><b>Couldn't reach the lyrics service</b><span class="dim">Trying again in a moment.</span></div>`;
        const key = lyrFor; setTimeout(() => { if (alive && lyrFor === key && lyrData === d) placeLyrics(true); }, 15_000); return;
      }
      if (d.status === "none") { lyrEl.innerHTML = `<div class="lmsg"><b>No lyrics for this song</b><span class="dim">LRCLIB has none for it yet.</span></div>`; return; }
      lyrEl.classList.toggle("plain", !d.synced);
      lyrEl.innerHTML = `<div class="llines">${d.lines.map((l, i) => `<p data-i="${i}">${esc(l.s) || "&nbsp;"}</p>`).join("")}</div>`;
      lyrAct = -2; syncLyrics();
    };
    const syncLyrics = () => {
      const d = lyrData; if (!d || d.status !== "ok" || !d.synced || lyrEl.hidden) return;
      const i = activeIndex(d.lines, music.position()); if (i === lyrAct) return;
      lyrLine(lyrAct)?.classList.remove("cur"); lyrAct = i;
      const el2 = lyrLine(i), box = lyrEl.querySelector<HTMLElement>(".llines"); if (!box) return;
      lyrEl.querySelectorAll(".past").forEach((n) => n.classList.remove("past")); for (let k = 0; k < i; k++) lyrLine(k)?.classList.add("past");
      if (el2) { el2.classList.add("cur"); box.style.transform = `translateY(${lyrEl.clientHeight / 2 - (el2.offsetTop + el2.offsetHeight / 2)}px)`; } else box.style.transform = `translateY(${lyrEl.clientHeight * 0.35}px)`;
    };
    new ResizeObserver(() => { lyrAct = -2; syncLyrics(); }).observe(lyrEl);
    lbtn.addEventListener("click", () => { lyrOn = !lyrOn; save("lyrics.on", lyrOn); ctx.haptic("tick"); placeLyrics(true); });
    lyrEl.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-allow]")) { ctx.update({ lyrics: "on" }); lyrFor = ""; lyrAsk = false; queueMicrotask(() => placeLyrics(true)); }
      else if (t.closest("[data-nolyr]")) { lyrOn = false; save("lyrics.on", false); placeLyrics(true); }
    });

    board.onChange(() => placeLyrics(true));
    let t3 = 0;
    const loopTick = () => { if (ctx.isOpen()) tick(); if (alive) t3 = setTimeout(loopTick, ctx.isOpen() ? 250 : 1500) as unknown as number; };
    render(); placeLyrics(true); loopTick();
    return () => { alive = false; clearTimeout(t3); offMusic(); offNow(); board.dispose(); release?.(); };
  },
};
