import { load } from "../shell/store";
import { copyText, defineTool, svg } from "./kit";
import { TRANSFORMS } from "./transform-model";

interface ClipItem { text: string; kind?: string; img?: string }
const SAMPLE = '{"name":"Isle","tags":["notch","tools"],"open":true}';

// Transform: take clipboard text, pick a transform, copy the result with one tap. Local only; JWTs are decoded, never verified.
defineTool({
  id: "transform", name: "Transform", tint: "#5b2aa6", sub: "Clean up what you copied",
  icon: svg('<path d="M5 8h11M13 5l3 3-3 3M19 16H8M11 13l-3 3 3 3"/>'),
  open({ body, ctx }) {
    const last = load<ClipItem[]>("clipboard", []).find((i) => !i.img && i.text?.trim())?.text ?? "";
    body.innerHTML = `
      <textarea class="tp-ta" data-in placeholder="Paste or type text here" spellcheck="false" style="height:72px"></textarea>
      <div class="tp-row"><button class="chip sm" data-paste>Paste from clipboard</button><button class="chip sm" data-sample>Try a sample</button></div>
      <div class="chips" data-chips>${TRANSFORMS.map((t) => `<button class="chip sm" data-t="${t.id}">${t.label}</button>`).join("")}</div>
      <div class="tp-card" data-card hidden><div class="tp-out" data-out></div><div class="tp-row"><button class="chip sm pri" data-copy>Copy result</button><button class="chip sm" data-use>Use as input</button></div></div>
      <div class="tp-note" data-msg></div>`;
    const q = <T extends HTMLElement>(s: string) => body.querySelector<T>(s)!, ta = q<HTMLTextAreaElement>("[data-in]"), card = q("[data-card]"), out = q("[data-out]"), msg = q("[data-msg]");
    let result = "";
    ta.value = last; if (!last) msg.textContent = "Your clipboard is empty. Copy some text, then press Paste.";
    const run = (id: string) => {
      const t = TRANSFORMS.find((x) => x.id === id)!;
      if (!ta.value.trim()) { msg.textContent = "Nothing to transform yet. Paste or type some text."; card.hidden = true; return; }
      try { result = t.run(ta.value); out.textContent = result; card.hidden = false; msg.textContent = ""; copyText(ctx, result, `${t.label}: copied`); }
      catch (e) { card.hidden = true; msg.textContent = (e as Error).message; }
    };
    body.addEventListener("click", async (e) => {
      const t = e.target as HTMLElement, b = t.closest<HTMLElement>("[data-t]");
      if (b) run(b.dataset.t!);
      else if (t.closest("[data-copy]")) copyText(ctx, result);
      else if (t.closest("[data-use]")) { ta.value = result; card.hidden = true; }
      else if (t.closest("[data-sample]")) { ta.value = SAMPLE; msg.textContent = ""; }
      else if (t.closest("[data-paste]")) {
        try { const x = await navigator.clipboard.readText(); if (x.trim()) { ta.value = x; msg.textContent = ""; } else msg.textContent = "Your clipboard is empty. Copy some text first."; }
        catch { msg.textContent = last ? "Could not read the clipboard. Showing the last thing Isle saw." : "Could not read the clipboard. Paste into the box with ⌘V or Ctrl+V."; if (last) ta.value = last; }
      }
    });
  },
});
