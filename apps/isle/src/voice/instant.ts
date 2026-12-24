// The fast path: things said often enough to be understood without a model, in well under a millisecond. Pure. It answers
// only when it is sure; anything else goes to the model, so a wrong guess here is worse than no guess.
import { PACKS } from "../shell/packs";
import type { Screen } from "../shell/screens";
import type { Call } from "./lines";
import { COLOURS, SITES, SIZE_WORDS, address, findApp, findScreenNamed, findSpec, findWidget, norm, type Spec } from "./names";
import { matchCommand } from "./router";
import { FILLERS } from "./spoken";
import { named, type Routine } from "./routines";

export interface Known { screens: Screen[]; current: string; apps: string[]; specs: Spec[]; /** Helpers have been at work in this conversation. */ crew?: boolean; /** Something is drawn on the screen. */ ink?: boolean; routines?: Routine[]; /** The last thing done that can simply be done once more. */ last?: Call | null }

const POLITE = /^(?:(?:hey|hi|ok|okay)\s+)?(?:isle|aisle|jarvis)?[\s,.!]*(?:(?:please|now|just|so|and|then|can you|could you|would you|will you|i want you to|i want to|i d like to|id like to|let s|lets|go ahead and)\s+)*/i;
const TAIL = /[\s,]*(?:please|for me|right now|thanks|thank you|okay|ok)?[\s.!?]*$/i;
const one = (t: string, a: Record<string, unknown> = {}): Call[] => [{ t, a }];

/** Key phrases for the app in front. */
const KEYS: [RegExp, string][] = [
  [/^(?:open )?(?:a )?new tab$/, "cmd+t"], [/^close (?:this |the )?tab$/, "cmd+w"], [/^(?:reopen|bring back) (?:the |that |my )?(?:last |closed )*tab$/, "cmd+shift+t"], [/^next tab$/, "ctrl+tab"], [/^(?:previous|last) tab$/, "ctrl+shift+tab"],
  [/^(?:open )?(?:a )?new window$/, "cmd+n"], [/^copy(?: that| this| it)?$/, "cmd+c"], [/^paste(?: that| this| it)?$/, "cmd+v"], [/^cut(?: that| this| it)?$/, "cmd+x"], [/^select (?:all|everything)$/, "cmd+a"], [/^save(?: that| this| it| the file)?$/, "cmd+s"],
  [/^(?:refresh|reload)(?: (?:the |this )?page)?$/, "cmd+r"], [/^zoom in$/, "cmd+="], [/^zoom out$/, "cmd+-"], [/^(?:find|search) (?:on |in )?(?:this |the )?page$/, "cmd+f"], [/^(?:bold|make (?:it|that|this) bold)$/, "cmd+b"],
];
const KEYWORD: Record<string, string> = { command: "cmd", cmd: "cmd", control: "ctrl", ctrl: "ctrl", option: "alt", alt: "alt", shift: "shift", windows: "win", return: "enter", enter: "enter", escape: "escape", esc: "escape", tab: "tab", space: "space", "spacebar": "space", backspace: "backspace", delete: "delete", up: "up", down: "down", left: "left", right: "right", home: "home", end: "end" };
/** "command shift t" -> "cmd+shift+t". Null unless every word is a key and there is exactly one that is not a modifier. */
export function combo(s: string): string | null {
  const w = norm(s).replace(/\b(?:the|key|keys|plus|and|arrow|button)\b/g, " ").replace(/\+/g, " ").replace(/space bar/, "space").split(/\s+/).filter(Boolean), out: string[] = [];
  let main = 0;
  for (const x of w) { const k = KEYWORD[x] ?? (/^(?:[a-z0-9]|f(?:[1-9]|1[0-2]))$/.test(x) ? x : null); if (!k) return null; if (!["cmd", "ctrl", "alt", "shift", "win"].includes(k)) main++; out.push(k); }
  return main === 1 && out.length <= 4 && !["cmd", "ctrl", "alt", "shift", "win"].includes(out[out.length - 1]!) ? out.join("+") : null;
}

function single(raw: string, k: Known, now: Date): Call[] | null {
  const said = raw.trim().replace(POLITE, "").replace(TAIL, "").trim(), s = norm(said); if (!s) return null;
  let m: RegExpMatchArray | null;

  if (/^(?:undo|undo that|undo it|put (?:it|that) back|take (?:it|that) back|revert(?: that)?)$/.test(s)) return one("undo");
  if ((m = said.match(/^(?:type|dictate)(?:\s+(?:out|in))?[\s:,]+([\s\S]+)$/i))) return one("type", { text: m[1]! });

  if (/^close (?:both|all|both of them|all of them|them|them all|the helpers?|(?:both |all )?(?:of )?(?:the |those |these |their )?(?:helper s? ?)?windows|the windows (?:of )?(?:the helpers|they|you) ?(?:opened)?)$/.test(s) && k.crew) return one("helper.close");

  if (k.ink && /^(?:clear|wipe|erase|remove|delete|hide)(?: off| away)?(?: (?:it|that|this|them|all|everything|(?:the |that |this |your |all )*(?:drawings?|marks?|lines?|circles?|arrows?|ink|screen|notes?)))?(?: off| away)?$/.test(s)) return one("draw.clear");

  // Routines: kept, done, removed
  if ((m = said.match(/^(?:save|keep|store) (this|that|these|it|all (?:of )?(?:this|that|it)|everything|the last (?:one|thing)) as (.{2,48})$/i)) && !FILES.test(m[2]!) && (/^(?:my|the)\b/i.test(m[2]!) || /\b(?:routine|setup|set up|mode|workflow|ritual|start|shutdown)\b/i.test(m[2]!))) return one("routine.save", { name: m[2]!.replace(/^(?:(?:a|my|the)\s+)?(?:routine\s+)?(?:(?:called|named)\s+)?/i, "") || m[2]!, which: /^(?:that|it|the last)/i.test(m[1]!) ? "last" : "all" });
  if ((m = said.match(/^(?:make|create|add|save|new) (?:me )?(?:a )?(?:new )?routine (?:called |named )?["“]?([^:,"”]{2,32}?)["”]?\s*(?::|,|\bthat\b|\bwhich\b|\bto\b)\s*(.{4,600})$/i))) return one("routine.save", { name: m[1]!, do: m[2]! });
  if (k.routines?.length) {
    if ((m = s.match(/^(?:delete|remove|forget|get rid of) (.+?) routine$/) ?? s.match(/^(?:delete|remove|forget|get rid of) (?:the |my )?routine (.+)$/)) && named(k.routines, m[1]!)) return one("routine.drop", { name: m[1] });
    if ((m = s.match(/^(?:(?:run|start|do|launch|begin|open|use|activate|set up|time for) )?(.+)$/))) { const r = named(k.routines, m[1]!) ?? named(k.routines, s); if (r) return one("routine.run", { name: r.name }); }
  }
  // Once more, or a little more, of what was just done
  if (k.last) { const c = once(s, k.last); if (c) return [c]; }

  // Screens
  if ((m = said.match(/^(?:add|create|make|open|new)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:new\s+)?(?:screen|page|tab)\s+(?:called|named|for)\s+(.{1,24})$/i)) && !/\b(?:with|and|that)\b/i.test(m[1]!)) return one("screen.add", { name: m[1]! });
  if ((m = s.match(/^rename (.+?)(?: (?:screen|page|tab))? to (.{1,24})$/)) && findScreenNamed(k.screens, m[1], k.current)) return one("screen.rename", { screen: m[1], name: said.replace(/^.*\bto\s+/i, "") });
  if ((m = s.match(/^(?:remove|delete|get rid of) (.+) (?:screen|page|tab)$/)) && findScreenNamed(k.screens, m[1], k.current)) return one("screen.remove", { screen: m[1] });
  if ((m = s.match(/^(hide|show) (.+) (?:tab|page|screen)$/)) && findScreenNamed(k.screens, m[2], k.current)) return m[1] === "hide" ? one("screen.show", { screen: m[2], on: false }) : one("open", { page: m[2] });
  if ((m = s.match(/^(?:use |switch to |apply |set |give me |change to |go to )?(?:the )?(\w+) (?:pack|setup)$/)) && PACKS.some((p) => p.id === m![1])) return one("pack", { id: m[1] });
  if (/^(?:edit|customi[sz]e|rearrange|change)(?: (?:the|my|this))?(?: (?:layout|screens?|notch|widgets|island))$/.test(s)) return one("edit");

  // Widgets
  if ((m = s.match(/^(?:add|put|place|drag|drop)(?: in)? (.+?)(?: (?:to|on|onto|in|into) (.+))?$/))) {
    const w = findWidget(m[1]!), sc = findScreenNamed(k.screens, m[2], k.current);
    if (w && sc) return one("widget.add", { widget: w.id, ...(m[2] ? { screen: sc.id } : {}) });
  }
  if ((m = s.match(/^(?:remove|delete|take off|take away|get rid of|hide) (.+?)(?: (?:from|off) (.+))?$/))) {
    const w = findWidget(m[1]!); if (w && (!m[2] || findScreenNamed(k.screens, m[2], k.current)) && !/^(?:it|that|this)$/.test(m[1]!)) return one("widget.remove", { widget: w.id, ...(m[2] ? { screen: findScreenNamed(k.screens, m[2], k.current)!.id } : {}) });
  }
  if ((m = s.match(/^(?:move|drag|put) (.+?) (?:to|at) (?:the )?(top|bottom|start|end|first|last|front|beginning)$/)) && findWidget(m[1]!)) return one("widget.move", { widget: findWidget(m[1]!)!.id, at: m[2] });
  if ((m = s.match(/^(?:move|drag) (.+?) (?:to|onto|on|into) (.+)$/)) && findWidget(m[1]!)) { const sc = findScreenNamed(k.screens, m[2], k.current); if (sc) return one("widget.move", { widget: findWidget(m[1]!)!.id, to: sc.id }); }
  if ((m = s.match(/^(?:make|resize|set) (.+?) (?:to )?(bigger|larger|smaller|small|medium|large|big|full|full width|tiny)$/)) && findWidget(m[1]!)) return one("widget.size", { widget: findWidget(m[1]!)!.id, size: /er$/.test(m[2]!) ? (m[2] === "smaller" ? "smaller" : "bigger") : SIZE_WORDS[m[2]!] });

  // The look of the notch
  if ((m = s.match(/^(?:make|set|turn|change) (?:the |my )?(?:notch|island|isle|it) (wider|narrower|bigger|smaller|rounder)$/))) return one("set", { key: m[1] === "wider" || m[1] === "narrower" ? "widthPct" : m[1] === "rounder" ? "roundness" : "scale", value: m[1] === "narrower" || m[1] === "smaller" ? "down" : "up" });
  if ((m = s.match(/^(?:(?:make|set|change|turn) )?(?:the |my )?(accent|glow|highlights?)(?: colou?r)? (?:to )?(\w+)$/)) && COLOURS[m[2]!]) return one("set", { key: m[1] === "glow" ? "glowColor" : "accent", value: m[2] });
  if ((m = s.match(/^(?:(?:use|switch to|go to|turn on) )?(?:the )?(fast|normal) mode$/))) return one("set", { key: "voiceMode", value: m[1] });
  if ((m = s.match(/^(?:the )?glow (on|off)$/))) return one("set", { key: "glow", value: m[1] });
  if ((m = s.match(/^(?:turn|switch) (on|off) (.+)$/) ?? s.match(/^(?:turn|switch) (.+) (on|off)$/))) {
    const on = m[1] === "on" || m[2] === "on", name = m[1] === "on" || m[1] === "off" ? m[2]! : m[1]!, sp = findSpec(k.specs, name.replace(/^the /, ""));
    if (sp && (sp.kind === "switch" || sp.kind === "choice")) return one("set", { key: sp.k, value: on ? "on" : "off" });
  }

  // Everything the island already understood: timers, alarms, music, volume, tasks, notes, themes, questions
  const basic = matchCommand(said, now);
  if (basic) { const { t, ...a } = basic; return t === "open" ? one("open", { page: a["page" as keyof typeof a] as unknown as string }) : [{ t, a }]; }

  // The app in front
  for (const [re, c] of KEYS) if (re.test(s)) return one("keys", { combo: c, times: 1 });
  if ((m = s.match(/^(?:press|hit)(?: the)? (.+?)(?: (\d+|twice|three|two|four|five) ?(?:times)?)?$/))) { const c = combo(m[1]!); if (c) return one("keys", { combo: c, times: ({ twice: 2, two: 2, three: 3, four: 4, five: 5 } as Record<string, number>)[m[2] ?? ""] ?? (Number(m[2]) || 1) }); }
  if ((m = said.match(/^(?:press|click|tap|hit)(?: on)?(?: the)? (.{2,40}?)(?: button| link| tab)?$/i)) && !/\b(?:and|then|it|this|that|one|first|second|third|last|next|again|times|twice|here|there)\b/i.test(m[1]!)) return one("tap", { name: m[1]! });
  if ((m = s.match(/^scroll(?: (up|down))?(?: (a lot|a bit|a little|more))?$/))) return one("scroll", { lines: (m[1] === "up" ? -1 : 1) * (m[2] === "a lot" ? 40 : m[2] === "a bit" || m[2] === "a little" ? 5 : 14) });
  if ((m = s.match(/^(?:scroll|go) to the (top|bottom)$/))) return one("scroll", { lines: m[1] === "top" ? -200 : 200 });

  // Searching and playing
  const sites = Object.keys(SITES).filter((x) => SITES[x]!.search).join("|");
  if ((m = said.match(new RegExp(`^(?:search|look)(?: up)?(?: for)?\\s+(.+?)\\s+(?:on|in)\\s+(${sites})$`, "i")) ?? said.match(new RegExp(`^(?:search\\s+)(${sites})\\s+for\\s+(.+)$`, "i")))) { const site = norm(m[2]!) in SITES ? 2 : 1; return one("search", { q: m[3 - site]!, on: norm(m[site]!) }); }
  if ((m = said.match(/^(?:google|search (?:the web |online )?for|search the web for|look up)\s+(.+)$/i)) && !MORE.test(m[1]!)) return one("search", { q: m[1]!, on: "google" });
  if ((m = said.match(/^play\s+(.+?)\s+on\s+(spotify|youtube|apple music)$/i))) return one("play", { q: m[1]!, on: norm(m[2]!) === "apple music" ? "music" : norm(m[2]!) });
  if ((m = said.match(/^(?:play|put on)\s+(?:some\s+|the song\s+|me\s+)?(.{2,80})$/i)) && MUSIC.test(said) && !/^(?:it|this|that|something|the (?:first|next|last))\b/i.test(m[1]!)) return one("play", { q: m[1]! });

  // Opening: a screen by its name, an app by its exact name, a widget, a site
  if ((m = said.match(/^(?:open|launch|start|show(?: me)?|go to|switch to|bring up|take me to|pull up)\s+(?:up\s+)?(.+)$/i))) {
    const what = m[1]!, n = norm(what).replace(/^(?:the|my) /, ""), named = findScreenNamed(k.screens, n, "\u0000");
    if (/^(?:the |my )?(?:this|here|it|that|current)\b/.test(n)) return null;
    if (named && (norm(named.name) === n.replace(/ (?:screen|page|tab)$/, "") || named.id === n.replace(/ (?:screen|page|tab)$/, ""))) return one("open", { page: named.id });
    if (/^(?:isle |notch )?settings$/.test(n)) return one("open", { page: "settings" });
    const app = findApp(k.apps, n); if (app) return one("app", { name: app });
    const site = SITES[n.replace(/^website /, "")]?.url ?? address(what); if (site) return one("url", { url: site });
    const w = findWidget(n); if (w) return one("open", { page: w.id });
  }
  return null;
}

/** "Save this as a PDF" is about a file, not a routine. */
const FILES = /\b(?:pdf|file|draft|document|doc|docx|image|png|jpe?g|csv|txt|copy|template|bookmark|note|photo|picture|svg|zip)\b/i;
/** Things that make sense a second time, and those of which there can be more or less. */
const TWICE = /^(?:scroll|keys|music|volume\.step|timer\.add|widget\.size|widget\.move|tap)$/, AMOUNT: Record<string, string> = { scroll: "lines", "volume.step": "delta", "timer.add": "seconds" };
/** "Again", "a little more", "a lot more", "back a bit": the last thing, by as much as was said. */
export function once(s: string, last: Call): Call | null {
  if (!TWICE.test(last.t)) return null; const k = AMOUNT[last.t], n = k ? Number(last.a[k]) : NaN;
  if (/^(?:again|once more|one more(?: time)?|(?:do|and) (?:it|that) again|same again|repeat(?: that| it)?|do that once more|another one)$/.test(s)) return last.t === "music" && last.a.cmd !== "next" && last.a.cmd !== "prev" ? null : last;
  if (!k || !Number.isFinite(n) || !n) return null; const by = (f: number, unit: number) => ({ t: last.t, a: { ...last.a, [k]: Math.sign(n * f) * Math.max(unit, Math.round(Math.abs(n * f))) } }), unit = last.t === "scroll" ? 3 : last.t === "timer.add" ? 30 : 3;
  if (/^(?:and )?(?:more|keep going|go on|further|continue|(?:some|even) more|keep scrolling)$/.test(s)) return last;
  if (/^(?:just )?(?:a )?(?:little|tiny|bit|little bit|tiny bit)(?: bit)? (?:more|further)$/.test(s)) return by(0.35, unit);
  if (/^(?:a lot|much|way|lots) (?:more|further)$/.test(s)) return by(3, unit);
  if (/^(?:go |no )?(?:back|the other way)$/.test(s)) return by(-1, unit);
  if (/^(?:go |no )?back (?:up |down )?(?:just )?(?:a )?(?:little|bit|little bit)$/.test(s) || /^(?:that was |that s )?(?:a (?:little|bit) )?too (?:much|far)$/.test(s)) return by(-0.35, unit);
  return null;
}

/** "Play chess" is not a song: only what is clearly music goes straight to the player, the model decides about the rest. */
const MUSIC = /\b(?:songs?|music|albums?|playlists?|artists?|tracks?|radio|soundtrack|beats|tunes?|podcasts?|by|lo-?fi|jazz|rock|pop|hip ?hop|classical|remix|acoustic|live version)\b/i;
/** More than one thing was asked for, which a single search does not cover. */
const MORE = /\b(?:and|then)\s+(?:then\s+)?(?:open|click|tell|find|send|write|book|buy|order|play|summari|compare|read|give|show|make|add|put|reply|email|pick|choose|download|sign|fill|type|post)/i;
/** What to do, or null when a model has to think about it. Several things in one breath work when every part is clear. */
export function instant(text: string, k: Known, now = new Date()): Call[] | null {
  const t = text.split(/\s+/).filter((w) => !FILLERS.has(w.toLowerCase().replace(/[^a-z]/g, ""))).join(" ").trim().replace(TAIL, "");
  if (!t || t.length > 400) return null;
  const parts = t.split(/\s*(?:[,.;]\s*(?:and\s+)?(?:then\s+)?|\s+(?:and then|then|and)\s+)\s*/i).filter((x) => /[a-z0-9]/i.test(x));
  // A list of commands wins over one command with "and" in it only when every part stands alone as an order.
  if (parts.length > 1 && parts.length <= 6 && !/^\s*(?:(?:type|dictate)\b|(?:make|create|add|save|new)\b.{0,16}\broutine\b)/i.test(t.replace(POLITE, ""))) {
    const all = parts.map((p) => single(p, k, now));
    if (all.every((x): x is Call[] => !!x)) return all.flat();
    if (all.filter((x) => x && !["play", "search", "task.add", "note.add"].includes(x[0]!.t)).length > 0) { const w = single(t, k, now); return w && ["task.add", "note.add", "search", "play"].includes(w[0]!.t) && !all.slice(1).some(Boolean) ? w : null; }
  }
  return single(t, k, now);
}
