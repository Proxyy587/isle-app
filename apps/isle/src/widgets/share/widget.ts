// The Share widget: a QR a phone scans, a code for another computer, who is connected, and what is moving between them.
import { bridge, type SharePeer, type Transfer } from "../../platform/bridge";
import type { PageCtx } from "../../pages/types";
import { glyph } from "../../shell/glyphs";
import { REMEASURE_EVENT } from "../../shell/events";
import { icons } from "../../shell/icons";
import { esc, holdWhileTyping } from "../../shell/ui";
import { register } from "../registry";
import { SAMPLE, isLink, nearest, over, qrSvg, says, status } from "./model";
import { send, sendText, share, use } from "./store";
import "./share.css";

const squares = (ctx: PageCtx) => ctx.settings.theme === "harbour" || ctx.settings.face === "pixel" || ctx.settings.roundness === 0;
const text = (el: Element, t: string) => { if (el.textContent !== t) el.textContent = t; };
const html = (el: Element & { was?: string }, h: string) => { if (el.was !== h) { el.was = h; el.innerHTML = h; } };

/** Rows that stay the same elements while their numbers change, so a press is never lost to a redraw. */
function keyed<T>(list: HTMLElement, items: T[], id: (t: T) => string, make: (t: T) => HTMLElement, fill: (el: HTMLElement, t: T) => void) {
  const had = new Map([...list.children].map((c) => [(c as HTMLElement).dataset.id!, c as HTMLElement]));
  items.forEach((t, i) => { const k = id(t); let el = had.get(k); if (!el) { el = make(t); el.dataset.id = k; } had.delete(k); fill(el, t); if (list.children[i] !== el) list.insertBefore(el, list.children[i] ?? null); });
  had.forEach((el) => el.remove());
}
const div = (cls: string, inner: string) => { const d = document.createElement("div"); d.className = cls; d.innerHTML = inner; return d; };
const names = (paths: string[]) => (paths.length === 1 ? paths[0]!.split(/[\\/]/).filter(Boolean).pop()! : `${paths.length} files`);

const peerRow = () => div("shr-peer", `<button type="button" class="shr-pickme"><span class="shr-ic"></span><span class="shr-t"><b></b><small></small></span></button><button type="button" class="chip sm pri" data-to></button><button type="button" class="ibtn" data-forget>${icons.x}</button><button type="button" class="chip sm shr-sure" data-sure></button>`);
function fillPeer(el: HTMLElement, p: SharePeer, now: { waiting: number; chosen: boolean; sure: boolean }) {
  html(el.querySelector(".shr-ic")!, glyph(p.phone ? "phone" : "computer")); text(el.querySelector("b")!, p.name); el.classList.toggle("off", !p.online && !p.wakes);
  text(el.querySelector("small")!, status(p, now.waiting)); el.classList.toggle("on", now.chosen); el.classList.toggle("sure", now.sure);
  const b = el.querySelector<HTMLButtonElement>("[data-to]")!; text(b, share.ready.length ? "Send here" : "Send files"); b.hidden = !p.online && !p.kept; b.title = p.online || p.wakes ? "" : `Goes when ${p.name} is near`; text(el.querySelector("[data-sure]")!, p.online || p.kept ? "Disconnect" : "Remove");
  const x = el.querySelector<HTMLElement>("[data-forget]")!; x.title = p.online || p.kept ? "Disconnect" : "Remove"; x.setAttribute("aria-label", `${x.title} ${p.name}`);
}
const moveRow = () => div("shr-move", `<span class="shr-ic"></span><span class="shr-t"><b></b><small class="tnum"></small></span><span class="shr-do"></span><div class="meter"><i></i></div>`);
function fillMove(el: HTMLElement, t: Transfer) {
  html(el.querySelector(".shr-ic")!, glyph(t.text != null ? "message" : t.state === "done" ? "check" : t.state === "failed" ? "alert" : t.incoming ? "receive" : "send")); el.dataset.s = t.state;
  const more = t.files - 1; text(el.querySelector("b")!, more > 0 && !/ more$/.test(t.title) ? `${t.title} and ${more} more` : t.title); text(el.querySelector("small")!, says(t));
  const chip = (what: string, word: string, pri = false) => `<button type="button" class="chip sm${pri ? " pri" : ""}" data-${what}>${word}</button>`;
  html(el.querySelector(".shr-do")!, t.state === "ask" ? chip("no", "Decline") + chip("yes", "Accept", true) : t.text != null && t.incoming ? chip("use", isLink(t.text) ? "Open" : "Copy") : t.state === "done" && t.incoming && t.paths.length ? chip("see", "Show") : over(t) ? "" : `<button type="button" class="ibtn" data-stop title="Stop" aria-label="Stop ${esc(t.title)}">${icons.x}</button>`);
  const m = el.querySelector<HTMLElement>(".meter")!; m.hidden = over(t) || t.state === "ask" || t.text != null || (t.state === "wait" && !t.done); m.firstElementChild!.setAttribute("style", `--p:${t.total ? t.done / t.total : 0}`);
}

export function mountShare(el: HTMLElement, ctx: PageCtx, size: string): () => void {
  const page = size === "f"; el.classList.add("shr", `shr-${size}`);
  el.innerHTML = `<div class="shr-top"><button type="button" class="shr-qr" ${page ? "tabindex=\"-1\"" : 'title="Make it larger"'} aria-label="A code to scan with a phone"></button>
      <div class="shr-side"><div class="shr-say"><b></b><span></span></div><div class="shr-code"><span>${size === "l" ? "Code for a computer" : "On another computer, open Share and type"}</span><b class="tnum"></b></div>
        <form class="shr-enter"><input class="w-input" placeholder="Code from another computer" aria-label="Code from another computer" autocomplete="off" spellcheck="false" maxlength="400"><button class="chip" type="submit">Connect</button></form><div class="shr-pick" hidden></div>
        <button type="button" class="wlink shr-own"></button></div></div>
    <div class="shr-ready" hidden><span></span><button type="button" class="ibtn" data-drop title="Do not send" aria-label="Do not send">${icons.x}</button></div>
    <div class="shr-peers"></div><form class="shr-words" hidden><input class="w-input" autocomplete="off" maxlength="200000"><button class="chip pri" type="submit">Send</button></form><div class="shr-moves"></div>
    <div class="shr-foot"><button type="button" class="chip sm" data-choose>${glyph("plus")}Choose files</button><button type="button" class="chip sm" data-another>${glyph("plus")}Add a device</button><span></span><button type="button" class="wlink" data-folder>Received files</button><button type="button" class="wlink" data-clear>Clear</button></div>
    <div class="shr-veil"></div>`;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector<T>(s)!, qr = q(".shr-qr"), input = q<HTMLInputElement>(".shr-enter input"), pick = q(".shr-pick"), words = q<HTMLFormElement>(".shr-words"), word_ = words.querySelector("input")!;
  const live = () => !ctx.preview && ctx.isOpen() && el.isConnected && !document.hidden;
  let word = "", typing = false;
  /** The code is only for somebody new: with devices that are known already it waits behind a button. */
  let adding = false, chosen = "", sure = "", sureAt = 0, count = -1;
  const known = () => !ctx.preview && share.to().length > 0, asks = () => !known() || adding;
  const to = () => share.to().find((p) => p.id === chosen) ?? share.to()[0];

  const draw = () => {
    const v = ctx.preview ? null : share.view, { ticket, why } = ctx.preview ? { ticket: null, why: "" } : share.offer, soft = !squares(ctx), off = why === "offline";
    const rows = ctx.preview ? SAMPLE : ticket?.qr;
    html(qr, rows ? qrSvg(rows, soft) : why ? glyph(off ? "wifi" : "alert") : ""); qr.classList.toggle("none", !rows); qr.classList.toggle("wait", !rows && !why); qr.classList.toggle("sq", !soft);
    text(q(".shr-say b"), off ? "Not on a network" : why ? "Sharing could not start" : size === "m" ? "Scan with phone" : "Scan with your phone");
    text(q(".shr-say span"), off ? "Turn on your phone's hotspot and connect this computer to it. Or join the same Wi-Fi." : why ? why : ticket?.own ? "Your phone warns once, as the page comes from this computer. Choose Details or Advanced, then continue." : page ? "The camera is enough: it opens a page, no app needed. Phone and computer share a Wi-Fi or a hotspot." : "No app needed");
    const code = ctx.preview ? "482 913" : ticket?.code?.replace(/^(\d{3})(\d{3})$/, "$1 $2"); q(".shr-code").hidden = !code; text(q(".shr-code b"), code ?? "");
    const own = q(".shr-own"); own.hidden = !ticket || (ticket.own && !share.own); text(own, share.own ? "Use the website again" : "Page does not open on the phone?");
    q(".shr-enter").hidden = !!why; if (why) pick.hidden = true;
    const moves = v?.transfers ?? [], order = share.to(), peers = ctx.preview ? [] : [...order, ...(v?.peers ?? []).filter((p) => !order.includes(p))], mine = to();
    if (count >= 0 && order.length > count) adding = false; count = order.length;
    el.classList.toggle("known", !asks()); el.classList.toggle("adding", adding && known());
    keyed(q(".shr-peers"), peers, (p) => p.id, peerRow, (row, p) => fillPeer(row, p, { waiting: moves.filter((t) => t.peer === p.id && !t.incoming && t.state === "wait").length, chosen: order.length > 1 && p === mine, sure: p.id === sure }));
    words.hidden = !mine; if (mine) { const say = `Message or link for ${mine.name}`; if (word_.placeholder !== say) { word_.placeholder = say; word_.setAttribute("aria-label", say); } }
    const add = q("[data-another]"); add.hidden = !known(); html(add, adding ? "Done" : `${glyph("plus")}Add a device`);
    keyed(q(".shr-moves"), page ? moves : moves.slice(0, 6), (t) => t.id, moveRow, fillMove);
    const r = q(".shr-ready"); r.hidden = !share.ready.length || !!ctx.preview; text(r.querySelector("span")!, share.ready.length ? `${names(share.ready)} ready. ${known() ? "Choose where to send it" : "Scan, and it goes to your phone"}` : "");
    q("[data-clear]").hidden = !moves.some(over); q("[data-folder]").hidden = !moves.some((t) => t.incoming && t.state === "done"); q("[data-choose]").hidden = known(); q(".shr-foot").hidden = [...q(".shr-foot").querySelectorAll("button")].every((b) => b.hidden);
    // Somebody is here: the code makes room for what is being sent.
    el.classList.toggle("met", moves.some((t) => t.state === "active" || t.state === "ask"));
    // The small one has room for a single thing: the code, or what is moving.
    if (size === "s" || size === "m") { const t = moves.find((x) => x.state === "active" || x.state === "ask"); el.classList.toggle("moving", !!t); }
    if (veil) drawVeil();
  };

  // ---- a phone in one hand: the QR stays in view although the pointer has left, until somebody connected or it was long enough
  let release: (() => void) | null = null, until = 0, was = false, before = "";
  const let_go = () => { release?.(); release = null; };
  const watch = page && !ctx.preview ? window.setInterval(() => {
    const on = live() && asks(), here = share.online().map((p) => p.id).join(); if (on && !was) { until = Date.now() + 180_000; before = here; release ??= ctx.hold(); }
    if (release && (!on || Date.now() > until || (here !== before && here.length > before.length))) let_go(); was = on;
  }, 300) : 0;
  const outside = page && !ctx.preview ? bridge.onOutside(let_go) : () => {};

  // ---- files held over the notch: one place per device, and the Shelf
  let veil: Target[] | null = null; const box = q(".shr-veil");
  const drawVeil = () => { html(box, veil!.map((t) => `<div class="shr-tile">${glyph(t.icon)}<b>${esc(t.name)}</b>${t.away ? "<small>Goes when it is near</small>" : ""}</div>`).join("") || `<div class="shr-tile">${glyph("send")}<b>Drop to choose it</b><small>Then scan the code, and it goes to your phone</small></div>`); };
  const over_ = (at: [number, number] | null): void => {
    if (!at) { veil = null; el.classList.remove("drag"); return; }
    veil = targets(); drawVeil(); el.classList.add("drag"); const i = nearest(at, [...box.children].map((c) => c.getBoundingClientRect())); [...box.children].forEach((c, k) => c.classList.toggle("on", k === i));
  };
  const dropped = (paths: string[], at: [number, number]): boolean => {
    const t = targets(); over_(at); const k = nearest(at, [...box.children].map((c) => c.getBoundingClientRect())); over_(null);
    if (!t.length) { share.setReady(paths); return true; } const to = t[k]; if (!to || to.id === "shelf") return false;
    ctx.haptic("success"); void send(to.id, paths); return true;
  };
  const me: Board = { el, live, over: over_, dropped }; if (!ctx.preview) boards.add(me);

  const connect = async (which?: string) => {
    const t = which ? word : input.value.trim(); if (!t || typing) return; word = t; typing = true; pick.hidden = false; html(pick, "Connecting…");
    try {
      const r = await bridge.share.enter(t, which);
      if (r.choose.length) html(pick, `<span>Which one?</span>${r.choose.map(([id, n]) => `<button type="button" class="chip sm" data-which="${esc(id)}">${esc(n)}</button>`).join("")}`);
      else { input.value = ""; pick.hidden = true; ctx.haptic("success"); const p = share.view?.peers.find((x) => x.id === r.peer); ctx.toast(p ? `Connected to ${p.name}` : "Connected"); if (r.peer && share.ready.length) void send(r.peer, share.takeReady()); }
    } catch (e) { html(pick, `<span class="bad">${esc(String(e))}</span>`); }
    typing = false;
  };
  const choose = async () => { const p = await bridge.chooseFiles(); return p; };
  const click = async (e: Event) => {
    const t = e.target as HTMLElement, at = (s: string) => t.closest<HTMLElement>(s), id = at("[data-id]")?.dataset.id ?? "";
    if (ctx.preview) return;
    if (!at("[data-sure]") && sure) { sure = ""; draw(); }
    if (at(".shr-qr")) { if (!page) ctx.goto("w:share"); }
    else if (at("[data-to]")) { if (share.ready.length) void send(id, share.takeReady()); else { const p = await choose(); void send(id, p); } }
    else if (at("[data-forget]")) { sure = id; const n = ++sureAt; draw(); setTimeout(() => { if (n === sureAt && sure) { sure = ""; draw(); } }, 4000); }
    else if (at("[data-sure]")) { sure = ""; bridge.share.forget(id); }
    else if (at(".shr-pickme")) { if (size === "s" || size === "m") void send(id, await choose()); else { chosen = id; draw(); if (page) word_.focus(); } }
    else if (at("[data-another]")) { adding = !adding; draw(); }
    else if (at("[data-use]")) { const t = share.view?.transfers.find((x) => x.id === id); if (t?.text != null) use(t.text); }
    else if (at("[data-yes]")) bridge.share.answer(id, true); else if (at("[data-no]")) bridge.share.answer(id, false); else if (at("[data-stop]")) bridge.share.stop(id);
    else if (at("[data-see]")) { const p = share.view?.transfers.find((x) => x.id === id)?.paths[0]; if (p) bridge.reveal(p); }
    else if (at("[data-choose]")) { const p = await choose(), on = share.to(); if (!p.length) return; if (on.length === 1) void send(on[0]!.id, p); else share.setReady(p); }
    else if (at("[data-drop]")) share.setReady([]);
    else if (at("[data-folder]")) { const f = share.view?.folder; if (f) bridge.open(f); }
    else if (at("[data-clear]")) bridge.share.clear();
    else if (at(".shr-own")) share.setOwn(!share.own);
    else if (at("[data-which]")) void connect(at("[data-which]")!.dataset.which);
  };
  const submit = (e: Event) => { e.preventDefault(); void connect(); };
  // Six digits are a whole code: no need to press anything.
  const typed = () => { pick.hidden = true; const d = input.value.replace(/\D/g, ""); if (/^[\d\s-]+$/.test(input.value) && d.length === 6) void connect(); };
  el.addEventListener("click", click); q(".shr-enter").addEventListener("submit", submit);
  words.addEventListener("submit", async (e) => { e.preventDefault(); const p = to(), t = word_.value; if (!p || !t.trim()) return; word_.value = ""; if (await sendText(p.id, t)) ctx.haptic("success"); else word_.value = t; }); input.addEventListener("input", typed);
  const drop = ctx.preview ? () => {} : holdWhileTyping(input, () => ctx.hold(), 20_000), drop2 = ctx.preview ? () => {} : holdWhileTyping(word_, () => ctx.hold(), 20_000), off = share.on(draw), hide = ctx.preview ? () => {} : share.show(() => live() && asks()); draw();
  const look = new MutationObserver(draw); look.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); // square dots or round ones
  // A row more or less: the island takes the new height, also while it was cut to fit the window.
  let tall = 0; const size_ = page ? new ResizeObserver(() => { if (el.offsetHeight !== tall) { tall = el.offsetHeight; dispatchEvent(new Event(REMEASURE_EVENT)); } }) : null; size_?.observe(el);
  return () => { off(); hide(); look.disconnect(); size_?.disconnect(); drop(); drop2(); clearInterval(watch); let_go(); outside(); boards.delete(me); el.removeEventListener("click", click); };
}

interface Target { id: string; name: string; away?: boolean; icon: "phone" | "computer" | "shelf" }
interface Board { el: HTMLElement; live(): boolean; over(at: [number, number] | null): void; dropped(paths: string[], at: [number, number]): boolean }
const boards = new Set<Board>();
let shelf: () => boolean = () => false;
const targets = (): Target[] => { const p = share.to().slice(0, 5).map((x) => ({ id: x.id, name: x.name, away: !x.online && !x.wakes, icon: x.phone ? "phone" as const : "computer" as const })); return p.length && shelf() ? [...p, { id: "shelf", name: "Keep on Shelf", icon: "shelf" }] : p; };
const front = () => [...boards].find((b) => b.live());
/** Share is what somebody is looking at. */
export const shareInView = () => !!front();
/** Files are held over the notch. True: Share shows where they can go. */
export function shareDrag(at: [number, number] | null): boolean { const b = front(); boards.forEach((x) => x.over(x === b ? at : null)); return !!b; }
/** Files were let go. False: not meant for a device, so they are for the Shelf. */
export function shareDrop(paths: string[], at: [number, number]): boolean { return front()?.dropped(paths, at) ?? false; }
export const shareShelf = (has: () => boolean) => { shelf = has; };

register({ id: "share", mount: mountShare });
