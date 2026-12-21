// The dock: a rounded black pill of page tabs. Only the active tab shows its name; the others are icons. The active one
// grows and the old one shrinks together (a spring-shaped CSS transition, see springCurve), so it reads as one sliding motion.
// Each tab's tooltip names its shortcut. Arrow keys inside the dock move between tabs.

export interface DockItem { id: string; icon: string; title: string }
export interface Dock { el: HTMLElement; set(id: string | null): void }

/** Alt+1 .. Alt+9 jump to the tab in that position (Option on a Mac). */
export function shortcutLabel(index: number, mac: boolean): string { return `${mac ? "⌥" : "Alt+"}${index + 1}`; }
/** Which tab the Alt+digit key means, or -1. Pure so it is tested. */
export function tabForKey(key: string, count: number): number { const n = /^[1-9]$/.test(key) ? Number(key) - 1 : -1; return n >= 0 && n < count ? n : -1; }
/** The neighbouring tab for an arrow key, staying inside the list. */
export function dockNeighbour(ids: string[], from: string | null, dir: 1 | -1): string | null {
  const at = from ? ids.indexOf(from) : -1, n = at < 0 ? (dir > 0 ? 0 : ids.length - 1) : at + dir;
  return n >= 0 && n < ids.length ? ids[n]! : null;
}
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function dock(items: DockItem[], value: string | null, onChange: (id: string) => void): Dock {
  const el = document.createElement("div");
  el.className = "dock"; el.setAttribute("role", "tablist"); el.setAttribute("aria-label", "Pages");
  const btns = new Map<string, HTMLButtonElement>(), mac = isMac();
  items.forEach((it, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.id = it.id; b.setAttribute("role", "tab");
    b.title = `${it.title} · ${shortcutLabel(i, mac)}`; b.setAttribute("aria-label", it.title);
    b.innerHTML = `${it.icon}<span class="dl"><span>${it.title}</span></span>`;
    b.addEventListener("click", (e) => { e.stopPropagation(); onChange(it.id); });
    b.addEventListener("keydown", (e) => {
      const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!dir) return;
      const next = dockNeighbour(items.map((x) => x.id), it.id, dir);
      if (!next) return;
      e.preventDefault(); e.stopPropagation(); onChange(next); btns.get(next)?.focus();
    });
    btns.set(it.id, b); el.append(b);
  });
  const set = (id: string | null) => btns.forEach((b, k) => { b.setAttribute("aria-selected", String(k === id)); b.tabIndex = k === id || (!id && b === btns.values().next().value) ? 0 : -1; });
  set(value);
  return { el, set };
}
