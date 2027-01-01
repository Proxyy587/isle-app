import { esc, holdWhileTyping } from "../../shell/ui";
import { icons } from "../../shell/icons";
import { voiceMark } from "../../shell/voicemark";
import { diary, type Entry } from "../../voice/diary";
import { register } from "../registry";
import "./skipper.css";

// Skipper, the one who does things: type to it or press the microphone. What it does is shown at the foot of the island,
// the same as when it is spoken to. In the wide view, also what it did lately.
export const ASK_EVENT = "isle:ask";
export const askSkipper = (what: { text?: string; mic?: boolean }) => dispatchEvent(new CustomEvent(ASK_EVENT, { detail: what }));
const ago = (at: number) => { const m = Math.floor((Date.now() - at) / 6e4); return m < 1 ? "now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };
const row = (e: Entry) => `<button class="sk-l" data-again="${esc(e.said)}" title="Ask again"><span>${esc(e.said)}</span><em>${esc(e.how === "bad" ? "Did not work" : e.how === "stopped" ? "Stopped" : e.say || e.did[e.did.length - 1] || "")}</em><small>${ago(e.at)}</small></button>`;

register({
  id: "skipper",
  mount(el, ctx, size) {
    el.classList.add("sk"); el.dataset.size = size;
    el.innerHTML = `<div class="sk-top">${voiceMark("talk")}<b>Skipper</b><span>Type it or say it, and it gets done</span></div><form class="sk-in"><input type="text" placeholder="Ask, or say what to do" aria-label="Ask Skipper" autocomplete="off" spellcheck="true" maxlength="2000"><button class="ibtn sk-mic" type="button" data-mic aria-label="Speak" title="Speak">${icons.mic}</button></form><div class="sk-list" hidden></div>`;
    const input = el.querySelector("input")!, list = el.querySelector<HTMLElement>(".sk-list")!, release = holdWhileTyping(input, ctx.hold);
    const draw = () => { const l = ctx.expanded() || size === "l" ? diary().filter((e) => e.said && !e.by && e.how !== "run").reverse().slice(0, 5) : []; const html = l.length ? `<h4>Lately</h4>${l.map(row).join("")}` : ""; if (list.innerHTML !== html) list.innerHTML = html; list.hidden = !html; };
    const ask = (text: string) => { const t = text.trim(); if (!t || ctx.preview) return; ctx.haptic("tick"); askSkipper({ text: t }); };
    el.querySelector("form")!.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); input.value = ""; });
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, again = t.closest<HTMLElement>("[data-again]");
      if (t.closest("[data-mic]")) { if (!ctx.preview) askSkipper({ mic: true }); }
      else if (again) { input.value = again.dataset.again!; input.focus(); } // to look at first, and change
    });
    const off = ctx.onExpand(draw), t = setInterval(() => { if (ctx.isOpen()) draw(); }, 4000); draw();
    return () => { off(); clearInterval(t); release(); };
  },
});
