import { bridge, type Battery, type Disk, type Stats } from "../platform/bridge";
import { esc } from "../shell/ui";
import { dots, memoryParts, type MemApp } from "./dial";
import { register } from "./registry";
import { Ring, diskShares, gb, healthLabel, rate, sparkPath } from "./series";
import "./thismac.css";

// "This Mac" and "System": the memory as dots, coloured by the app that has it, and the rest of the computer beside it.
// Samples live only in memory while the widget is mounted; nothing is saved. Windows and Linux show whatever the OS gives.
const CAP = 30, W = 100, H = 22;
const line = (vals: number[], max?: number) => sparkPath(vals, W, H, { max, cap: CAP });

function memory(s: Stats, apps: MemApp[], cols: number, rows: number, legend: boolean): string {
  const parts = memoryParts(s.ramUsed, s.ramTotal, apps), say = parts.map((p) => `${p.name} ${gb(p.gb)}`).join(", ");
  return `<div class="tm-mem"><div class="tm-h"><span class="w-head">Memory</span><span class="tnum"><b>${s.ramUsed.toFixed(1)}</b> of ${s.ramTotal.toFixed(0)} GB</span></div>
    <div role="img" aria-label="${esc(say)}">${dots(parts.map((p) => p.part), cols, rows)}</div>
    ${legend ? `<div class="tm-key">${parts.map((p, i) => `<span title="${esc(p.name)}: ${gb(p.gb)}"><i class="${i === parts.length - 1 ? "o" : `a${i}`}"></i><em>${esc(p.name === "Everything else" ? "Other" : p.name)}</em></span>`).join("")}</div>` : ""}</div>`;
}
/** As many dots as fit in the width, so they keep their size when the card grows. */
const across = (el: HTMLElement, share: number, less: number, dot: number, normal: number) => (el.clientWidth ? Math.max(12, Math.min(60, Math.round(((el.clientWidth - less) * share) / dot))) : normal);
/** Ask every 2 s while the island is open; what changes slowly every half minute, who has the memory every quarter. */
function watch(el: HTMLElement, isOpen: () => boolean, slowly: boolean, draw: (s: Stats | null, apps: MemApp[], disk: Disk | null, bat: Battery | null) => void): () => void {
  let alive = true, t = 0, n = 0, apps: MemApp[] = [], disk: Disk | null = null, bat: Battery | null = null, last: Stats | null = null;
  const loop = async () => {
    if (isOpen()) {
      if (n % 8 === 0) void bridge.memoryApps().then((a) => { if (!alive) return; apps = a; if (last) draw(last, apps, disk, bat); });
      if (slowly && n % 15 === 0) [disk, bat] = await Promise.all([bridge.disk(), bridge.battery()]);
      n++; last = await bridge.stats(); if (!alive) return; draw(last, apps, disk, bat);
    }
    if (alive) t = window.setTimeout(loop, 2000);
  };
  void loop();
  const ro = new ResizeObserver(() => { if (last) draw(last, apps, disk, bat); }); ro.observe(el); // the dots are counted to fit the width
  return () => { alive = false; clearTimeout(t); ro.disconnect(); };
}
const NONE = `<span class="w-empty">Not available here</span>`;
const row = (k: string, v: string, p: number | null, hot = false) => `<div class="tm-row${hot ? " hot" : ""}"><span>${k}</span><b class="tnum">${v}</b>${p === null ? "" : `<i class="tm-bar"><u style="width:${(Math.min(1, Math.max(0, p)) * 100).toFixed(1)}%"></u></i>`}</div>`;
/** Draws in a layer of its own: a theme may have put a picture on the card. */
const put = (card: HTMLElement) => { const el = document.createElement("div"); el.className = "tm-in"; card.append(el); let html = ""; return (h: string) => { if (h !== html) { html = h; el.innerHTML = h; } }; };

register({
  id: "system",
  mount(el, ctx, size) {
    const show = put(el), wide = size === "m"; el.classList.add("tm");
    return watch(el, () => ctx.isOpen(), false, (s, apps) => show(!s ? `<div class="w-head">System</div>${NONE}` : wide
      ? `<div class="tm-two">${memory(s, apps, across(el, 0.555, 50, 9.3, 24), 7, true)}<div class="tm-rows">${row("CPU", `${Math.round(s.cpu)}%`, s.cpu / 100, s.cpu > 85)}${row("Down", rate(s.netDown), null)}${row("Up", rate(s.netUp), null)}</div></div>`
      : `${memory(s, apps, across(el, 1, 28, 10.6, 18), 6, false)}<div class="tm-foot"><span>CPU <b class="tnum">${Math.round(s.cpu)}%</b></span><span>Down <b class="tnum">${rate(s.netDown)}</b></span></div>`));
  },
});

register({
  id: "thismac",
  mount(el, ctx, size) {
    const show = put(el), full = size === "f", cpu = new Ring(CAP), mem = new Ring(CAP), down = new Ring(CAP), up = new Ring(CAP); let seen: Stats | null = null;
    el.classList.add("tm");
    return watch(el, () => ctx.isOpen(), true, (s, apps, disk, bat) => {
      if (s && s !== seen) { seen = s; cpu.push(s.cpu); mem.push(s.ramTotal > 0 ? (s.ramUsed / s.ramTotal) * 100 : 0); down.push(s.netDown); up.push(s.netUp); }
      const d = disk && diskShares(disk), p = bat && Math.round(bat.percent), c = s ? Math.round(s.cpu) : 0;
      const rows = (s ? row("CPU", `${c}%`, c / 100, c > 85) : "") + (disk && d ? row("Disk", `${gb(disk.free)} free`, d.used, d.used > 0.9) : "") + (bat && p !== null ? row("Battery", `${p}%${bat.charging ? ", charging" : ""}`, p / 100, p <= 15 && !bat.charging) : "") + (s && !full ? row("Network", rate(s.netDown), null) : "");
      if (!rows) { show(`<div class="w-head">This Mac</div>${NONE}`); return; }
      const nmax = Math.max(1e5, ...down.values, ...up.values), card = (k: string, v: string, a: string, b = "") => `<div class="tm-card"><span>${k}</span><b class="tnum">${v}</b><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${a}"/>${b ? `<path class="b" d="${b}"/>` : ""}</svg></div>`;
      const note = bat ? [healthLabel(bat.health) && `Battery health ${healthLabel(bat.health)}`, bat.cycles != null && `${bat.cycles} cycles`, disk && `Disk ${gb(disk.total)}`].filter(Boolean).join(" · ") : "";
      show(`<div class="tm-two">${s ? memory(s, apps, full ? 24 : across(el, 0.555, 50, 9.3, 24), 7, true) : ""}<div class="tm-rows">${rows}</div></div>${full && s ? `<div class="tm-grid">${card("CPU", `${c}%`, line(cpu.values, 100))}${card("Memory", `${Math.round(mem.last)}%`, line(mem.values, 100))}${card("Network", rate(s.netDown), line(down.values, nmax), line(up.values, nmax))}</div>${note ? `<span class="tm-note">${note}</span>` : ""}` : ""}`);
    });
  },
});
