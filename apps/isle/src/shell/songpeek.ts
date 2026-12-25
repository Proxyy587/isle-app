// A new song is shown for a moment: cover and title.
import type { PageCtx } from "../pages/types";
import { music } from "./music";
import { Peek, songKey } from "./music-model";

export function startSongPeek(ctx: PageCtx) {
  let peek: Peek | null = null, timer = 0;
  const look = () => {
    clearTimeout(timer);
    const first = music.first(); if (first === null) return;
    peek ??= new Peek(first);
    const m = music.get(), next = peek.look(performance.now(), songKey(m), !!m?.playing, music.artReady());
    if (typeof next === "number") timer = setTimeout(look, next + 5) as unknown as number;
    else if (next === "show" && m?.title && ctx.settings.songGlance && ctx.settings.musicActivity !== "off" && !ctx.isOpen()) ctx.glance?.({ id: "song", icon: "music", image: (music.artReady() && music.art()) || undefined, label: m.title, sub: m.artist, ms: 2600 });
  };
  music.subscribe(look); look();
}
