// WebKit puts what a container held on a "delete later" list when its content is replaced in one go (innerHTML, textContent,
// replaceChildren). Measured on macOS 26: in a window like the island's that list was not worked off, and up to 100,000 elements
// stayed in memory, about 2,000 for each visit to Settings. Taken out one at a time, they are freed at once.

/** Empties `box`, unless it only holds one piece of text that new text can take the place of. */
export function letGo(box: Node, forText = false) {
  if (forText && box.firstChild?.nodeType === 3 && box.firstChild === box.lastChild) return;
  for (let n = box.lastChild; n; n = box.lastChild) box.removeChild(n);
}

/** Ends the hold an animation has on its element. Nothing here may point at the element afterwards: the animation itself stays. */
function release(a: Animation, last: Element | null) {
  let el = last; // one that holds its last frame keeps it while its element is still shown
  const done = () => {
    a.removeEventListener("finish", done); a.removeEventListener("cancel", done);
    setTimeout(() => { if (!el?.isConnected) a.effect = null; el = null; });
  };
  a.addEventListener("finish", done); a.addEventListener("cancel", done);
}

/** Once per window, before anything is drawn. */
export function freeReplaced() {
  const before = (proto: object, key: string, forText = false) => {
    const d = Object.getOwnPropertyDescriptor(proto, key); if (!d?.set) return;
    Object.defineProperty(proto, key, { ...d, set(this: Node, v: unknown) { if (this.nodeType === 1) letGo(this, forText); d.set!.call(this, v); } });
  };
  before(Element.prototype, "innerHTML"); before(Node.prototype, "textContent", true);
  const all = Element.prototype.replaceChildren;
  Element.prototype.replaceChildren = function (...to) {
    // What stays is moved by the browser itself, so it must not be taken out first.
    if (!to.some((x) => x instanceof Node && this.contains(x))) letGo(this);
    all.apply(this, to);
  };
  // A finished animation is kept too, and with it the element it moved and everything inside: a whole page for every slide.
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...how) {
    const a = animate.apply(this, how), opts = how[1], fill = typeof opts === "object" ? opts?.fill : undefined, holds = fill === "forwards" || fill === "both";
    release(a, holds ? this : null);
    return a;
  };
}

/** Page changes since the last time, the clock of the coming one, and how many make it worth the 20 ms. */
let changes = 0, soon = 0;
const WORTH = 8, LATER = 15_000;
export const pageChanged = () => { changes++; };
/** The island opened, or closed. The browser remembers a computed style for every element it ever drew and forgets them only
 *  when a stylesheet changes, so once the island has been closed for a while an empty one comes and goes. */
export function forgetStyles(closed: boolean) {
  clearTimeout(soon); if (!closed || changes < WORTH) return;
  soon = setTimeout(() => {
    changes = 0; const s = document.createElement("style"); s.textContent = ".forget{}";
    document.head.append(s); void document.body.offsetHeight; s.remove();
  }, LATER) as unknown as number;
}
