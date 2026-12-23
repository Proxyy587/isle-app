// The lyrics panel: the song's words with the line being sung in the middle. The player can show it under itself, and it
// is a widget of its own. Lyrics come from lrclib.net and only after the person said yes (settings: Lyrics).
import type { PageCtx } from "../pages/types";
import { activeIndex, cached, fetchLyrics, trackKey, type Lyr } from "../shell/lyrics";
import { music } from "../shell/music";
import { esc } from "../shell/ui";

export interface LyricsView { el: HTMLElement; refresh(force?: boolean): void; sync(): void; dispose(): void }

export function lyricsView(ctx: PageCtx, onDecline?: () => void): LyricsView {
  const el = document.createElement("div"); el.className = "lyrics";
  let data: Lyr | null = null, forKey = "", act = -2, asking = false, alive = true;
  const msg = (b: string, s = "", more = "") => { el.classList.remove("plain"); el.innerHTML = `<div class="lmsg">${b ? `<b>${b}</b>` : ""}${s ? `<span class="dim">${s}</span>` : ""}${more}</div>`; };
  const line = (i: number) => el.querySelector<HTMLElement>(`[data-i="${i}"]`);
  const sync = () => {
    const d = data; if (!d || d.status !== "ok" || !d.synced || !el.isConnected || el.hidden) return;
    const i = activeIndex(d.lines, music.position()); if (i === act) return;
    act = i; const cur = line(i), box = el.querySelector<HTMLElement>(".llines"); if (!box) return;
    box.querySelectorAll<HTMLElement>("p").forEach((p, k) => { p.classList.toggle("cur", k === i); p.classList.toggle("past", k < i); });
    box.style.transform = `translateY(${cur ? el.clientHeight / 2 - (cur.offsetTop + cur.offsetHeight / 2) : el.clientHeight * 0.35}px)`;
  };
  const paint = () => {
    const d = data; if (!d) return;
    if (d.status === "error") { // offline or the service is down: say so and try again on its own
      msg("Couldn't reach the lyrics service", "Trying again in a moment.");
      const key = forKey; setTimeout(() => { if (alive && forKey === key && data === d) refresh(true); }, 15_000); return;
    }
    if (d.status === "none") { msg("No lyrics for this song", "LRCLIB has none for it yet."); return; }
    el.classList.toggle("plain", !d.synced);
    el.innerHTML = `<div class="llines">${d.lines.map((l, i) => `<p data-i="${i}">${esc(l.s) || "&nbsp;"}</p>`).join("")}</div>`;
    act = -2; sync();
  };
  const refresh = (force = false) => {
    if (ctx.preview) { el.innerHTML = `<div class="llines" style="top:50%;translate:0 -50%"><p class="past">The line before</p><p class="cur">The line being sung</p><p>And the next one</p></div>`; return; }
    const m = music.get();
    if (ctx.settings.lyrics === "off") { forKey = ""; msg("Lyrics are off", "Turn them on in Settings, Music."); return; }
    if (!m) { forKey = ""; data = null; asking = false; msg("Nothing playing", "The words show here while a song plays."); return; }
    if (ctx.settings.lyrics === "ask" && !cached(m)) {
      if (!asking || force) { asking = true; forKey = ""; msg("Look up lyrics?", "Sends the song title and artist to lrclib.net, an open lyrics service.", `<span class="chips"><button class="chip pri sm" data-allow>Allow</button>${onDecline ? `<button class="chip sm" data-nolyr>Not now</button>` : ""}</span>`); }
      return;
    }
    asking = false; const key = trackKey(m); if (forKey === key && !force) return;
    forKey = key; data = cached(m) ?? null; act = -2;
    if (data) { paint(); return; }
    msg("", "Finding lyrics…"); void fetchLyrics(m).then((r) => { if (alive && forKey === key) { data = r; paint(); } });
  };
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-allow]")) { ctx.update({ lyrics: "on" }); refresh(true); } else if (t.closest("[data-nolyr]")) onDecline?.();
  });
  const ro = new ResizeObserver(() => { act = -2; sync(); }); ro.observe(el);
  return { el, refresh, sync, dispose() { alive = false; ro.disconnect(); el.remove(); } };
}
/** Follow the song while the island is open; idle otherwise. Returns stop. */
export function follow(ctx: PageCtx, f: () => void): () => void {
  let t = 0, alive = true;
  const loop = () => { if (ctx.isOpen()) f(); if (alive) t = setTimeout(loop, ctx.isOpen() ? 250 : 1500) as unknown as number; };
  loop(); return () => { alive = false; clearTimeout(t); };
}
