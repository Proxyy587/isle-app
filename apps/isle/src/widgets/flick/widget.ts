// Flick, the app beside Isle: find one of its tools and open it with the files at hand. Without Flick on this computer the
// page says how to get it, notices when it is there, and goes on with what was wanted.
import { shelfPicked } from "../../pages/shelf";
import type { PageCtx } from "../../pages/types";
import { bridge } from "../../platform/bridge";
import { esc, holdWhileTyping } from "../../shell/ui";
import { actionFor, find, GET, loadList, madeFor, popular, site, tool, tools, type Tool } from "../../flick/find";
import { send, type Send } from "../../flick/jobs";
import { nameOf } from "../../flick/moves";
import { register } from "../registry";
import "./flick.css";

let here: boolean | null = null, wanted: Send | null = null; const shown = new Set<() => void>();
/** Something was asked for and Flick is not here: the page opens with it in mind. */
export function wantFlick(s: Send) { here = false; wanted = s; shown.forEach((f) => f()); }
const filesOf = (l: string[]) => (l.length === 1 ? nameOf(l[0]!) : `${l.length} files`);

/** A tool, with the files picked on the shelf or ones they choose now. Tools that need no file open on Flick's site. */
export async function openTool(t: Tool, ctx: PageCtx) {
  if (!t.files) { bridge.open(site(t)); return; }
  const picked = shelfPicked(), l = actionFor(t, picked) ? picked : await bridge.chooseFiles(); if (!l.length) return;
  const action = actionFor(t, l); if (!action) { ctx.toast(t.two && l.length < 2 ? `${t.name} needs two files` : `${t.name} does not take that kind of file`); return; }
  const r = await send({ action, paths: l, label: t.name }); if (r.how === "sent") ctx.toast(`${t.name} is open in Flick`); else if (r.how === "bad") ctx.toast(r.why);
}

const STEPS: Record<"mac" | "win" | "linux", string[]> = {
  mac: ["Download it, open the file and drag Flick into Applications.", "Open Flick. If macOS says it could not check it, click Done.", "Then in System Settings, Privacy &amp; Security, scroll down and click Open Anyway."],
  win: ["Download it and run the file.", "If Windows says it protected your PC, click More info, then Run anyway.", "Open Flick once from the Start menu."],
  linux: ["Download the AppImage or the .deb.", "For the AppImage, allow it to run as a program in its properties.", "Open Flick once."],
};
const system = () => (/Mac/.test(navigator.platform) ? "mac" : /Win/.test(navigator.platform) ? "win" : "linux");
const card = (t: Tool) => `<button class="fk-t" data-tool="${t.id}"><b>${esc(t.name)}${t.files ? "" : "<i>In the browser</i>"}</b><span>${esc(t.about)}</span></button>`;

function page(el: HTMLElement, ctx: PageCtx): () => void {
  el.classList.add("fk"); let q = "", alive = true, free: (() => void) | null = null, was = "";
  const get = () => {
    el.innerHTML = `<div class="fk-get"><h3>Flick goes with Isle</h3><p>A free toolbox for PDFs, pictures, video and sound. Isle hands it your files, and what you save there comes back to your shelf.</p><ol>${STEPS[system()].map((s) => `<li>${s}</li>`).join("")}</ol><div class="fk-line"><button class="chip pri" data-get>Get Flick</button><span>${wanted ? `Then you can go on with ${esc(filesOf(wanted.paths))}.` : "This page notices when it is here."}</span></div></div>`;
  };
  const list = () => {
    const pick = shelfPicked(), part = (h: string, l: Tool[]) => (l.length ? `<h4>${h}</h4>${l.map(card).join("")}` : "");
    if (q.trim()) { const l = find(tools(), q); return l.length ? l.map(card).join("") : `<p class="fk-none">Nothing for that. Try another word.</p>`; }
    const fits = pick.length ? tools().filter((t) => madeFor(t, pick)).slice(0, 24) : []; return fits.length ? part(`For ${esc(filesOf(pick))}`, fits) : part("Wanted most", popular());
  };
  const home = () => {
    el.innerHTML = `${wanted ? `<div class="fk-on"><span>Flick is here.</span><button class="chip sm pri" data-on>Go on with ${esc(filesOf(wanted.paths))}</button></div>` : ""}<div class="fk-find"><input class="w-input" type="text" placeholder="What do you need? Sign a PDF, cut a video…" value="${esc(q)}" spellcheck="false" aria-label="Find a tool in Flick"></div><div class="fk-list">${list()}</div>`;
    const i = el.querySelector<HTMLInputElement>("input")!, l = el.querySelector<HTMLElement>(".fk-list")!; free?.(); free = holdWhileTyping(i, ctx.hold);
    i.addEventListener("input", () => { q = i.value; l.innerHTML = list(); l.scrollTop = 0; });
    i.addEventListener("keydown", (e) => { if (e.key === "Enter") l.querySelector<HTMLElement>("[data-tool]")?.click(); else if (e.key === "Escape" && q) { e.stopPropagation(); q = i.value = ""; l.innerHTML = list(); } });
  };
  const draw = () => { if (!alive || here === null) return; const now = `${here} ${wanted?.paths.join() ?? ""} ${shelfPicked().join()}`; if (now === was) return; was = now; if (here) home(); else { free?.(); free = null; get(); } };
  const check = async () => { const h = await bridge.shelf.flickHere(); if (h !== here) { here = h; } draw(); };
  const click = (ev: Event) => {
    if (ctx.preview) return; const t = ev.target as HTMLElement, id = t.closest<HTMLElement>("[data-tool]")?.dataset.tool;
    if (t.closest("[data-get]")) bridge.open(GET);
    else if (t.closest("[data-on]")) { const w = wanted; wanted = null; draw(); if (w) void send(w); }
    else if (id) { const x = tool(id); if (x) void openTool(x, ctx); }
  };
  el.addEventListener("click", click); shown.add(draw); void loadList().then(check); draw();
  // While it is missing this page looks for it; once it is here there is nothing to look for.
  const timer = setInterval(() => { if (ctx.isOpen() && !here) void check(); }, 2500);
  return () => { alive = false; clearInterval(timer); free?.(); shown.delete(draw); el.removeEventListener("click", click); };
}
register({ id: "flick", mount: (el, ctx) => page(el, ctx) });
