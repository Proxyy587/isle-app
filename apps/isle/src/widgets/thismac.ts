import { bridge, type Battery, type Disk, type Stats } from "../platform/bridge";
import { register } from "./registry";
import { Ring, diskShares, gb, healthLabel, rate, sparkPath } from "./series";
import "./thismac.css";

// "This Mac": disk, battery, and live CPU / memory / network cards with a thin sparkline of the last minute.
// Samples live only in memory while the widget is mounted; nothing is saved. Windows and Linux show whatever the OS gives.
const CAP = 30, W = 100, H = 22;
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="11" rx="2.4"/><path d="M8 20h8M12 16v4"/></svg>';
const line = (vals: number[], max?: number) => sparkPath(vals, W, H, { max, cap: CAP });

register({
  id: "thismac", name: "This Mac", tint: "#2f6b57", size: "wide", icon: ICON,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-head">This Mac</div><div class="w-body tm" data-b><span class="w-empty">Not available here</span></div>`;
    const b = el.querySelector<HTMLElement>("[data-b]")!;
    const cpu = new Ring(CAP), mem = new Ring(CAP), down = new Ring(CAP), up = new Ring(CAP);
    let alive = true, t = 0, last: Stats | null = null, disk: Disk | null = null, bat: Battery | null = null, slow = 0;

    const bar = (used: number, free: number, hot: boolean, label: string) => `<div class="tm-seg${hot ? " hot" : ""}" role="img" aria-label="${label}"><i class="u" style="flex-grow:${used}"></i><i class="f" style="flex-grow:${free}"></i></div>`;
    const diskRow = () => {
      if (!disk) return "";
      const s = diskShares(disk);
      return `<div class="tm-row"><span>Disk</span>${bar(s.used, s.free, s.used > 0.9, `${Math.round(s.used * 100)}% used`)}<b class="tnum">${gb(disk.free)} free</b></div>`;
    };
    const batRow = () => {
      if (!bat) return "";
      const p = Math.round(bat.percent);
      return `<div class="tm-row"><span>Battery</span>${bar(p, 100 - p, p <= 15 && !bat.charging, `${p}% charged`)}<b class="tnum">${p}%${bat.charging ? " ⚡" : ""}</b></div>`;
    };
    const batBits = () => {
      if (!bat) return "";
      const bits = [healthLabel(bat.health) && `Battery health ${healthLabel(bat.health)}`, bat.cycles != null && `${bat.cycles} cycles`, disk && `Disk ${gb(disk.total)}`].filter(Boolean).join(" · ");
      return bits ? `<span class="tm-note">${bits}</span>` : "";
    };
    const cards = () => {
      if (!last) return "";
      const c = Math.round(last.cpu), m = last.ramTotal > 0 ? last.ramUsed / last.ramTotal : 0;
      const nmax = Math.max(1e5, ...down.values, ...up.values);
      return `<div class="tm-grid">
        <div class="tm-card${c > 85 ? " hot" : ""}"><div><span>CPU</span><b class="tnum">${c}%</b></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${line(cpu.values, 100)}"/></svg></div>
        <div class="tm-card${m > 0.9 ? " hot" : ""}" title="${last.ramUsed.toFixed(1)} of ${last.ramTotal.toFixed(0)} GB"><div><span>Memory</span><b class="tnum">${Math.round(m * 100)}%</b></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${line(mem.values, 100)}"/></svg></div>
        <div class="tm-card" title="Down ${rate(last.netDown)}, up ${rate(last.netUp)}"><div><span>Network</span><b class="tnum">${rate(last.netDown)}</b></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${line(down.values, nmax)}"/><path class="b" d="${line(up.values, nmax)}"/></svg></div>
      </div>`;
    };
    let html = "";
    const draw = () => {
      const next = diskRow() + batRow() + cards() + batBits();
      const out = next || `<span class="w-empty">Not available here</span>`;
      if (out !== html) { html = out; b.innerHTML = out; }
    };
    const loop = async () => {
      if (ctx.isOpen()) {
        if (slow-- <= 0) { slow = 14; const [d, x] = await Promise.all([bridge.disk(), bridge.battery()]); disk = d; bat = x; } // these change slowly: every ~30 s
        const s = await bridge.stats();
        if (!alive) return;
        if (s) { last = s; cpu.push(s.cpu); mem.push(s.ramTotal > 0 ? (s.ramUsed / s.ramTotal) * 100 : 0); down.push(s.netDown); up.push(s.netUp); }
        draw();
      }
      if (alive) t = window.setTimeout(loop, 2000);
    };
    void loop();
    return () => { alive = false; clearTimeout(t); };
  },
});
