// What the notch knows about sharing: the devices, what is moving, and the QR while somebody looks at it. The work itself is
// done in Rust (src-tauri/src/share); nothing there starts before Share is opened, or a computer connected earlier comes by.
import { bridge, type ShareTicket, type ShareView } from "../../platform/bridge";
import type { PageCtx } from "../../pages/types";
import { bytes, isLink, moving, news, reachable } from "./model";

type Offer = { ticket: ShareTicket | null; /** "offline", or what else went wrong. */ why: string };
let view: ShareView | null = null, offer: Offer = { ticket: null, why: "" }, ready: string[] = [], own = false, before: ShareView | null = null;
const subs = new Set<() => void>(), tell = () => subs.forEach((s) => s());
/** Whoever shows the QR right now. With nobody left the code ends. */
const seen = new Set<() => boolean>();
let timer = 0, asked = 0, made = -1, busy = false, open = false;

const look = async () => {
  const on = [...seen].some((s) => s());
  if (!on) { if (open) { open = false; asked = 0; bridge.share.close(); } return; }
  const now = Date.now(), due = !open || now - asked > (offer.why ? 3000 : 60_000) || (view !== null && view.invite !== made);
  if (!due || busy) return;
  busy = true; open = true; asked = now;
  try { if (!view) take(await bridge.share.view()); made = view?.invite ?? -1; offer = { ticket: await bridge.share.invite(own), why: "" }; }
  catch (e) { offer = { ticket: null, why: String(e) }; }
  busy = false; tell();
};
function take(v: ShareView) {
  const met = view ? v.peers.filter((p) => p.phone && p.online && !view!.peers.some((q) => q.id === p.id)) : [];
  view = v; heard?.(v); tell();
  if (met.length && ready.length) void send(met[0]!.id, take_ready()); // chosen first and scanned then: off it goes
}
const take_ready = () => { const r = ready; ready = []; return r; };
let heard: ((v: ShareView) => void) | null = null, said: ((t: string) => void) | null = null;

export async function send(peer: string, paths: string[]) {
  if (!paths.length) return;
  try { await bridge.share.send(peer, paths); } catch (e) { said?.(String(e)); }
}
export async function sendText(peer: string, text: string): Promise<boolean> {
  try { await bridge.share.text(peer, text); return true; } catch (e) { said?.(String(e)); return false; }
}
/** A message from a phone: a link opens, anything else goes to the clipboard. */
export function use(text: string) { if (isLink(text)) bridge.open(text.trim()); else { bridge.copy(text); said?.("Copied"); } }
export const share = {
  get view() { return view; }, get offer() { return offer; },
  /** Files chosen before there was anybody to send them to. */
  get ready() { return ready; }, setReady(p: string[]) { ready = p; tell(); }, takeReady() { const r = take_ready(); tell(); return r; },
  /** The phone opens the page from this computer instead of the website. */
  get own() { return own; }, setOwn(on: boolean) { own = on; asked = 0; void look(); },
  online: () => view?.peers.filter((p) => p.online) ?? [],
  /** Everybody something can be sent to, also those who are away. */
  to: () => reachable(view?.peers ?? []),
  on(cb: () => void) { subs.add(cb); return () => { subs.delete(cb); }; },
  /** Keeps the QR valid while `visible` says somebody can see it. */
  show(visible: () => boolean) {
    seen.add(visible); timer ||= window.setInterval(() => void look(), 400); void look();
    return () => { seen.delete(visible); if (!seen.size) { clearInterval(timer); timer = 0; } void look(); };
  },
};

/** Once, at the start: listen, and say in the closed notch what is on its way and what came. `here`: Share is in view. `open`:
 * opens the notch there. */
export function startShare(ctx: PageCtx, here: () => boolean, open: () => void) {
  said = (t) => ctx.toast(t);
  heard = (v) => {
    const m = moving(v), wants = v.transfers.find((t) => t.state === "ask"); ctx.live("share", !!m || !!wants, wants ? "ask" : m ? `${m.incoming ? "in" : "out"} ${m.percent}` : "");
    if (v.ask !== ctx.settings.shareAsk) bridge.share.ask(ctx.settings.shareAsk);
    if (before && !here()) for (const p of v.peers) if (p.phone && p.kept && !before.peers.some((q) => q.id === p.id)) ctx.glance?.({ id: "share", icon: "phone", label: p.name, value: "Connected", text: `${p.name} stays connected until you end it`, tone: "ok", ms: 4500, loud: true, press: () => open() });
    for (const t of news(before, v)) {
      if (here()) continue;
      if (t.text != null) { const say = t.text; if (t.state === "done" && t.incoming) ctx.glance?.({ id: "share", icon: "message", label: t.from.split(" ")[0], value: isLink(say) ? "Open link" : "Copy", text: t.title, tone: "ok", ms: 7000, loud: true, press: () => use(say) }); continue; } const what = t.files === 1 ? "1 file" : `${t.files} files`;
      if (t.state === "ask") ctx.glance?.({ id: "share", icon: "receive", label: t.from.split(" ")[0], value: "Accept?", text: `${t.from} wants to send ${what}, ${bytes(t.total)}`, ms: 8000, loud: true, press: () => open() });
      else if (t.state === "done") ctx.glance?.({ id: "share", icon: t.incoming ? "receive" : "send", label: what, value: t.incoming ? "Received" : "Sent", text: t.incoming ? `Received ${what} from ${t.from}` : `Sent ${what} to ${t.from}`, tone: "ok", ms: 4500, loud: true, press: () => { const p = t.incoming && t.paths[0]; if (p) bridge.reveal(p); else open(); } });
      else ctx.glance?.({ id: "share", icon: "alert", label: t.incoming ? "Not received" : "Not sent", value: "!", text: t.why || "The files did not get through", tone: "warn", ms: 4500, loud: true, press: () => open() });
    }
    before = v;
  };
  bridge.share.onView(take);
  // "Send with Isle" in Finder: to the one device there is, or to the one that is chosen now.
  bridge.share.onGiven(async (paths) => {
    if (!view) try { take(await bridge.share.view()); } catch { /* said when Share opens */ }
    const to = share.to(), what = paths.length === 1 ? paths[0]!.split(/[\\/]/).filter(Boolean).pop()! : `${paths.length} files`;
    if (to.length !== 1) { share.setReady(paths); open(); return; }
    ctx.glance?.({ id: "share", icon: "send", label: to[0]!.name, value: "Sending", text: `${what} to ${to[0]!.name}`, tone: "ok", ms: 2500, loud: true, press: () => open() });
    void send(to[0]!.id, paths);
  });
}
