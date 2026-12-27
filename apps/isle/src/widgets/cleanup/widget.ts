import { bridge } from "../../platform/bridge";
import { register } from "../registry";
import { esc } from "../../shell/ui";
import { amount, chosen, cleaner, sum, type CleanReport } from "./store";
import "./cleanup.css";

// "Clean up": how full the disk is, what can go, one button. The larger sizes also show big files and the apps that take
// the most memory. Everything it clears comes back by itself when it is needed (clean.rs), so one press is enough; the
// Trash is the exception and asks a second time.
const HOT = 0.9;
register({
  id: "cleanup",
  mount(el, ctx, size) {
    const off = new Set<string>(); let state: "" | "run" | "trash?" | "trash" = "", said = "", alive = true, saidT = 0;
    el.classList.add("cu"); el.dataset.size = size; el.innerHTML = `<div class="w-top"><span class="w-head">Clean up</span><button class="wlink" data-again title="Look again">Look again</button></div><div class="w-body cu-b"></div>`;
    const b = el.querySelector<HTMLElement>(".cu-b")!, again = el.querySelector<HTMLButtonElement>("[data-again]")!;
    const wanted = (r: CleanReport) => r.groups.filter((g) => !off.has(g.id));
    const row = (r: CleanReport) => r.groups.map((g) => { const on = !off.has(g.id); return `<button class="cu-r" role="checkbox" aria-checked="${on}" data-g="${g.id}" title="${esc(g.about)}"><i></i><span>${esc(g.name)}<small>${esc(g.about)}</small></span><b class="tnum">${amount(g.bytes)}</b></button>`; }).join("");
    let html = "";
    const draw = () => {
      if (!alive) return; const r = cleaner.get(), used = r?.total ? 1 - r.free / r.total : 0, l = r ? wanted(r) : [], n = sum(l);
      const go = state === "run" ? "Cleaning…" : !r ? "Looking…" : n ? `Clean ${amount(n)}` : "Nothing to clean";
      const out = `<div class="cu-top"><div class="cu-free"><b class="tnum">${r ? amount(r.free) : "–"}</b><span>${said || (r ? `free of ${amount(r.total)}` : "Looking around")}</span></div><button class="chip sm${n && state !== "run" ? " pri" : ""}" data-go${!r || !n || state === "run" ? " disabled" : ""}>${go}</button></div>`
        + `<div class="cu-bar${used > HOT ? " hot" : ""}" role="img" aria-label="${Math.round(used * 100)}% of the disk is used"><i style="width:${(used - (r?.total ? n / r.total : 0)) * 100}%"></i><i class="can" style="width:${r?.total ? (n / r.total) * 100 : 0}%"></i></div>`
        + (r ? `<div class="cu-list">${row(r)}<button class="cu-r cu-t" data-trash><i></i><span>${state === "trash?" ? "Empty it for good?" : "Trash"}<small>What is in it cannot be brought back afterwards</small></span><b>${state === "trash?" ? "Yes, empty" : state === "trash" ? "Emptying…" : r.trash ? amount(r.trash) : "Empty…"}</b></button></div>`
          + `<div class="cu-more">${r.big.length ? `<div><h4>Big files</h4>${r.big.slice(0, 4).map((f) => `<button class="cu-f" data-show="${esc(f.path)}" title="Show ${esc(f.path)}"><span>${esc(f.path.split(/[\\/]/).pop() ?? "")}</span><b class="tnum">${amount(f.bytes)}</b></button>`).join("")}</div>` : ""}${r.busy.length ? `<div><h4>Most memory</h4>${r.busy.slice(0, 4).map((a) => `<button class="cu-f" data-quit="${esc(a.name)}" title="Quit ${esc(a.name)}"><span>${esc(a.name)}</span><b class="tnum">${amount(a.bytes)}</b><em>Quit</em></button>`).join("")}</div>` : ""}</div>` : "");
      if (out !== html) { html = out; b.innerHTML = out; } again.disabled = cleaner.busy; again.textContent = cleaner.busy ? "Looking…" : "Look again";
    };
    const tell = (t: string) => { said = t; draw(); clearTimeout(saidT); saidT = setTimeout(() => { said = ""; draw(); }, 6000) as unknown as number; };
    el.addEventListener("click", async (e) => {
      const t = e.target as HTMLElement, g = t.closest<HTMLElement>("[data-g]"), r = cleaner.get();
      if (state === "trash?" && !t.closest("[data-trash]")) { state = ""; draw(); }
      if (t.closest("[data-again]")) { void cleaner.scan(true).catch(() => {}); return; }
      if (g) { const id = g.dataset.g!; if (!off.delete(id)) off.add(id); ctx.haptic("tick"); draw(); return; }
      if (t.closest("[data-go]") && r && state !== "run") {
        state = "run"; draw(); try { const f = await cleaner.run(chosen(r).filter((x) => !off.has(x.id)).map((x) => x.id)); state = ""; ctx.haptic("success"); tell(done(f)); } catch (err) { state = ""; tell(""); ctx.toast(String(err)); } return;
      }
      if (t.closest("[data-trash]") && state !== "trash") { if (state !== "trash?") { state = "trash?"; draw(); return; } state = "trash"; draw(); try { await cleaner.trash(); state = ""; tell("The Trash is empty"); } catch (err) { state = ""; draw(); ctx.toast(String(err)); } return; }
      const show = t.closest<HTMLElement>("[data-show]"), quit = t.closest<HTMLElement>("[data-quit]");
      if (show) { bridge.assist.files.open(show.dataset.show!, true).catch((err) => ctx.toast(String(err))); return; }
      if (quit) { bridge.assist.quitApp(quit.dataset.quit!).then((n) => { ctx.toast(`Quit ${n}`); setTimeout(() => void cleaner.scan(true).catch(() => {}), 1500); }).catch((err) => ctx.toast(String(err))); }
    });
    const un = cleaner.on(draw); draw();
    // It looks when somebody looks at it, not before: that costs the disk something.
    const see = () => { if (ctx.isOpen()) void cleaner.scan().catch(() => {}); }; see(); const t = setInterval(see, 5000);
    return () => { alive = false; un(); clearInterval(t); clearTimeout(saidT); };
  },
});
/** "Freed 3.1 GB, and 0.4 GB went to the Trash". */
export const done = (f: { bytes: number; trashed: number; left: number }): string => [f.bytes ? `Freed ${amount(f.bytes)}` : "", f.trashed ? `${f.bytes ? "and " : ""}${amount(f.trashed)} went to the Trash` : ""].filter(Boolean).join(", ") || "Nothing had to go";
