import { bridge } from "../platform/bridge";
import { load, save } from "../shell/store";
import { BLACK, WHITE, contrast, grade, parseColour, pushRecent, shades, toHex, toHslString, toRgbString, type RGB } from "./colour-model";
import { copyText, defineTool, svg } from "./kit";

declare global { interface Window { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } } }

// Colour: pick from the screen (macOS, via the system's own tools; or the browser's eye dropper), type a colour, copy it
// as hex / rgb / hsl, check contrast and keep the last picks.
defineTool({
  id: "colour", name: "Colour", tint: "#8a3a6a", sub: "Pick, copy and check contrast",
  icon: svg('<path d="M14.5 5.5l4 4-8.2 8.2H6.3v-4z"/><path d="M13 7l4 4"/>'),
  open({ body, ctx }) {
    let recent = load<string[]>("colour.recent", []);
    let cur: RGB = parseColour(recent[0] ?? "") ?? { r: 90, g: 120, b: 220 };
    body.innerHTML = `
      <div class="tp-row"><button class="tp-sw" data-sw style="width:48px;height:48px;border-radius:14px" aria-label="Current colour"></button><div class="tp-card" style="flex:1"><b class="tnum" data-hex style="color:var(--ink);font-size:15px"></b><span class="tp-note" data-ct></span></div></div>
      <div class="tp-row"><button class="chip sm pri" data-pick>Pick from screen</button><input class="tp-in" data-in placeholder="Type #hex, rgb() or hsl()" style="flex:1;width:auto" aria-label="Colour"></div>
      <div class="tp-note" data-msg></div>
      <div class="tp-row"><button class="chip sm" data-c="hex">Copy hex</button><button class="chip sm" data-c="rgb">Copy rgb</button><button class="chip sm" data-c="hsl">Copy hsl</button></div>
      <div class="tp-note">Shades</div><div class="tp-swatches" data-shades></div>
      <div class="tp-note">Recent</div><div class="tp-swatches" data-recent></div>`;
    const q = <T extends HTMLElement>(s: string) => body.querySelector<T>(s)!;
    const fmt = { hex: () => toHex(cur), rgb: () => toRgbString(cur), hsl: () => toHslString(cur) };
    const sw = (hex: string) => `<button class="tp-sw" data-set="${hex}" style="background:${hex}" aria-label="${hex}"></button>`;
    const paint = () => {
      const hex = toHex(cur); q("[data-sw]").style.background = hex; q("[data-hex]").textContent = `${hex}  ·  ${toRgbString(cur)}`;
      const w = contrast(cur, WHITE), b = contrast(cur, BLACK);
      q("[data-ct]").textContent = `White text ${w.toFixed(2)}:1 ${grade(w)}  ·  Black text ${b.toFixed(2)}:1 ${grade(b)}`;
      q("[data-shades]").innerHTML = shades(cur).map(sw).join("");
      q("[data-recent]").innerHTML = recent.length ? recent.map(sw).join("") : `<span class="tp-note">Nothing picked yet</span>`;
    };
    const take = (c: RGB, remember = true) => { cur = c; if (remember) { recent = pushRecent(recent, toHex(c)); save("colour.recent", recent); } q("[data-msg]").textContent = ""; paint(); };
    body.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, set = t.closest<HTMLElement>("[data-set]"), c = t.closest<HTMLElement>("[data-c]");
      if (set) { const p = parseColour(set.dataset.set!); if (p) take(p); }
      if (c) copyText(ctx, fmt[c.dataset.c as keyof typeof fmt](), `Copied ${c.dataset.c}`);
    });
    q<HTMLInputElement>("[data-in]").addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const p = parseColour((e.target as HTMLInputElement).value); if (p) { take(p); (e.target as HTMLInputElement).value = ""; } else q("[data-msg]").textContent = "That is not a colour. Try #3a7bd5 or rgb(58, 123, 213)";
    });
    q("[data-pick]").addEventListener("click", async () => {
      const msg = q("[data-msg]");
      if (window.EyeDropper) { try { const r = await new window.EyeDropper().open(); const p = parseColour(r.sRGBHex); if (p) take(p); } catch { /* cancelled */ } return; }
      if (!bridge.native) { msg.textContent = "Screen picking needs the Isle app. Type a colour instead."; return; }
      for (let i = 3; i > 0; i--) { msg.textContent = `Move the pointer over a colour… ${i}`; await new Promise((r) => setTimeout(r, 1000)); if (!body.isConnected) return; }
      const hex = await bridge.pickColour(); const p = hex ? parseColour(hex) : null;
      if (p) take(p); else msg.textContent = "Could not read the screen. On a Mac, allow Isle under Privacy & Security > Screen Recording, or type a colour.";
    });
    paint();
  },
});
