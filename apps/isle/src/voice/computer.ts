// Everyday things to do with the computer itself, understood without a model: how it looks, its windows, its settings,
// a screenshot, a sum. Pure functions: tools.ts does what they say, src-tauri/src/platform/control_* knows how.
import type { Call } from "./lines";
import { numberize, words } from "./spoken";

/** The panes of the system's settings Isle can open, and what people call them. */
const PANES: [string, RegExp][] = [
  ["wifi", /^(?:wi ?fi|wireless|internet)$/], ["bluetooth", /^bluetooth$/], ["keyboard", /^keyboard(?: shortcuts?)?$/], ["displays", /^(?:displays?|monitors?|screen|brightness|night shift|night light)$/], ["sound", /^(?:sound|audio|speakers?|microphone)$/],
  ["battery", /^(?:battery|power|low power mode|battery saver)$/], ["focus", /^(?:focus|do not disturb|dnd)$/], ["notifications", /^notifications?$/], ["privacy", /^(?:privacy|security|privacy and security|permissions?)$/], ["appearance", /^(?:appearance|theme|dark mode)$/],
  ["wallpaper", /^(?:wallpaper|background|desktop background)$/], ["trackpad", /^(?:trackpad|touchpad)$/], ["mouse", /^mouse$/], ["network", /^(?:network|vpn)$/], ["update", /^(?:(?:software|system) updates?|updates?)$/], ["storage", /^storage$/], ["login", /^(?:login items|startup apps?|startup)$/], ["printers", /^printers?(?: and scanners?)?$/], ["date", /^(?:date|time|date and time)$/],
];
const pane = (s: string) => PANES.find(([, re]) => re.test(s))?.[0] ?? null;
export const PANE_IDS = PANES.map(([k]) => k);

const IT = "(?: (?:this|the|that|my|current|it))*", WIN = `${IT}(?: (?:window|app|one|screen|it|this))?`;
/** Whole requests only: anything more than this is for somebody who can think about it. */
const SAYS: [RegExp, string][] = [
  [/^(?:(?:turn|switch) (?:on|to)|switch (?:over )?to|go|enable|use|activate|change to|set(?: it)?(?: to)?) (?:the )?(?:dark|night)(?: mode| theme| appearance)?$|^dark mode(?: on)?$|^(?:turn|switch) dark mode on$|^(?:turn|switch) off light mode$|^make (?:it|everything|my (?:mac|computer|pc|laptop)|the (?:screen|computer|mac)) dark$/, "dark"],
  [/^(?:(?:turn|switch) (?:on|to)|switch (?:over )?to|go|enable|use|activate|change to|set(?: it)?(?: to)?) (?:the )?light(?: mode| theme| appearance)$|^light mode(?: on)?$|^(?:turn|switch) off dark mode$|^(?:turn|switch) dark mode off$|^dark mode off$|^disable dark mode$/, "light"],
  [/^lock(?: (?:my|the|this))?(?: (?:mac|macbook|computer|pc|laptop|screen|it))?$/, "lock"],
  [/^(?:(?:put|send) (?:my|the|this) (?:mac|macbook|computer|pc|laptop) to sleep|(?:make )?(?:my |the |this )?(?:mac|macbook|computer|pc|laptop) (?:go to )?sleep|sleep (?:my |the |this )?(?:mac|macbook|computer|pc|laptop))$/, "sleep"],
  [/^(?:turn|switch) (?:off (?:the |my )?(?:screen|display|monitor)|(?:the |my )?(?:screen|display|monitor) off)$/, "screen.off"],
  [/^(?:take |grab |make |get )?(?:me )?(?:a |another )?(?:screen ?shot|screen ?grab|picture of (?:the|my) screen)(?: of (?:the |my )?(?:whole |entire |full )?(?:screen|desktop|display|everything))?$|^(?:capture|screenshot) (?:the |my )?(?:whole |entire )?(?:screen|desktop)$/, "shot"],
  [/^(?:take |grab |make |get )?(?:a )?(?:screen ?shot|screen ?grab) of (?:this|the|that|a|my)(?: current)? window$|^(?:capture|screenshot) (?:this|the) window$/, "shot.window"],
  [/^(?:take |grab |make |get )?(?:a )?(?:screen ?shot|screen ?grab) of (?:a |this |the )?(?:part|area|selection|region|section)(?: of (?:the|my) screen)?$|^(?:capture|screenshot|snip) (?:an? |the |this )?(?:area|part|selection|region)$/, "shot.area"],
  [/^(?:start |begin |do |make )?(?:a |the )?(?:screen recording|recording (?:of )?(?:my|the) screen)$|^record (?:my|the) screen$/, "record"],
  [/^(?:show|go to|take me to|see|reveal) (?:me )?(?:the |my )?desktop$|^(?:minimi[sz]e|hide) (?:everything|all(?: (?:the|my))?(?: windows)?|all of them)$/, "desktop"],
  [/^(?:show|see) (?:me )?(?:all )?(?:of )?(?:the |my |all )?(?:open )?windows$|^(?:open |show )?mission control$|^(?:open |show )?task view$/, "windows"],
  [new RegExp(`^minimi[sz]e${WIN}$`), "win.min"], [new RegExp(`^hide${IT} (?:window|app)$|^hide this$`), "win.hide"], [new RegExp(`^close${IT} window$`), "win.close"],
  [new RegExp(`^(?:(?:make|put|turn|set)${WIN} )?(?:to |go |in |into |enter |toggle |exit |leave )?(?:in |to |into )?full ?screen(?: mode| this| it)?$`), "win.full"],
  [new RegExp(`^(?:maximi[sz]e|fill the screen with)${WIN}$|^make${IT} (?:window )?(?:fill the screen|as big as possible)$`), "win.max"],
  [new RegExp(`^cent(?:er|re)${WIN}$|^(?:put|move)${WIN} (?:in|to) the (?:middle|cent(?:er|re))$`), "win.center"],
];
const SIDES: Record<string, string> = { left: "win.left", right: "win.right", top: "win.top", bottom: "win.bottom" };
const SIDE = new RegExp(`^(?:put|move|snap|send|tile|place|throw|drag)${WIN} (?:(?:to|on|onto|at) )?(?:the )?(left|right|top|bottom)(?: (?:half|side|hand side))?(?: of (?:the|my) screen)?$`);

const one = (t: string, a: Record<string, unknown> = {}): Call[] => [{ t, a }];
const does = (what: string, by?: number): Call[] => one("computer", by === undefined ? { do: what } : { do: what, to: by });

/** `s`: the words in lower case and without signs. `said`: as they were spoken. */
export function computer(s: string, said: string, now = new Date()): Call[] | null {
  for (const [re, what] of SAYS) if (re.test(s)) return does(what);
  let m = s.match(SIDE); if (m) return does(SIDES[m[1]!]!);

  // How bright it is
  if (/\b(?:brightness|brighter|dimmer|dim)\b/.test(s)) {
    const n = numberize(words(said)).join(" ").match(/^(?:(?:turn|set|put|change|make) )?(?:the |my )?(?:screen )?brightness (?:up |down )?(?:to |at )?(\d{1,3})(?: ?(?:%|percent))?$/); if (n) return does("bright", Math.min(100, Number(n[1])));
    if (/^(?:(?:turn|set|put) )?(?:the |my )?(?:screen )?brightness (?:all the way up|(?:up )?to (?:the )?(?:max|maximum|full))$|^(?:full|max|maximum) brightness$/.test(s)) return does("bright", 100);
    const by = /\b(?:a lot|much|way)\b/.test(s) ? 30 : /\b(?:little|bit)\b/.test(s) ? 7 : 15, t = s.replace(/ ?\b(?:a lot|much|way|a (?:little|tiny)? ?bit|a little)\b/g, "").trim();
    if (/^(?:(?:turn|put) (?:up )?(?:the |my )?(?:screen )?brightness(?: up)?|(?:increase|raise) (?:the |my )?(?:screen )?brightness|brightness up|(?:make (?:the |my )?(?:screen|display|it) )?brighter|brighten(?: up)?(?: the| my)? (?:screen|display))$/.test(t)) return does("brighter", by);
    if (/^(?:(?:turn|put) (?:down )?(?:the |my )?(?:screen )?brightness(?: down)?|(?:lower|decrease|reduce) (?:the |my )?(?:screen )?brightness|brightness down|(?:make (?:the |my )?(?:screen|display|it) )?dimmer|dim(?: the| my)? (?:screen|display))$/.test(t)) return does("brighter", -by);
  }
  // Switches of the system. What it lets nobody else turn on is one click away in its settings.
  if ((m = s.match(/^(?:(?:turn|switch) (on|off) |(enable|disable|connect|disconnect) )(?:the |my )?(.+)$/) ?? s.match(/^(?:turn|switch) (?:the |my )?(.+) (on|off)$/))) {
    const last = m[2] === "on" || m[2] === "off", on = last ? m[2] === "on" : m[1] ? m[1] === "on" : /^(?:enable|connect)$/.test(m[2] ?? ""), what = last ? m[1]! : m[3]!;
    if (/^(?:wi ?fi|wireless)$/.test(what)) return does(on ? "wifi.on" : "wifi.off");
    const p = /^(?:bluetooth|do not disturb|dnd|focus(?: mode)?|low power mode|battery saver|night shift|night light)$/.test(what) ? pane(what.replace(/ mode$/, (x) => (/^low/.test(what) ? x : ""))) : null; if (p) return one("computer", { do: "settings", of: p });
  }
  if ((m = s.match(/^(?:open|show(?: me)?|go to|take me to) (?:the |my )?(.+?) (?:settings?|preferences)$/) ?? s.match(/^(?:open|show(?: me)?|go to) (?:the )?settings? (?:for|of) (?:the |my )?(.+)$/))) { const p = pane(m[1]!); if (p) return one("computer", { do: "settings", of: p }); }

  // The keyboard's own ways, in whatever app is in front
  if (/^(?:open )?(?:a |an )?(?:new )?(?:private|incognito)(?: (?:window|tab|mode))?$/.test(s)) return does("private");
  if (/^(?:redo|redo (?:that|it)|do it again after undo)$/.test(s)) return one("keys", { combo: "cmd+shift+z", times: 1 });
  if (/^(?:reset (?:the )?zoom|(?:zoom (?:to )?)?(?:actual|normal|original) size|(?:set )?zoom (?:to )?(?:100|normal|a hundred percent))$/.test(s)) return one("keys", { combo: "cmd+0", times: 1 });
  if (/^(?:quit|exit|close) (?:this|the|the current) app$/.test(s)) return one("keys", { combo: "cmd+q", times: 1 });
  if (/^print(?: (?:this|it|the|that))?(?: (?:page|document|file))?$/.test(s)) return one("keys", { combo: "cmd+p", times: 1 });
  if ((m = said.match(/^(?:find|search for|look for)\s+(?:the word |the words )?["“]?(.{1,60}?)["”]?\s+(?:on|in)\s+(?:this|the)\s+(?:page|document|file|tab)$/i))) return [...one("keys", { combo: "cmd+f", times: 1 }), ...one("type", { text: m[1]! })];
  if (/^(?:pause|stop) (?:the |this )?(?:video|movie|clip|film|podcast|episode)$/.test(s)) return one("music", { cmd: "pause" });
  if (/^(?:resume|unpause|continue) (?:the |this )?(?:video|movie|clip|film|podcast|episode)$/.test(s)) return one("music", { cmd: "play" });

  // Places on the disk
  if ((m = s.match(/^(?:open|show(?: me)?|go to|take me to) (?:the |my )?(downloads?|documents?|desktop|pictures|photos|movies|music)(?: folder)$/) ?? s.match(/^(?:open|show(?: me)?|go to) (?:the |my )?(downloads|documents)$/))) return one("file.open", { path: `~/${({ download: "Downloads", document: "Documents", photos: "Pictures" } as Record<string, string>)[m[1]!] ?? m[1]![0]!.toUpperCase() + m[1]!.slice(1)}` });

  // Going somewhere, writing to someone
  if ((m = said.match(/^(?:(?:get|show|give)(?: me)? )?(?:the )?directions?\s+to\s+(.{2,80})$/i) ?? said.match(/^(?:how do i get|navigate|take me)\s+to\s+((?:the\s+)?(?:nearest\s+)?.{2,80})$/i)) && (/^(?:.*direction|navigate|how do i get)/i.test(said)) && !/\b(?:and|then|from)\b/i.test(m[1]!)) return one("url", { url: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(m[1]!.replace(/^the\s+/i, ""))}` });
  if (/^(?:compose|write|start|open|new|create|draft)(?: (?:a|an|me))*(?: new)? e ?mail$/.test(s)) return one("email");
  if ((m = said.match(/^(?:make |create |add )?(?:a )?new note[\s:,]+(?:that says |saying )?(.{2,300})$/i))) return one("note.add", { text: m[1]! });
  if ((m = said.match(/^(?:add|put)\s+(.{1,120}?)\s+(?:to|on)\s+(?:my |the )?(shopping|grocery|groceries) list$/i))) return one("task.add", { text: `Buy ${m[1]!.replace(/^(?:some|a|an)\s+/i, "")}` });

  // Things it knows by itself
  if (/^(?:how much (?:battery|charge)(?: (?:do i have|is left|have i got))?(?: left)?|(?:what s|whats|what is) (?:my|the) battery(?: (?:level|percentage|at))?|(?:battery|charge) (?:level|percentage|status)|how s (?:my|the) battery)$/.test(s)) return does("battery");
  if (/^(?:(?:what s|whats|what is) (?:the |today s )date(?: today)?|what (?:day|date) is (?:it|today)(?: today)?|(?:what s|whats|what is) today)$/.test(s)) return one("answer", { text: now.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) });
  if (/^(?:(?:what s|whats|what is|how s|hows|how is) the weather(?: (?:like|today|now|outside|like today))?|show(?: me)? the weather|weather)$/.test(s)) return one("open", { page: "weather" });
  if (/^(?:what s|whats|what is|show(?: me)? what s) (?:on )?(?:my )?(?:calendar|agenda|schedule)(?: (?:for )?today)?$/.test(s)) return one("open", { page: "calendar" });
  if (/^(?:what did i (?:last )?copy(?: last)?|show(?: me)? what i copied)$/.test(s)) return one("open", { page: "clipboard" });
  const c = clock(s, now); if (c) return one("answer", { text: c });
  const n = sum(said); return n ? one("answer", { text: n }) : null;
}

/** Cities whose zone has another name, or that people shorten. */
const ZONES: Record<string, string> = { "san francisco": "America/Los_Angeles", sf: "America/Los_Angeles", california: "America/Los_Angeles", seattle: "America/Los_Angeles", la: "America/Los_Angeles", nyc: "America/New_York", boston: "America/New_York", miami: "America/New_York", washington: "America/New_York", texas: "America/Chicago", austin: "America/Chicago", india: "Asia/Kolkata", delhi: "Asia/Kolkata", "new delhi": "Asia/Kolkata", mumbai: "Asia/Kolkata", bangalore: "Asia/Kolkata", bengaluru: "Asia/Kolkata", kolkata: "Asia/Kolkata", chennai: "Asia/Kolkata", japan: "Asia/Tokyo", osaka: "Asia/Tokyo", china: "Asia/Shanghai", beijing: "Asia/Shanghai", uk: "Europe/London", england: "Europe/London", germany: "Europe/Berlin", munich: "Europe/Berlin", france: "Europe/Paris", spain: "Europe/Madrid", barcelona: "Europe/Madrid", italy: "Europe/Rome", milan: "Europe/Rome", korea: "Asia/Seoul", melbourne: "Australia/Melbourne", "abu dhabi": "Asia/Dubai" };
const DAYS: Record<string, [number, number]> = { christmas: [12, 25], "christmas eve": [12, 24], "new year": [1, 1], "new years": [1, 1], "new year s": [1, 1], "new year s day": [1, 1], "new year s eve": [12, 31], halloween: [10, 31], "valentine s day": [2, 14], valentines: [2, 14] };
/** The time somewhere else, and how long until a day everybody knows. */
export function clock(s: string, now = new Date()): string | null {
  let m = s.match(/^(?:what s |whats |what is |tell me )?(?:the )?(?:current )?time (?:is it )?in (.+?)(?: (?:now|right now))?$/) ?? s.match(/^what time is it (?:now )?in (.+?)(?: (?:now|right now))?$/);
  if (m) {
    const c = m[1]!.replace(/^the /, ""), zone = ZONES[c] ?? Intl.supportedValuesOf("timeZone").find((z) => z.split("/").pop()!.replace(/_/g, " ").toLowerCase() === c); if (!zone) return null;
    return `${now.toLocaleTimeString("en", { timeZone: zone, hour: "numeric", minute: "2-digit" })}, ${now.toLocaleDateString("en", { timeZone: zone, weekday: "long" })}`;
  }
  m = s.match(/^how (?:many days|long) (?:is it |are (?:there )?|are left )?(?:left )?(?:until|till|til|to|before) (.+)$/); const d = m && DAYS[m[1]!]; if (!d) return null;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate()); let to = new Date(now.getFullYear(), d[0] - 1, d[1]); if (to < day) to = new Date(now.getFullYear() + 1, d[0] - 1, d[1]);
  const n = Math.round((to.getTime() - day.getTime()) / 864e5); return n === 0 ? "It is today" : n === 1 ? "1 day, so tomorrow" : `${n} days`;
}

const UNITS: Record<string, [string, number]> = {}; const unit = (kind: string, by: number, ...names: string[]) => { for (const x of names) UNITS[x] = [kind, by]; };
unit("m", 1, "m", "meter", "meters", "metre", "metres"); unit("m", 1000, "km", "kilometer", "kilometers", "kilometre", "kilometres"); unit("m", 0.01, "cm", "centimeter", "centimeters", "centimetre", "centimetres"); unit("m", 0.001, "mm", "millimeter", "millimeters");
unit("m", 1609.344, "mile", "miles"); unit("m", 0.3048, "foot", "feet", "ft"); unit("m", 0.0254, "inch", "inches"); unit("m", 0.9144, "yard", "yards");
unit("g", 1, "g", "gram", "grams"); unit("g", 1000, "kg", "kilo", "kilos", "kilogram", "kilograms"); unit("g", 453.59237, "pound", "pounds", "lb", "lbs"); unit("g", 28.349523125, "ounce", "ounces", "oz");
unit("l", 1, "liter", "liters", "litre", "litres"); unit("l", 0.001, "ml", "milliliter", "milliliters", "millilitre", "millilitres"); unit("l", 3.785411784, "gallon", "gallons"); unit("l", 0.2365882365, "cup", "cups");
unit("s", 1, "second", "seconds"); unit("s", 60, "minute", "minutes"); unit("s", 3600, "hour", "hours"); unit("s", 86400, "day", "days"); unit("s", 604800, "week", "weeks");
unit("b", 1, "megabyte", "megabytes", "mb"); unit("b", 1024, "gigabyte", "gigabytes", "gb"); unit("b", 1048576, "terabyte", "terabytes", "tb");
const nice = (n: number) => n.toLocaleString("en", { maximumFractionDigits: Math.abs(n) >= 100 ? 1 : Math.abs(n) >= 1 ? 2 : 4 });

/** A sum, a share or a measure, or null. Money is not here: its rates change every day. */
export function sum(said: string): string | null {
  const t = said.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[?!=]+|\.(?!\d)/g, " ").replace(/%/g, " percent ").replace(/([-+*/×÷])/g, " $1 ").replace(/\s+/g, " ").trim();
  const n = numberize(t.split(" ")).join(" ").replace(/^(?:what s|what's|whats|what is|how much is|calculate|work out|compute|convert) /, ""), N = "(-?\\s?\\d+(?:\\.\\d+)?)", f = (x: string) => Number(x.replace(/\s/g, ""));
  let m = n.match(new RegExp(`^${N} percent of ${N}$`)); if (m) return nice((f(m[1]!) * f(m[2]!)) / 100);
  if ((m = n.match(new RegExp(`^${N} ([a-z]+) (?:in|to|into|as) ([a-z]+)$`)))) return measure(f(m[1]!), m[2]!, m[3]!);
  if ((m = n.match(new RegExp(`^how many ([a-z]+) (?:are |is )?(?:in |are in |is in )?${N} ([a-z]+)$`)))) return measure(f(m[2]!), m[3]!, m[1]!);
  if ((m = n.match(new RegExp(`^how many ([a-z]+) (?:are )?in (?:a|an|one) ([a-z]+)$`)))) return measure(1, m[2]!, m[1]!);
  const OPS: Record<string, string> = { plus: "+", "+": "+", minus: "-", "-": "-", times: "*", "multiplied by": "*", x: "*", "*": "*", "×": "*", "divided by": "/", over: "/", "/": "/", "÷": "/" };
  const parts = n.split(/ (plus|minus|times|multiplied by|divided by|over|x|[-+*/×÷]) /); if (parts.length < 3 || parts.length > 15 || !parts.every((p, i) => (i % 2 ? OPS[p] : /^\d+(?:\.\d+)?$/.test(p)))) return null;
  // Times and divided by come first, as on paper.
  const nums = [Number(parts[0])], ops: string[] = []; for (let i = 1; i < parts.length; i += 2) { const o = OPS[parts[i]!]!, v = Number(parts[i + 1]); if (o === "*") nums.push(nums.pop()! * v); else if (o === "/") { if (!v) return null; nums.push(nums.pop()! / v); } else { ops.push(o); nums.push(v); } }
  const r = nums.slice(1).reduce((a, b, i) => (ops[i] === "+" ? a + b : a - b), nums[0]!); return Number.isFinite(r) ? nice(r) : null;
}
function measure(n: number, from: string, to: string): string | null {
  const heat: Record<string, string> = { celsius: "c", centigrade: "c", fahrenheit: "f" }, a = heat[from], b = heat[to]; if (a && b) return a === b ? null : a === "c" ? `${nice((n * 9) / 5 + 32)} °F` : `${nice(((n - 32) * 5) / 9)} °C`;
  const x = UNITS[from], y = UNITS[to]; return x && y && x[0] === y[0] && from !== to ? `${nice((n * x[1]) / y[1])} ${to}` : null;
}
