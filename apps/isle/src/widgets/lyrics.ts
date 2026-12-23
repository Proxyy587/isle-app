import { music } from "../shell/music";
import { follow, lyricsView } from "./lyrics-view";
import { register } from "./registry";

register({
  id: "lyrics",
  mount(el, ctx) {
    const v = lyricsView(ctx); el.classList.add("lyrcard"); el.append(v.el);
    v.refresh(true);
    const off = music.subscribe(() => v.refresh()), stop = follow(ctx, () => { v.refresh(); v.sync(); });
    return () => { off(); stop(); v.dispose(); };
  },
});
