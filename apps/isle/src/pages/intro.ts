import type { Page } from "./types";

// The launch intro: not a tab. Letters arrive one by one, blur to sharp. Own wording and timing (docs/isle/originality.md).
export const introPage: Page = {
  id: "intro", name: "Isle", icon: "home", width: 260,
  mount(el) {
    el.innerHTML = `<div class="intro" aria-label="Isle">${[..."Isle"].map((c, i) => `<span style="animation-delay:${160 + i * 110}ms">${c}</span>`).join("")}</div>`;
    return () => {};
  },
};
