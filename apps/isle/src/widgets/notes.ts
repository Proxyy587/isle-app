import { load, save } from "../shell/store";
import { holdWhileTyping } from "../shell/ui";
import { register } from "./registry";

/** Add a line to the notepad from outside the widget (voice). */
export function appendNote(text: string) {
  const cur = load<string>("note", "");
  save("note", (cur.trim() ? cur.replace(/\s+$/, "") + "\n" : "") + text.slice(0, 2000));
  window.dispatchEvent(new Event("isle:note"));
}

register({
  id: "notes",
  mount(el, ctx) {
    let timer = 0, dirty = false;
    const keep = () => { if (dirty) { dirty = false; save("note", ta.value); } }; // only what was typed here: an untouched copy must never overwrite a newer note
    el.innerHTML = `<div class="w-head">Notepad</div><div class="w-sub tnum" data-date></div><textarea class="w-note" placeholder="Write something" aria-label="Notepad" spellcheck="false"></textarea><div class="w-sub tnum" data-count></div>`;
    const ta = el.querySelector("textarea")!, count = el.querySelector<HTMLElement>("[data-count]")!;
    el.querySelector<HTMLElement>("[data-date]")!.textContent = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    ta.value = load<string>("note", "");
    const n = () => { const w = ta.value.trim() ? ta.value.trim().split(/\s+/).length : 0; count.textContent = `${w} ${w === 1 ? "word" : "words"}`; };
    ta.addEventListener("input", () => { dirty = true; n(); clearTimeout(timer); timer = setTimeout(keep, 400) as unknown as number; });
    const release = holdWhileTyping(ta, ctx.hold); ta.addEventListener("blur", keep);
    n();
    const reload = () => { ta.value = load<string>("note", ""); n(); };
    window.addEventListener("isle:note", reload);
    return () => { keep(); release(); clearTimeout(timer); window.removeEventListener("isle:note", reload); };
  },
});
