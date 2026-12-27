// Now playing: cover, title, a scrubber and the controls. Medium and Full draw straight on the island; Small is a card.
import { bridge, type MediaCommand } from "../platform/bridge";
import { icons } from "../shell/icons";
import { glyph } from "../shell/glyphs";
import { music } from "../shell/music";
import { pageOf, REPEAT_WORDS } from "../shell/music-model";
import { load, save } from "../shell/store";
import { esc } from "../shell/ui";
import { follow, lyricsView, type LyricsView } from "./lyrics-view";
import { printed } from "./harbour/dress";
import { WHOLE_EVENT } from "../shell/events";
import { register } from "./registry";
import "./player.css";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const NOTE = glyph("music");
/** The words of the song: lines with a note beside them. */
const LYR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h7"/><circle cx="18" cy="16" r="2.4"/><path d="M20.4 16V9"/></svg>';
const SRC_NAME: Record<string, string> = { Spotify: "Spotify", Music: "Apple Music", spotify: "Spotify", firefox: "Firefox", chrome: "Chrome", chromium: "Chromium", brave: "Brave", vlc: "VLC", rhythmbox: "Rhythmbox", mpv: "mpv" };

// A bright version of the cover's average colour, used flat on the progress bar and the wave. Cheap: an 8x8 canvas.
// `deep` is the same colour, dark enough for white words: the card is made of it.
function tint(img: HTMLImageElement): { art: string; deep: string } | null {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 8;
    const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]!; gg += d[i + 1]!; b += d[i + 2]!; }
    const n = d.length / 4, mix = (v: number) => Math.round(Math.min(255, v / n + (255 - v / n) * 0.38));
    const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / n, k = Math.min(1, 34 / Math.max(1, lum)), dark = (v: number) => Math.round((v / n) * k);
    return { art: `rgb(${mix(r)}, ${mix(gg)}, ${mix(b)})`, deep: `rgb(${dark(r)}, ${dark(gg)}, ${dark(b)})` };
  } catch { return null; }
}

register({
  id: "player",
  mount(el, ctx, size) {
    const small = size === "s";
    el.innerHTML = `<div class="player${small ? " psmall" : ""}" data-player><div class="prow">
          <div class="art" data-art>${NOTE}</div>
          <div class="meta"><b data-title></b><span data-artist></span></div>
          <span class="bars" data-bars><s></s><s></s><s></s><s></s></span>
        </div>
        <div class="seek" data-seek hidden><span class="tnum" data-pos>0:00</span><div class="track" data-track><i></i></div><span class="tnum" data-dur>0:00</span></div>
        <div class="ctl" data-ctl hidden>
          <span class="lcell"><button class="ibtn lbtn" data-lbtn aria-label="Lyrics" aria-pressed="false" hidden>${LYR}</button><span class="src" data-src></span></span>
          <div class="mid">
            <button class="ibtn xb" data-c="shuffle" aria-label="Shuffle" aria-pressed="false" hidden>${glyph("shuffle")}</button>
            <button class="ibtn" data-c="prev" aria-label="Previous">${icons.prev}</button>
            <button class="ibtn pp" data-c="playpause" aria-label="Play or pause" data-pp>${icons.pause}</button>
            <button class="ibtn" data-c="next" aria-label="Next">${icons.next}</button>
            <button class="ibtn xb" data-c="repeat" aria-label="Repeat" aria-pressed="false" hidden>${glyph("repeat")}</button>
          </div>
          <span class="rcell">
            <button class="ibtn xb xlink" data-link aria-label="Copy link to song" title="Copy link" hidden>${glyph("link")}</button>
            <button class="ibtn xb love" data-c="love" aria-label="Favourite" aria-pressed="false" hidden>${glyph("heart")}</button>
            <span class="rem tnum" data-rem></span>
          </span>
        </div></div>`;
    const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
    const player = $("[data-player]"), track = $("[data-track]"), lbtn = $("[data-lbtn]");
    let dragging = false, release: (() => void) | null = null, artSrc = "", artLook = "";
    // Lyrics are part of the player, from the button in the row: under it in the small view, beside it in the wide one. The button is always there. Next to a Lyrics
    // widget the words are on the screen already, so there the panel waits to be asked for, and that is not remembered for the other screens.
    let lyrOn = load<boolean>("lyrics.on", false), lyr: LyricsView | null = null, twin: boolean | null = null;
    const keep = () => { if (!twin) save("lyrics.on", lyrOn); };
    const placeLyrics = () => {
      const can = !small && !ctx.preview && !!music.get() && ctx.settings.lyrics !== "off";
      const beside = !!el.parentElement?.querySelector('[data-w="lyrics"]'); if (beside !== twin && el.parentElement) { twin = beside; lyrOn = !beside && load<boolean>("lyrics.on", false); }
      lbtn.hidden = !can; lbtn.setAttribute("aria-pressed", String(lyrOn));
      if (can && lyrOn) { if (!lyr) { lyr = lyricsView(ctx, () => { lyrOn = false; keep(); placeLyrics(); }); el.append(lyr.el); lyr.refresh(true); } else lyr.refresh(); }
      else { lyr?.dispose(); lyr = null; }
      if (el.classList.contains("haslyr") !== !!lyr) { el.classList.toggle("haslyr", !!lyr); el.dispatchEvent(new Event(WHOLE_EVENT, { bubbles: true })); }
    };
    const look = () => document.documentElement.dataset.theme ?? ""; // some themes redraw the cover
    const setP = (pos: number, dur: number) => {
      track.style.setProperty("--p", String(dur ? Math.min(1, pos / dur) : 0));
      $("[data-pos]").textContent = fmt(pos); $("[data-dur]").textContent = fmt(dur); $("[data-rem]").textContent = dur ? `-${fmt(Math.max(0, dur - pos))}` : "";
    };
    const link = $<HTMLButtonElement>("[data-link]"), cover = $("[data-art]"); let linkT = 0, rep = "";
    const xb = (c: string, on: boolean | null, title: string) => { const b = $(`[data-c=${c}]`); b.hidden = on === null; b.setAttribute("aria-pressed", String(!!on)); b.title = title; return b; };
    /** The smaller buttons: each is there only when this player can do it. */
    const renderMore = () => {
      const m = music.get(), r = m?.repeat ?? null, page = pageOf(m);
      xb("shuffle", m?.shuffle ?? null, m?.shuffle ? "Shuffle is on" : "Shuffle is off");
      xb("love", m?.loved ?? null, m?.loved ? "Remove from favourites" : "Add to favourites");
      const b = xb("repeat", r && r !== "off", r ? REPEAT_WORDS[r] : ""), g = r === "one" ? "repeatone" : "repeat"; b.setAttribute("aria-label", r === "one" ? "Repeat this song" : "Repeat");
      if (g !== rep) { rep = g; b.innerHTML = glyph(g); }
      link.hidden = !page;
      if (page) { cover.setAttribute("role", "button"); cover.tabIndex = 0; cover.title = "Open the song's page"; cover.setAttribute("aria-label", "Open the song's page"); }
      else for (const a of ["role", "tabindex", "title", "aria-label"]) cover.removeAttribute(a);
    };
    const openPage = () => { const page = pageOf(music.get()); if (page && !ctx.preview) bridge.open(page); };
    const render = () => {
      const m = music.get();
      $("[data-title]").textContent = m?.title ?? (music.can() ? "Nothing playing" : "Music is not available");
      $("[data-artist]").textContent = m ? m.artist : music.can() ? "Play something in any media app" : "This desktop does not share what is playing";
      const a = $("[data-art]"), src = music.art();
      if (src) {
        if (artSrc !== src || artLook !== look()) {
          artSrc = src; artLook = look(); a.innerHTML = `<img alt="" src="${esc(src)}">`;
          const img = a.querySelector("img")!; img.onload = () => {
            const c = tint(img); if (c) { player.style.setProperty("--art", c.art); player.style.setProperty("--deep", c.deep); }
            if (document.documentElement.dataset.theme === "pixel") { // chunky 28 px mosaic of the cover
              const cv = document.createElement("canvas"); cv.width = cv.height = 28; cv.getContext("2d")!.drawImage(img, 0, 0, 28, 28);
              img.onload = null; img.src = cv.toDataURL();
            }
            img.onload = null; if (img.src.startsWith("data:") || img.src.startsWith("blob:") || !/^https?:/.test(img.src) || new URL(img.src).origin === location.origin) printed(img);
          };
        }
      } else { artSrc = ""; a.innerHTML = NOTE; player.style.removeProperty("--art"); player.style.removeProperty("--deep"); }
      player.classList.toggle("hasart", !!src);
      $("[data-bars]").classList.toggle("on", !!m?.playing && ctx.settings.musicBars);
      $("[data-seek]").hidden = !m; $("[data-ctl]").hidden = !m;
      $("[data-pp]").innerHTML = m?.playing ? icons.pause : icons.play;
      $("[data-src]").textContent = m?.app ? SRC_NAME[m.app] ?? m.app : "";
      if (m && !dragging) setP(music.position(), m.duration);
      renderMore(); placeLyrics();
    };
    const seekTo = (e: PointerEvent) => {
      const m = music.get(); if (!m) return;
      const r = track.getBoundingClientRect(), t = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * m.duration;
      setP(t, m.duration); return t;
    };
    const drop = () => { dragging = false; track.classList.remove("drag"); player.classList.remove("dragging"); release?.(); release = null; };
    track.addEventListener("pointerdown", (e) => { if (!music.get()) return; dragging = true; release = ctx.hold(); track.classList.add("drag"); player.classList.add("dragging"); track.setPointerCapture(e.pointerId); seekTo(e); });
    track.addEventListener("pointermove", (e) => { if (dragging) seekTo(e); });
    track.addEventListener("pointerup", (e) => { if (!dragging) return; const t = seekTo(e); drop(); if (t !== undefined) { music.command({ seek: t }); music.seekedTo(t); } });
    track.addEventListener("lostpointercapture", drop); // the system can take the pointer away mid-drag
    el.querySelectorAll<HTMLButtonElement>("[data-c]").forEach((b) => b.addEventListener("click", () => music.command(b.dataset.c as MediaCommand)));
    link.addEventListener("click", () => {
      const page = pageOf(music.get()); if (!page) return;
      bridge.copy(page); ctx.toast("Link copied"); link.innerHTML = glyph("check"); link.classList.add("did");
      clearTimeout(linkT); linkT = setTimeout(() => { link.innerHTML = glyph("link"); link.classList.remove("did"); }, 1400) as unknown as number;
    });
    cover.addEventListener("click", openPage);
    cover.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPage(); } });
    lbtn.addEventListener("click", () => { lyrOn = !lyrOn; keep(); ctx.haptic("tick"); placeLyrics(); });
    render();
    const off = music.subscribe(render), stop = follow(ctx, () => { const m = music.get(); if (artSrc && artLook !== look()) render(); if (m && !dragging) setP(music.position(), m.duration); lyr?.sync(); });
    queueMicrotask(placeLyrics); // once its neighbours are on the grid
    return () => { clearTimeout(linkT); off(); stop(); lyr?.dispose(); release?.(); };
  },
});
