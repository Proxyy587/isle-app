// Flick's tools by name (list.json, read on first use), so Isle can find the right one and open it there.
import { kindOf, nameOf } from "./moves";

/** `on`: the kinds of file it can start with; `any`: all of them. `files`: it wants files. `big`: an editor of its own. */
export interface Tool { id: string; name: string; about: string; words: string; on: string[]; files: boolean; big: boolean; two: boolean }
let all: Tool[] = [], coming: Promise<Tool[]> | null = null;
export const loadList = () => (coming ??= import("./list.json").then((m) => (all = (m.default as string[][]).map(([id, name, about, words, on, has]) => ({ id: id!, name: name!, about: about!, words: words!, on: on ? on.split(" ") : [], files: has!.includes("f"), big: has!.includes("s"), two: has!.includes("2") })))));
export const tools = () => all;
export const tool = (id: string) => all.find((t) => t.id === id);
/** The big editors, by the name Flick's wheel has for them. */
const BIG: Record<string, [string, string]> = { "background-remover": ["remove-bg", "image"], "image-to-text": ["ocr", "image"], "image-annotator": ["annotate", "image"], "share-safely": ["share-safely", "image"], "scan-to-pdf": ["scan", "image"], "burn-subtitles": ["subtitles", "video"], "pdf-editor": ["sign", "pdf"], "read-aloud": ["read", "text"] };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const SMALL = new Set("a an the to of for my me i in into from with and or it this that some make do how tool file files please can you".split(" "));
/** Wanted most, in this order: they come first when nothing was typed and win between equals. */
export const POPULAR = ["pdf-merge", "pdf-editor", "background-remover", "pdf-to-word", "image-to-text", "qr-code-generator", "video-to-gif", "screen-recorder", "invoice-generator", "resume-builder", "pdf-compress", "image-cropper"];
const rank = new Map(POPULAR.map((id, i) => [id, POPULAR.length - i]));

export function find(list: readonly Tool[], said: string, most = 40): Tool[] {
  const typed = norm(said).split(" ").filter(Boolean), want = typed.filter((w) => !SMALL.has(w)), q = want.length ? want : typed; if (!q.length) return [];
  const whole = q.join(" "), out: { t: Tool; n: number }[] = [];
  for (const t of list) {
    const name = norm(t.name), words = name.split(" "), more = norm(t.words).split(" "), about = norm(t.about); let n = 0, missed = 0;
    for (const w of q) {
      if (words.includes(w)) n += 10; else if (words.some((x) => x.startsWith(w))) n += 7; else if (more.includes(w)) n += 5; else if (more.some((x) => x.startsWith(w))) n += 3.5; else if (w.length > 2 && ` ${about}`.includes(` ${w}`)) n += 2; else missed++;
    }
    // One stray word in a sentence is fine, half of them is not.
    if (!n || missed > (q.length > 2 ? 1 : 0)) continue;
    if (name === whole) n += 30; else if (name.startsWith(whole)) n += 12; else if (name.includes(whole)) n += 6;
    out.push({ t, n: n - missed * 4 - words.length * 0.4 + (rank.get(t.id) ?? 0) * 0.15 });
  }
  return out.sort((a, b) => b.n - a.n || a.t.name.localeCompare(b.t.name)).slice(0, most).map((x) => x.t);
}
/** Flick's word for the kind of all these files. */
function flickKind(paths: string[]): string {
  const k = new Set(paths.map((p) => { const x = kindOf(nameOf(p)); return x === "sheet" ? "office" : x === "photo" || x === "folder" ? "other" : x; })); return k.size === 1 ? [...k][0]! : "other";
}
/** How Flick opens this tool with these files; nothing when it cannot. */
export function actionFor(t: Tool, paths: string[]): string | null {
  if (!paths.length || (t.two && paths.length < 2)) return null; const k = flickKind(paths);
  if (t.big) { const b = BIG[t.id]; return b && b[1] === k ? b[0] : null; }
  return t.on.includes("any") || t.on.includes(k) ? `tool:${t.id}` : null;
}
/** Made for just this kind of file, not for any. */
export const madeFor = (t: Tool, paths: string[]) => !t.on.includes("any") && t.files && !!actionFor(t, paths);
export const popular = () => POPULAR.map(tool).filter((t): t is Tool => !!t);
export const site = (t: Tool) => `https://www.useflick.site/tools/${t.id}/`;
export const GET = "https://www.useflick.site/download/";

