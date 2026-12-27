// "Send feedback", as a dialog that takes the whole island: what it is about, the words, pictures, and an email for an answer.
// Nothing leaves this computer before Send is pressed, and the foot of the dialog says what goes along. What was written
// stays while Isle runs, so somebody can close it, take a screenshot and come back.
import { bridge } from "../platform/bridge";
import { glyph } from "../shell/glyphs";
import { screens } from "../shell/screenstore";
import { esc, holdWhileTyping } from "../shell/ui";
import { KINDS, MAX_BYTES, MAX_PICTURES, MAX_TEXT, bytesOf, emailOk, fit } from "./feedback-model";
import type { Page } from "./types";

const empty = () => ({ kind: "idea", text: "", email: "", pictures: [] as string[] });
let draft = empty(), busy = false;
/** What the next one is about, when it was picked before the dialog opens. */
export const feedbackAbout = (kind: string) => { if (!busy && KINDS.some(([id]) => id === kind)) draft.kind = kind; };
/** The open dialog, for files that are dragged over the island. */
let view: { over(on: boolean): void; add(paths: string[]): void } | null = null;
/** True when the dialog takes them. */
export const feedbackDrag = (on: boolean) => { view?.over(on); return !!view; };
export const feedbackDrop = (paths: string[]) => { view?.add(paths); return !!view; };

/** Smaller, and drawn anew: where and when a photo was taken does not go along. */
async function shrink(src: string): Promise<string> {
  const img = new Image(); img.src = src;
  try { await img.decode(); } catch { throw "This picture cannot be opened here. Try a PNG or JPEG"; }
  let [w, h] = fit(img.naturalWidth || 800, img.naturalHeight || 800);
  const c = document.createElement("canvas");
  for (let q = 0.86; ; q = Math.max(0.6, q - 0.1)) {
    c.width = w; c.height = h; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    const out = c.toDataURL("image/jpeg", q); if (bytesOf(out) <= MAX_BYTES) return out;
    if (q <= 0.6) { w = Math.max(1, Math.round(w * 0.8)); h = Math.max(1, Math.round(h * 0.8)); }
  }
}
const readFile = (f: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no("Could not read that picture"); r.readAsDataURL(f); });

export const feedbackPage: Page = {
  id: "feedback", name: "Send feedback", icon: "message", width: 560, alone: true,
  mount(el, ctx) {
    let version = "", sent = false, gone = false, doneT = 0;
    el.innerHTML = `<div class="fb" role="dialog" aria-label="Send feedback"><header class="fb-hd"><i>${glyph("message")}</i><div><b>Send feedback</b><span>It goes straight to the people who make Isle</span></div><button type="button" class="ibtn" data-close aria-label="Close">${glyph("x")}</button></header>
      <div class="seg sm plain fb-kind" role="radiogroup" aria-label="What is it about?">${KINDS.map(([id, n]) => `<button type="button" role="radio" data-kind="${id}">${n}</button>`).join("")}</div>
      <div class="fb-box"><textarea data-words maxlength="${MAX_TEXT}" aria-label="Your feedback" spellcheck="true"></textarea><div class="fb-pics" data-pics></div></div>
      <label class="fb-mail"><span>Email</span><input class="stext" data-email type="email" inputmode="email" maxlength="200" placeholder="Only if you want an answer" autocomplete="email" spellcheck="false"></label>
      <footer class="fb-ft"><span data-note aria-live="polite"></span><button type="button" class="chip pri" data-send>Send</button></footer></div>`;
    const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!, root = q(".fb"), words = q<HTMLTextAreaElement>("[data-words]"), mail = q<HTMLInputElement>("[data-email]"), send = q<HTMLButtonElement>("[data-send]"), note = q("[data-note]"), pics = q("[data-pics]");
    words.value = draft.text; mail.value = draft.email;
    const say = (t = "", bad = false) => { note.textContent = t || `Also sent: the Isle version${version ? ` (${version})` : ""}, your system and chip`; note.classList.toggle("bad", bad); };
    const paint = () => {
      root.querySelectorAll<HTMLElement>("[data-kind]").forEach((b) => { const on = b.dataset.kind === draft.kind; b.setAttribute("aria-selected", String(on)); b.setAttribute("aria-checked", String(on)); });
      words.placeholder = KINDS.find(([id]) => id === draft.kind)![2];
      send.disabled = busy || !draft.text.trim(); send.textContent = busy ? "Sending…" : "Send"; words.readOnly = mail.readOnly = busy;
    };
    const paintPics = () => {
      const n = draft.pictures.length;
      pics.innerHTML = draft.pictures.map((p, i) => `<span class="fb-pic"><img alt="Picture ${i + 1}" src="${esc(p)}"><button type="button" data-out="${i}" aria-label="Remove picture ${i + 1}">${glyph("x")}</button></span>`).join("")
        + (n < MAX_PICTURES ? `<button type="button" class="fb-add" data-add>${glyph("plus")}<span>${n ? "" : "Add pictures"}</span></button>${n ? "" : `<small>or paste, or drop them here</small>`}` : "");
    };
    /** One after the other, so that a stack of photos never sits in memory all at once. */
    const add = async (list: (() => Promise<string>)[]) => {
      if (busy || sent) return; say(); let full = false;
      for (const get of list) {
        if (draft.pictures.length >= MAX_PICTURES) { full = true; break; }
        try { const p = await shrink(await get()); if (draft.pictures.length < MAX_PICTURES) draft.pictures.push(p); else full = true; } catch (e) { if (!gone) say(String(e), true); }
        if (!gone) paintPics();
      }
      if (full && !gone) say(`Up to ${MAX_PICTURES} pictures`, true);
    };
    const addPaths = (paths: string[]) => add(paths.map((p) => () => bridge.feedback.picture(p)));
    const close = () => { if (!busy) ctx.goto(screens.ids()[0]!); };
    const submit = async () => {
      if (busy || sent) return;
      if (!draft.text.trim()) { words.focus(); return; }
      if (!emailOk(draft.email)) { say("That email does not look right", true); mail.focus(); return; }
      busy = true; paint(); say(); const free = ctx.hold();
      try {
        await bridge.feedback.send({ kind: draft.kind, text: draft.text.trim(), email: draft.email.trim(), pictures: draft.pictures.map((p) => p.slice(p.indexOf(",") + 1)) });
        const mailed = !!draft.email.trim(); draft = empty(); busy = false; ctx.haptic("success");
        if (gone) { ctx.toast("Feedback sent"); return; }
        sent = true; root.innerHTML = `<div class="fb-done" role="status"><i>${glyph("check")}</i><b>Thank you</b><span>${mailed ? "We read everything, and will write if we have an answer." : "We read everything."}</span></div>`;
        doneT = setTimeout(close, 2600) as unknown as number;
      } catch (e) { busy = false; if (gone) ctx.toast("Feedback was not sent"); else { paint(); say(String(e), true); } } finally { setTimeout(free, gone ? 0 : 4000); } // long enough to read how it went, wherever the pointer is
    };
    paint(); paintPics(); say(); bridge.version().then((v) => { version = v; if (!gone && !sent && !note.classList.contains("bad")) say(); }).catch(() => {});

    const drops = [holdWhileTyping(words, ctx.hold, 20_000), holdWhileTyping(mail, ctx.hold, 20_000)];
    words.addEventListener("input", () => { draft.text = words.value; paint(); });
    mail.addEventListener("input", () => { draft.email = mail.value; if (note.classList.contains("bad")) say(); });
    root.addEventListener("click", async (e) => {
      const t = e.target as HTMLElement, kind = t.closest<HTMLElement>("[data-kind]"), out = t.closest<HTMLElement>("[data-out]");
      if (t.closest("[data-close]")) close();
      else if (busy) return;
      else if (kind) { draft.kind = kind.dataset.kind!; paint(); }
      else if (out) { draft.pictures.splice(Number(out.dataset.out), 1); paintPics(); say(); }
      else if (t.closest("[data-send]")) void submit();
      else if (t.closest("[data-add]")) { const free = ctx.hold(); try { await addPaths(await bridge.chooseFiles()); } finally { free(); } }
    });
    root.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.items ?? [])].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()).filter((x) => !!x); if (f.length) { e.preventDefault(); void add(f.map((x) => () => readFile(x))); } });
    const key = (e: KeyboardEvent) => { if (!ctx.isOpen()) return; if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); } };
    window.addEventListener("keydown", key, true);
    view = { over: (on) => root.classList.toggle("over", on && !busy), add: (p) => { root.classList.remove("over"); void addPaths(p); } };
    const mine = view, focus = setTimeout(() => { if (ctx.isOpen()) words.focus({ preventScroll: true }); }, 350);
    return () => { gone = true; if (view === mine) view = null; clearTimeout(doneT); clearTimeout(focus); drops.forEach((d) => d()); window.removeEventListener("keydown", key, true); };
  },
};
