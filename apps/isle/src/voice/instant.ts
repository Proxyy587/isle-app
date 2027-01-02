// The fast path: things said often enough to be understood without a model, in well under a millisecond. Pure. It answers
// only when it is sure; anything else goes to the model, so a wrong guess here is worse than no guess.
import { editing, numbers } from "./edit";
import { PACKS } from "../shell/packs";
import type { Screen } from "../shell/screens";
import { computer } from "./computer";
import type { Call } from "./lines";
import { COLOURS, SITES, SIZE_WORDS, address, findApp, findScreenNamed, findSpec, findWidget, norm, type Spec } from "./names";
import { matchCommand } from "./router";
import { FILLERS, numberize, words } from "./spoken";
import { named, type Routine } from "./routines";
import { money } from "../day/money";
import { parseRule } from "../day/rules";
import { dayOf, readLine } from "../widgets/subs/model";
import { digits, eventOf, reminder } from "../day/when";

export interface Known { screens: Screen[]; current: string; apps: string[]; specs: Spec[]; /** Helpers have been at work in this conversation. */ crew?: boolean; /** Something is drawn on the screen. */ ink?: boolean; /** Everything that can be pressed has a number on it now. */ numbers?: boolean; routines?: Routine[]; /** The last thing done that can simply be done once more. */ last?: Call | null; /** What was done just before this in the same request: a search then belongs to the site that was opened. */ prev?: Call | null }

const POLITE = /^(?:(?:hey|hi|ok|okay)\s+)?(?:isle|aisle|jarvis)?[\s,.!]*(?:(?:please|now|just|so|and|then|can you|could you|would you|will you|i want you to|i want to|i['’ ]?d like to|let['’ ]?s|go ahead and)\s+)*/i;
/** Looking for something, which on a page just opened means on that page. */
export const SEEK = /^(?:please\s+)?(?:search|find|look(?:\s+up|\s+for)|play|put on)\b/i;
/** The site a call opens at its front page, when that site can be searched. */
export const siteOf = (c: Call | null | undefined) => (c?.t === "url" ? Object.keys(SITES).find((x) => SITES[x]!.search && SITES[x]!.url === c.a.url) ?? null : null);
const TAIL = /[\s,]*(?:please|for me|right now|thanks|thank you|okay|ok)?[\s.!?]*$/i;
const one = (t: string, a: Record<string, unknown> = {}): Call[] => [{ t, a }];

/** Key phrases for the app in front. */
const KEYS: [RegExp, string][] = [
  [/^(?:open )?(?:a )?new tab$/, "cmd+t"], [/^close (?:this |the )?tab$/, "cmd+w"], [/^(?:reopen|bring back) (?:the |that |my )?(?:last |closed )*tab$/, "cmd+shift+t"], [/^next tab$/, "ctrl+tab"], [/^(?:previous|last) tab$/, "ctrl+shift+tab"],
  [/^(?:open )?(?:a )?new window$/, "cmd+n"], [/^copy(?: that| this| it)?$/, "cmd+c"], [/^paste(?: that| this| it)?(?: (?:in )?here)?$/, "cmd+v"], [/^cut(?: that| this| it)?$/, "cmd+x"], [/^select (?:all|everything)$/, "cmd+a"], [/^save(?: that| this| it| the file)?$/, "cmd+s"],
  [/^go back (?:a|one|to the (?:last|previous)) page$|^(?:previous page|back a page)$/, "cmd+["], [/^go forward(?: (?:a|one) page)?$/, "cmd+]"],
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

  const at = numbers(s, !!k.numbers) ?? editing(s); if (at) return at;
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
  if ((m = s.match(/^(?:use |switch to |apply |set |give me |change to |go to )?(?:the )?(\w+) (?:pack|setup)$/)) && PACKS.some((p) => p.id === m![1] || p.name.toLowerCase() === m![1])) return one("pack", { id: m[1] });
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

  // Room on the disk, and the images that are selected
  if (/^(?:clean(?: up)?|tidy(?: up)?|clear(?: out| up)?|free up(?: some)? space on|speed up|optimi[sz]e|declutter) (?:all )?(?:the |my |this )?(?:mac(?:book)?|computer|pc|laptop|disk|drive|system|storage|junk|caches?|space)(?: up)?$/.test(s) || /^(?:clean up|free(?: up)?(?: some)? (?:disk )?space|make (?:some )?(?:room|space)|(?:clear|delete|remove)(?: all)?(?: the| my)? (?:junk|caches?|cache files|junk files))(?: on (?:my |the |this )?(?:mac|computer|pc|disk|drive|laptop))?$/.test(s)) return one("clean.run");
  if (/^empty (?:the |my )?(?:trash|bin|recycle bin)$/.test(s)) return one("clean.trash");
  if (/^(?:what s (?:taking(?: up)?|using|eating)(?: up)?(?: all)?(?: of)?(?: my| the)? (?:space|storage|disk(?: space)?|memory|ram)|how (?:much|full)(?: (?:free|disk))*(?: space| storage)? (?:is|do i have)(?: (?:my|the) (?:disk|drive|mac))?(?: left| free)?|show(?: me)? (?:my |the )?(?:storage|disk space|free space))$/.test(s)) return one("open", { page: "cleanup" });
  if ((m = s.match(/^(?:compress|shrink|optimi[sz]e|make) (?:(?:this|that|these|those|the|my) )?(?:selected )?(?:image|photo|picture|screenshot|pic)s?(?: (smaller|lighter))?(?: (?:to |under |below )*(\d+) ?(kb|mb))?$/)) && (!s.startsWith("make") || m[1])) return one("file.image", { path: "selected", do: "compress", ...(m[2] ? { kb: Number(m[2]) * (m[3] === "mb" ? 1000 : 1) } : {}) });
  if ((m = s.match(/^(?:convert|change|turn|save|make) (?:(?:this|that|these|those|the|my) )?(?:selected )?(?:image|photo|picture|screenshot|pic|heic|png|webp|file)s? (?:(?:in)?to|as|into) (?:an? )?(jpe?g|png|heic|webp)s?$/))) return one("file.image", { path: "selected", do: "convert", to: m[1] === "jpeg" ? "jpg" : m[1] });

  // Any other file: what is on the shelf or selected
  const KIND = "(?:files?|documents?|docs?|pdfs?|videos?|clips?|recordings?|audio|songs?|slides?|presentations?|spreadsheets?|sheets?|word (?:files?|documents?)|markdown|csv)", IT = "(?:(?:this|that|these|those|it|them|the|my) ?)";
  if ((m = s.match(new RegExp(`^(?:convert|export) (?:${IT}|${IT}?(?:selected )?${KIND} )(?:(?:in)?to|as|into) (?:an? |one )?(pdf|word|docx?|excel|xlsx?|csv|json|text|txt|gif|mp4|wav|html|markdown|jpe?g|png|webp)s?(?: (?:file|document|doc|image))?$`)) ?? s.match(new RegExp(`^(?:turn|change|make|save) ${IT}?(?:selected )?${KIND} (?:(?:in)?to|as|into) (?:an? |one )?(pdf|word|docx?|excel|xlsx?|csv|json|text|txt|gif|mp4|wav|html|markdown|jpe?g|png)s?(?: (?:file|document|doc))?$`)))) return one("convert", { to: m[1]!, path: "this" });
  if ((m = s.match(new RegExp(`^(compress|shrink|merge|combine|join|zip|unzip|split)(?: up)? (?:${IT}?(?:selected )?${KIND}|these|those|them|${IT})(?: (?:together|into one(?: (?:file|pdf))?))?$`)))) return one("convert", { to: ({ compress: "small", shrink: "small", combine: "merge", join: "merge" } as Record<string, string>)[m[1]!] ?? m[1]!, path: "this" });

  // The computer itself, sums and the like
  const pc = computer(s, said, now); if (pc) return pc;

  // The volume, however it is put
  if ((m = s.match(/^(?:make it|turn it|(?:turn |put )?(?:the )?(?:volume|sound|music)|a (?:little|bit)|(?:lower|raise|increase|decrease|reduce) (?:the )?(?:volume|sound|music))? ?(?:a (?:little |tiny )?(?:bit )?|much |way |a lot )?(louder|quieter|softer|up|down)?(?: (a (?:little|bit|little bit|tiny bit)|a lot|all the way(?: up| down)?|to (?:the )?(?:max|maximum|full)))?$/)) && VOLUME.test(s)) {
    const up = /\b(?:louder|up|raise|increase)\b/.test(s), down = /\b(?:quieter|softer|down|lower|decrease|reduce)\b/.test(s), all = /all the way|max|full/.test(s);
    if (up !== down || all) return all ? one("volume.set", { level: down ? 0 : 100 }) : one("volume.step", { delta: (up ? 1 : -1) * (/\b(?:a lot|much|way)\b/.test(s) ? 30 : /\b(?:little|bit)\b/.test(s) ? 6 : 12) });
  }
  if ((m = numberize(words(said)).join(" ").match(/^(?:turn |set |put )?(?:the )?(?:volume|sound) (?:up |down )?(?:to |at )?(\d{1,3})(?: ?(?:%|percent))?$/))) return one("volume.set", { level: Math.min(100, Number(m[1])) });
  if (/^(?:go )?back (?:a|one) (?:song|track)$/.test(s)) return one("music", { cmd: "prev" });
  if (/^(?:skip|next) (?:this one|it|one)$/.test(s) || s === "skip this") return one("music", { cmd: "next" });

  if (/^(?:go back|back)$/.test(s) && k.last?.t !== "music") return one("keys", { combo: "cmd+[", times: 1 });
  // Everything the island already understood: timers, alarms, music, volume, tasks, notes, themes, questions
  const basic = matchCommand(said, now);
  if (basic) { const { t, ...a } = basic; return t === "open" ? one("open", { page: a["page" as keyof typeof a] as unknown as string }) : [{ t, a }]; }

  // The app in front
  if ((m = s.match(/^page (down|up)$/))) return one("scroll", { lines: m[1] === "up" ? -24 : 24 });
  for (const [re, c] of KEYS) if (re.test(s)) return one("keys", { combo: c, times: 1 });
  const away = /^(?:app|url|search|play|window)$/.test(k.prev?.t ?? "");
  // By its place: "the second tab", "the first video". Right after opening something, the page is not there yet.
  if ((m = s.match(/^(?:press|click|tap|hit|open|choose|pick|select|play|go to)(?: on)? (?:the |my )?(first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|4th|5th|6th) (video|result|link|button|tab|row|item|field|checkbox)$/)) && (m[2] !== "tab" || !/^open/.test(s) || !k.screens.length)) return away ? null : one("tap", { name: "", kind: m[2], nth: m[1] === "last" ? -1 : NTH.indexOf(m[1]!) % 6 + 1 });
  if ((m = s.match(/^(?:press|hit)(?: the)? (.+?)(?: (\d+|twice|three|two|four|five) ?(?:times)?)?$/))) { const c = combo(m[1]!); if (c) return one("keys", { combo: c, times: ({ twice: 2, two: 2, three: 3, four: 4, five: 5 } as Record<string, number>)[m[2] ?? ""] ?? (Number(m[2]) || 1) }); }
  if (k.last?.t === "tap" && k.last.a.kind && (m = s.match(/^(?:(?:press|click|tap|open|play|choose)(?: on)? )?(?:the )?(first|second|third|fourth|fifth|sixth|last|next) one$/))) return one("tap", { ...k.last.a, nth: m[1] === "last" ? -1 : m[1] === "next" ? Math.max(0, Number(k.last.a.nth)) + 1 : NTH.indexOf(m[1]!) + 1 });
  if (!away && (m = said.match(/^(?:press|click|tap|hit|choose)(?: on)?(?: the| my)? (.{2,40}?)(?: button| link| tab)?$/i)) && !/\b(?:and|then|it|this|that|one|first|second|third|last|next|again|times|twice|here|there)\b/i.test(m[1]!)) return one("tap", { name: m[1]! });
  if ((m = s.match(/^scroll(?: (up|down))?(?: (a lot|a bit|a little|more))?$/))) return one("scroll", { lines: (m[1] === "up" ? -1 : 1) * (m[2] === "a lot" ? 40 : m[2] === "a bit" || m[2] === "a little" ? 5 : 14) });
  if ((m = s.match(/^(?:scroll|go) to the (top|bottom)$/))) return one("scroll", { lines: m[1] === "top" ? -200 : 200 });

  // Searching and playing. Right after a site was opened, a search is meant for that site
  const here = siteOf(k.prev); if (here && (m = said.match(/^(?:search|look|find)(?:\s+up)?(?:\s+(?:for|me))?\s+(.+)$/i)) && !MORE.test(m[1]!) && !/^(?:it|that|this|the (?:first|last|latest|newest))\b/i.test(m[1]!) && !/\s(?:on|in)\s+\S+(?:\s\S+)?$/i.test(m[1]!)) return one("search", { q: m[1]!.replace(/^(?:some|a|an|the)\s+/i, ""), on: here });
  if (k.prev && (m = said.match(/^(?:play|put on)\s+(?:some\s+|the song\s+|me\s+)?(.{2,80})$/i)) && !MORE.test(m[1]!) && !/^(?:it|this|that|something|the|my)\b/i.test(m[1]!)) { const on = here === "youtube" ? "youtube" : k.prev.t === "app" && /^(?:spotify|music)$/i.test(String(k.prev.a.name)) ? String(k.prev.a.name).toLowerCase() : ""; if (on) return one("play", { q: m[1]!, on }); }
  const sites = Object.keys(SITES).filter((x) => SITES[x]!.search).join("|");
  if ((m = said.match(new RegExp(`^(?:search|look|find)(?: up)?(?: for)?(?: me)?\\s+(.+?)\\s+(?:on|in)\\s+(${sites})$`, "i")) ?? said.match(new RegExp(`^(?:search\\s+)?(${sites})(?:\\s+search)?\\s+for\\s+(.+)$`, "i")))) { const site = norm(m[2]!) in SITES ? 2 : 1; return one("search", { q: m[3 - site]!, on: norm(m[site]!) }); }
  if ((m = said.match(/^(?:google|search (?:the web |online )?for|search the web for|look up)\s+(.+)$/i)) && !MORE.test(m[1]!)) return one("search", { q: m[1]!, on: "google" });
  if ((m = said.match(/^search\s+(\S+(?:\s+\S+){0,4})$/i)) && !/^(?:for|my|the|this|that|it|in|on|through|here|again|all)\b/i.test(m[1]!) && !MORE.test(m[1]!)) return one("search", { q: m[1]!, on: "google" });
  if ((m = said.match(/^play\s+(.+?)\s+on\s+(spotify|youtube|apple music)$/i))) return one("play", { q: m[1]!, on: norm(m[2]!) === "apple music" ? "music" : norm(m[2]!) });
  if ((m = said.match(/^(?:play|put on)\s+(?:some\s+|the song\s+|me\s+)?(.{2,80})$/i)) && MUSIC.test(said) && !/^(?:it|this|that|something|the (?:first|next|last))\b/i.test(m[1]!)) return one("play", { q: m[1]! });

  if ((m = s.match(/^(?:get|bring|pull|put) (?:me )?(?:the |my )?(.+?) (?:up|open|on (?:the |my )?screen)$/))) { const app = findApp(k.apps, m[1]!); if (app) return one("app", { name: app }); }
  if ((m = s.match(/^(?:quit|exit|close) (?:the )?(.+)$/))) { const app = findApp(k.apps, m[1]!); if (app) return one("app.quit", { name: app }); }
  if (k.prev?.t === "app") { const app = findApp(k.apps, s); if (app) return one("app", { name: app }); } // "open Notes and Calendar"
  // Opening: a screen by its name, an app by its exact name, a widget, a site
  if ((m = said.match(/^(?:open|launch|start|show(?: me)?|go(?: over)? to|switch(?: over)? to|bring up|(?:take|get) me to|pull up|fire up|head(?: over)? to|visit)\s+(?:up\s+)?(.+)$/i))) {
    const what = m[1]!, n = norm(what).replace(/^(?:the|my) /, ""), named = findScreenNamed(k.screens, n, "\u0000");
    if (/^(?:the |my )?(?:this|here|it|that|current)\b/.test(n)) return null;
    // "Open my notifications" right after a site was opened means the ones there.
    const there = k.prev?.t === "url" || k.prev?.t === "search"; if (there && (named || findWidget(n)) && !findApp(k.apps, n) && !SITES[n]) return null;
    if (named && (norm(named.name) === n.replace(/ (?:screen|page|tab)$/, "") || named.id === n.replace(/ (?:screen|page|tab)$/, ""))) return one("open", { page: named.id });
    if (/^(?:isle |notch )?settings$/.test(n)) return one("open", { page: "settings" });
    const app = findApp(k.apps, n); if (app) return one("app", { name: app });
    const site = SITES[n.replace(/^website /, "")]?.url ?? address(what); if (site) return one("url", { url: site });
    const w = findWidget(n); if (w) return one("open", { page: w.id });
  }
  return null;
}

const VOLUME = /\b(?:volume|sound|louder|quieter|softer)\b|^(?:make|turn) it\b|^turn .*\bmusic\b.*\b(?:up|down)\b|^(?:lower|raise|reduce) .*music/, NTH = ["first", "second", "third", "fourth", "fifth", "sixth", "1st", "2nd", "3rd", "4th", "5th", "6th"];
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
export const MORE = /\b(?:and|then)\s+(?:then\s+)?(?:open|click|tell|find|send|write|book|buy|order|play|summari|compare|read|give|show|make|add|put|reply|email|pick|choose|download|sign|fill|type|post)/i;
/** A search on a page makes opening that page first unnecessary. */
const joined = (l: Call[]) => l.filter((c, i) => { const s = siteOf(c), n = l[i + 1]; return !(n && ((s && n.t === "search" && SITES[String(n.a.on)]?.url === c.a.url) || (n.t === "play" && ((s === "youtube" && n.a.on === "youtube") || (c.t === "app" && norm(String(c.a.name)) === "spotify" && n.a.on === "spotify"))))); });
/** About the day: a whole sentence of its own, however many commas are in it. */
function day(t: string, k: Known, now: Date): Call[] | null {
  const said = t.trim().replace(POLITE, "").replace(TAIL, "").trim(), s = norm(said); let m: RegExpMatchArray | null;
  if (k.routines?.length && named(k.routines, s.replace(/^(?:run|start|do|begin) /, ""))) return null; // their own word for it comes first
  if (parseRule(said)) return one("rule.add", { say: said });
  if ((m = s.match(/^(?:remove|delete|drop|forget) (?:the |my )?(?:(.+) rule|rule (?:about |for |with )?(.+))$/))) return one("rule.drop", { say: m[1] ?? m[2] });
  if (!MORE.test(said)) { const r = reminder(said, now); if (r) return one("remind", { ...r }); const e = eventOf(said, now); if (e) return one("event.add", { title: e.title, start: e.at, minutes: e.minutes }); }
  if (/^(?:brief me|(?:give me |what s |whats )?(?:my |the )?(?:morning |daily |day )?brief(?:ing)?|good morning|catch me up|(?:what s|whats|what is|how s|hows|how is) my day(?: (?:look|looking)(?: like)?)?)$/.test(s)) return one("brief", { kind: "day" });
  if (/^(?:recap(?: my day)?|(?:give me )?(?:a |my )?(?:day |daily )?recap|how was my day|what did i (?:do|get done) today|wrap up my day)$/.test(s)) return one("brief", { kind: "recap" });
  if ((m = digits(said).match(/^(?:start |begin |go into )?(?:a )?(?:(\d{1,3})[ -]?min(?:ute)?s? (?:of )?)?(?:deep work|focus (?:block|session|time)|quiet time)(?: for (\d{1,3}) ?min(?:ute)?s?)?$/))) return one("deepwork", { minutes: Number(m[1] ?? m[2] ?? 50) });
  if (/^(?:stop|end|finish|cancel) (?:the |my )?(?:deep work|focus (?:block|session|time)|quiet time)$/.test(s)) return one("deepwork", { on: false });
  // "Add Netflix, 15 dollars a month": a name, a price and how often, all in one sentence, is a subscription
  if ((m = said.match(/^(?:add|track|log|i (?:pay|subscribed) for)\s+(?:(?:a|my|the) )?(?:(?:new )?subscription (?:to |for |called )?)?(.+?)(?:\s+(?:to|in) my subscriptions)?$/i)) && !MORE.test(said) && !/\b(?:tasks?|notes?|reminders?|calendar|list|rule)\b/i.test(said)) { const r = readLine(m[1]!, dayOf(now)) ?? readLine(digits(m[1]!), dayOf(now)); const from = r ? m[1]!.toLowerCase().indexOf(r.name.toLowerCase()) : -1, name = r && (from < 0 ? r.name : m[1]!.slice(from, from + r.name.length)).replace(/(?<=\S) subscription$/i, ""); if (r && name) return one("subs.add", { name, price: r.price, ...(r.cur ? { currency: r.cur } : {}), every: r.every, unit: r.unit, ...(r.day ? { next: r.day } : {}) }); }
  if (/^(?:what are my subscriptions|(?:show |list |read )?(?:me )?my subscriptions|how much (?:do i (?:pay|spend) (?:for|on)|are) (?:my |all my )?subscriptions(?: cost)?(?: (?:a|per|each) (?:month|year))?|what do my subscriptions cost|(?:what|which)(?: subscription)? renews next|what s (?:my )?next (?:renewal|subscription))$/.test(s)) return one("subs.read", {});
  if ((m = s.match(/^(?:remove|delete|drop) (?:the |my )?(.+) subscription$/))) return one("subs.drop", { name: m[1] });
  const a = money(said) ?? money(digits(said)); if (a) return one("money", { ...a });
  if ((m = said.match(/^(?:what(?:['’]?s| is)|how(?:['’]?s| is)) the weather (?:like )?in ([\p{L} .'’-]{2,40}?)(?: (?:now|today|right now))?$/iu) ?? said.match(/^weather in ([\p{L} .'’-]{2,40}?)(?: (?:now|today|right now))?$/iu)) && !/\b(?:tomorrow|tonight|week|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|and)\b/i.test(m[1]!)) return one("weather.in", { place: m[1]! });
  if ((m = said.match(/^(?:run|start) (?:my |the )?(?:(.{2,60}) shortcut|shortcut (?:called |named )?(.{2,60}))$/i))) return one("shortcut.run", { name: m[1] ?? m[2] });
  if ((m = said.match(/^(?:find |show (?:me )?|any |where (?:is|are) )?(?:the |a |an |some )?([\p{L} ’'-]{3,40}?) (?:near me|nearby|around here|near here)$/iu)) && !/\b(?:and|then|file|folder)\b/i.test(m[1]!)) return one("search", { q: `${m[1]!} near me`, on: "maps" });
  return null;
}
/** What to do, or null when a model has to think about it. Several things in one breath work when every part is clear. */
export function instant(text: string, k: Known, now = new Date()): Call[] | null {
  const t = text.split(/\s+/).filter((w) => !FILLERS.has(w.toLowerCase().replace(/[^a-z]/g, ""))).join(" ").trim().replace(TAIL, "");
  if (!t || t.length > 400) return null;
  const today = day(t, k, now); if (today) return today;
  const parts = t.split(/\s*(?:[,.;]\s*(?:and\s+)?(?:then\s+)?|\s+(?:and then|then|and)\s+)\s*/i).filter((x) => /[a-z0-9]/i.test(x));
  // A list of commands wins over one command with "and" in it only when every part stands alone as an order.
  if (parts.length > 1 && parts.length <= 6 && !/^\s*(?:(?:type|dictate)\b|(?:make|create|add|save|new)\b.{0,16}\broutine\b)/i.test(t.replace(POLITE, ""))) {
    const all: (Call[] | null)[] = []; for (const p of parts) { const before = all[all.length - 1]; all.push(single(p, { ...k, prev: before === undefined ? k.prev : before?.[before.length - 1] ?? null }, now)); }
    if (all.every((x): x is Call[] => !!x)) return joined(all.flat());
    if (all.filter((x) => x && !["play", "search", "task.add", "note.add"].includes(x[0]!.t)).length > 0) { const w = single(t, k, now); return w && ["task.add", "note.add", "search", "play"].includes(w[0]!.t) && !all.slice(1).some(Boolean) ? w : null; }
  }
  return single(t, k, now);
}
