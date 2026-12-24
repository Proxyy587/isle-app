// How Isle's own cursor moves and what it says. Pure, so it is tested without a window.

export interface P { x: number; y: number }
const ease = (t: number) => t * t * (3 - 2 * t);

/** Where the cursor is at `t` (0..1) on its way: a slight bend, as a hand would move, except when something is being dragged. */
export function along(a: P, b: P, t: number, bend = true): P {
  const k = ease(Math.min(1, Math.max(0, t))), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (!bend || d < 60) return { x: a.x + dx * k, y: a.y + dy * k };
  const out = Math.min(46, d * 0.11) * Math.sin(Math.PI * k) * (dx >= 0 ? -1 : 1);
  return { x: a.x + dx * k - (dy / d) * out, y: a.y + dy * k + (dx / d) * out };
}

/** On which side of the cursor its label fits. */
export const side = (p: P, w: number, h: number, wide = 210, high = 64) => ({ left: p.x + wide > w, up: p.y + high > h });

const MAC: Record<string, string> = { cmd: "⌘", command: "⌘", ctrl: "⌃", control: "⌃", alt: "⌥", option: "⌥", shift: "⇧", enter: "↩", return: "↩", tab: "⇥", escape: "esc", esc: "esc", backspace: "⌫", delete: "⌦", space: "space", up: "↑", down: "↓", left: "←", right: "→", pageup: "⇞", pagedown: "⇟", home: "↖", end: "↘" };
const PC: Record<string, string> = { ...MAC, cmd: "Ctrl", command: "Ctrl", ctrl: "Ctrl", control: "Ctrl", alt: "Alt", option: "Alt", shift: "Shift", enter: "Enter", return: "Enter", tab: "Tab", escape: "Esc", esc: "Esc", backspace: "Backspace", delete: "Del" };
/** "cmd+shift+g" as the caps on the keyboard. */
export function caps(combo: string, mac: boolean): string[] {
  const parts = combo.trim() === "+" ? ["+"] : combo.trim().replace(/\+\+$/, "+plus").split("+").map((x) => x.trim()).filter(Boolean), names = mac ? MAC : PC;
  return [...new Set(parts)].slice(0, 5).map((x) => (x === "plus" ? "+" : names[x.toLowerCase()] ?? (x.length <= 3 ? x.toUpperCase() : x[0]!.toUpperCase() + x.slice(1))));
}
