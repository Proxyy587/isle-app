// Small shared controls. One segmented track with a moving thumb is used for tabs, modes, filters and settings choices
// (docs/isle/design-v2.md: one motion per kind).

export interface SegItem { id: string; label?: string; icon?: string; title?: string }
export interface Seg { el: HTMLElement; set(id: string | null): void; place(): void }

export function seg(items: SegItem[], value: string | null, onChange: (id: string) => void, cls = ""): Seg {
  const el = document.createElement("div");
  el.className = `seg ${cls}`.trim(); el.setAttribute("role", "tablist");
  const thumb = document.createElement("span"); thumb.className = "thumb nt"; el.append(thumb);
  const btns = new Map<string, HTMLButtonElement>();
  for (const it of items) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.id = it.id; b.setAttribute("role", "tab");
    if (it.title ?? it.label) { b.title = it.title ?? it.label!; b.setAttribute("aria-label", b.title); }
    b.innerHTML = `${it.icon ?? ""}${it.label ? `<span>${it.label}</span>` : ""}`;
    b.addEventListener("click", (e) => { e.stopPropagation(); onChange(it.id); });
    btns.set(it.id, b); el.append(b);
  }
  let cur = value, first = true;
  const place = () => {
    const b = cur ? btns.get(cur) : undefined;
    btns.forEach((x, id) => x.setAttribute("aria-selected", String(id === cur)));
    if (!b || !el.isConnected || !b.offsetWidth) { thumb.style.opacity = "0"; return; }
    thumb.style.opacity = "1";
    thumb.style.width = `${b.offsetWidth}px`; thumb.style.transform = `translateX(${b.offsetLeft}px)`;
    if (first) { first = false; requestAnimationFrame(() => thumb.classList.remove("nt")); }
  };
  new ResizeObserver(place).observe(el);
  return { el, place, set(id) { cur = id; place(); } };
}

/**
 * Sub-tabs inside a page (Sessions / Today): a recessed pill with a highlight that slides under the chosen label.
 * Same track and thumb as `seg`, plus arrow keys between the labels. `onChange` fires for clicks and keys.
 */
export function subtabs(items: { id: string; label: string }[], value: string, onChange: (id: string) => void): Seg {
  let cur = value;
  const pick = (id: string) => { cur = id; s.set(id); onChange(id); };
  const s = seg(items, value, pick, "sub");
  s.el.addEventListener("keydown", (e) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!dir) return;
    const i = items.findIndex((x) => x.id === cur), n = items[i + dir]; if (!n) return;
    e.preventDefault(); e.stopPropagation(); pick(n.id); s.el.querySelector<HTMLElement>(`[data-id="${n.id}"]`)?.focus();
  });
  return s;
}

/**
 * Keep the island open while someone types in a field. Focus alone is not enough: a field stays focused after the pointer
 * has moved on, and the island would never close. After a pause it lets go; the next key holds it again.
 */
export function holdWhileTyping(field: HTMLElement, hold: () => () => void, idleMs = 5000): () => void {
  let release: (() => void) | null = null, t: ReturnType<typeof setTimeout> | undefined;
  const drop = () => { clearTimeout(t); release?.(); release = null; };
  const keep = () => { release ??= hold(); clearTimeout(t); t = setTimeout(drop, idleMs); };
  for (const ev of ["focus", "input", "keydown"]) field.addEventListener(ev, keep);
  field.addEventListener("blur", drop);
  return drop;
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
