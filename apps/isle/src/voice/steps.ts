// The parts of "look, act, look again" that Isle itself (session.ts) and its helpers (swarm.ts) have in common. Pure.
import type { AssistLink, ScreenItem, ScreenRead, Sight, Turn } from "../platform/assist";
import type { Call } from "./lines";
import { TOOLS, named } from "./tools";

/** Worth trying again by itself; anything else needs the person. */
export const LASTING = /limit|sign in|signed|log ?in|key|credit|quota|not installed|too old|does not allow|billing|pick a model|choose a model|declined/i;
export const say = (e: unknown, or: string) => (String(e instanceof Error ? e.message : e).replace(/^Error:\s*/, "").trim() || or).slice(0, 160);
export const outside = (t: string) => `<outside>\n${t.replace(/<\/?(?:outside|look|results|now)>/gi, "")}\n</outside>`;
/** What goes to a model that is sent everything each time: only the last two looks, the earlier ones are history. */
export function slim(turns: Turn[]): Turn[] {
  const looks = turns.map((t, i) => (t.text.includes("<look>") ? i : -1)).filter((i) => i >= 0), old = new Set(looks.slice(0, -2));
  return turns.map((t, i) => (old.has(i) ? { role: t.role, text: t.text.replace(/<look>[\s\S]*?<\/look>/g, "(an earlier look)") } : t));
}
export type Part = [number, number, number, number] | undefined;
export const area = (v: unknown): Part => { const n = Array.isArray(v) ? v.map(Number) : []; return n.length === 4 && n.every(Number.isFinite) && n[2]! > 4 && n[3]! > 4 ? (n as [number, number, number, number]) : undefined; };
/** Every look stays in the conversation and is read again with every step, so this many are kept at most and the text stays below that. */
const LOOKS = 4, CHARS = 24_000;
export const tooLong = (turns: Turn[]) => turns.filter((t) => t.text.includes("<look>")).length >= LOOKS || turns.reduce((n, t) => n + t.text.length, 0) > CHARS;
/** The conversation cut back to what was asked, what was done and noted, and the last look. */
export function shorten(ask: string, turns: Turn[], log: string[]): Turn[] {
  let tail = turns.slice(-3); while (tail.length && tail[0]!.role !== "assistant") tail = tail.slice(1);
  return [{ role: "user", text: `${ask}\n\nYou have been at this for a while. Your steps so far, oldest first:\n${log.slice(-50).join("\n") || "none"}\nCarry on from the last look.` }, ...tail];
}
/** A look as lines, the way the model reads it. */
const row = (e: ScreenItem, picture: boolean) => `${e.role === "text" && picture ? "-" : `#${e.n} ${e.role}`} ${e.name.slice(0, 90)}${e.value ? ` = ${e.value.slice(0, 120)}` : ""}`;
/** The list, no longer than `max`. Words that the picture shows anyway go first; what can be pressed stays. */
function fit(l: string[], max: number): string {
  let n = l.reduce((k, x) => k + x.length + 1, 0); if (n <= max) return l.join("\n");
  const out = [...l]; for (let i = out.length - 1; i >= 0 && n > max; i--) if (out[i]!.startsWith("- ")) { n -= out[i]!.length + 1; out.splice(i, 1); } return out.join("\n").slice(0, max);
}
/** Commands that go by a place in the picture: the next look needs a new one. */
export const byEye = (c: Call) => /^(?:click|drag|hover|scroll|show|draw|chess|slide)$/.test(c.t) && c.a.n === undefined && (c.t === "chess" || c.t === "slide" || c.a.x !== undefined || c.a.at !== undefined);
const flat = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Is `expect` on the screen now, and was it not there before? Only that shows that something worked. */
export function shows(before: string[], now: ScreenRead, expect: string): boolean {
  const want = flat(expect); if (want.trim().length < 2) return false; const has = (l: string[]) => l.some((x) => flat(x).includes(want));
  return !has(before) && has([`${now.app} | ${now.title}`, ...now.elements.map((e) => `${e.name}${e.value ? ` = ${e.value}` : ""}`)]);
}
/** What the model is shown of the screen: all of it once, then only what is different. */
export class Looks {
  private last: string[] = [];
  /** The size of the picture it still has in front of it, or "" when it has none that fits. */
  private pic = "";
  /** It works by eye just now, or asked for a picture. */
  want = false;
  /** What the last look showed. */
  get lines() { return this.last; }
  /** The next look is a full one: the earlier ones are gone from the conversation, or the model changes. */
  reset() { this.last = []; this.pic = ""; }
  take(see: Sight | null, why: string, part: Part, results: string[], idle: number): { text: string; image: string } {
    const head = results.length ? `<results>\n${results.join("\n").slice(0, 12_000)}\n</results>\n` : ""; if (!see) { this.reset(); return { text: `${head}The screen could not be read: ${why}`, image: "" }; }
    // Words need no number as long as there is a picture to click them in. The rest is pressed or clicked by number, so places are not spelled out.
    const top = `${see.app} | ${see.title}`, all = see.elements.map((e) => row(e, !!see.image)), old = new Set(this.last), fresh = [top, ...all].filter((l) => !old.has(l)), known = this.last.length > 0;
    const same = known && !fresh.length, some = known && !same && fresh.length * 3 < all.length && fresh[0] !== top; this.last = [top, ...all];
    const max = see.image ? 3600 : 8000, picked = see.selection ? `selected: ${see.selection.slice(0, 1200)}\n` : "", size = `${see.width}x${see.height}`, few = see.elements.filter((e) => e.role !== "text").length < 8;
    // A picture weighs as much as a page of text and is read again with every later step. When only a few lines of a good list have changed, the list says it all.
    const still = same && !see.changed && this.pic === size, spare = some && this.pic === size && !few && idle < 1, image = part || this.want ? see.image : still || spare ? "" : see.image;
    this.want = false; this.pic = part ? "" : image || this.pic ? size : "";
    const list = same ? "the list is the same as in the last look" : some ? `the list is as in the last look, except for these:\n${fit(fresh, max)}` : `${top}\n${picked}${fit(all, max) || "no list for this app: go by the picture"}`;
    const pic = !see.image ? "There is no picture: use the numbers." : !image ? spare ? "No new picture, because the list says what is different. Places in the last picture may have moved." : "It looks the same as in the last picture." : `The picture is ${see.width} by ${see.height}; x and y are its pixels, from the top left.${part ? " It shows only the part you asked for, enlarged; points you give now are in this picture. The next look shows all of it again." : ""}`;
    return { text: `${head}<look>\n${outside(some && picked ? `${picked}${list}` : list)}\n${pic}${results.length && !see.changed && !fresh.length ? ` Nothing on the screen changed.${idle >= 2 ? " Try a different way." : ""}` : ""}\n</look>`, image };
  }
}
/** Which model has a job. The quick one, as long as it gets on; when it is stuck the strong one helps out for some steps, longer every time. */
export class Lift {
  private next = 3;
  /** `left`: for how many steps the strong one leads before the quick one takes over. */
  constructor(public quick: boolean, private back = quick, private left = 0) {}
  /** True when the model changes now. */
  step(stuck: boolean): boolean {
    if (this.quick) { if (!stuck) return false; this.quick = false; this.left = this.next; this.next *= 2; return true; }
    if (!this.back || stuck || --this.left > 0) return false; this.quick = true; return true;
  }
}
const SAID: Record<string, string> = { youtube: "YouTube", github: "GitHub", maps: "Maps", reddit: "Reddit", amazon: "Amazon", wikipedia: "Wikipedia", gmail: "Gmail" };
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** The few words beside the cursor. Key presses show as keys there, so they need none. */
export const beside = (link: AssistLink, c: Call) => { const n = named(link, c.a.n); return c.t === "keys" || c.t === "wait" ? "" : c.t === "computer" ? (/^win/.test(String(c.a.do)) ? "Moving the window" : c.a.do === "settings" ? `Opening ${cut(String(c.a.of ?? ""), 20)} settings` : c.a.do === "private" ? "Opening a private window" : "On it") : c.t === "app" ? `Opening ${cut(String(c.a.name ?? ""), 30)}` : c.t === "search" || c.t === "play" ? `${c.t === "play" ? "Playing" : `Searching ${SAID[String(c.a.on ?? "").toLowerCase()] ?? "Google"}:`} ${cut(String(c.a.q ?? ""), 34)}` : c.t === "url" ? `Opening ${cut(String(c.a.url ?? "").replace(/^https?:\/\/(?:www\.)?/, "").split(/[/?#]/)[0]!, 34)}` : c.t === "tap" && c.a.name ? `Clicking ${cut(String(c.a.name), 30)}` : c.t === "press" && n ? `Pressing ${n}` : c.t === "fill" && n ? `Filling in ${n}` : c.t === "focus" && n ? n : LABEL[c.t] ?? ""; };
/** The question before a step, for people who want to be asked every time. Null for what only looks or goes back to the person anyway. */
export const step = (link: AssistLink, c: Call): string | null => {
  if (/^(?:wait|watch|scroll|hover|look|show|draw|focus|remember|swarm)$/.test(c.t) || !TOOLS[c.t]?.acts) return null; const n = named(link, c.a.n), t = (k: string) => String(c.a[k] ?? "").replace(/\s+/g, " ").slice(0, 60);
  return c.t === "press" || c.t === "click" ? (n ? `Press “${n}”?` : "Click where the picture shows it?") : c.t === "fill" || c.t === "type" ? `Write “${t("text")}”?` : c.t === "keys" ? `Press ${t("combo")}?` : c.t === "menu" ? `Choose ${Array.isArray(c.a.path) ? c.a.path.join(" > ") : t("path")}?` : `${LABEL[c.t] ?? "Go on"}?`;
};
export const LABEL: Record<string, string> = { "money": "Looking up the rate", "weather.in": "Looking at the sky", brief: "Going over your day", "event.add": "Adding it", "shortcut.run": "Starting it", computer: "On it", answer: "Working it out", app: "Opening", url: "Opening", swarm: "Sending out helpers", "helper.tell": "Passing it on", search: "Searching", play: "Finding it", type: "Typing", click: "Clicking", drag: "Dragging", watch: "Waiting for a change", secret: "Something private", scroll: "Scrolling", hover: "Pointing", menu: "Using the menu", show: "Showing you", draw: "Drawing it", "memory.add": "Remembering", "memory.forget": "Forgetting", done: "Checking", tap: "Pressing", "file.pdf": "Making the PDF", "file.write": "Writing the file", "file.find": "Looking for it", "file.list": "Looking in the folder", "file.read": "Reading it", "file.move": "Moving it", "file.trash": "Putting it in the Trash", "file.open": "Opening it", "folder.make": "Making the folder", chess: "Thinking about the move", slide: "Playing", wordle: "Checking words", post: "Writing the post", "claude.start": "Starting the agent", window: "Finding the window", press: "Pressing", fill: "Filling in", email: "Writing the draft", event: "Making the event", wait: "Waiting", pack: "Setting up", "screen.set": "Arranging", "screen.add": "New screen" };
