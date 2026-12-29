// Files by voice: which ones "this" is, and doing the work here or in Flick, with a short answer to say.
import { bridge } from "../platform/bridge";
import { shelfPicked, shelfThis } from "../pages/shelf";
import { actionFor, find, loadList, tool, type Tool } from "./find";
import { make, send, siteOf } from "./jobs";
import { extOf, moveNamed, movesFor, nameOf } from "./moves";

/** Named files; else what is picked on the shelf, what is selected in the file manager, or what came on the shelf last. */
export async function theseFiles(said: unknown): Promise<string[]> {
  const l = (Array.isArray(said) ? said : [said]).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim());
  const named = l.filter((x) => !/^(?:this|that|it|these|those|them|selected|selection|shelf|the shelf)$/i.test(x)); if (named.length) return named;
  const picked = shelfPicked(); if (picked.length) return picked;
  const sel = await bridge.shelf.selected(); return sel.length ? sel : shelfThis();
}
/** `show`: the page that goes with the answer. */
export interface Said { ok: boolean; text: string; paths: string[]; show?: string }
const no = (text: string): Said => ({ ok: false, text, paths: [] });
async function hand(action: string, web: string, paths: string[], label: string): Promise<Said> {
  const r = await send({ action, web, paths, label }); if (r.how === "bad") return no(r.why);
  return r.how === "sent" ? { ok: true, text: "It is open in Flick. Save it there and it comes back to your shelf", paths: [], show: "shelf" } : { ok: true, text: "It is open in your browser, on the Flick website, with the file in it", paths: [] };
}
export async function convert(to: string, said: unknown): Promise<Said> {
  const paths = await theseFiles(said); if (!paths.length) return no("Which file? Put it on the shelf, or select it first");
  const names = paths.map((p) => ({ name: nameOf(p) })), m = moveNamed(names, to);
  if (m?.flick) return hand(m.flick, m.web ?? "", paths, m.label);
  if (m) { const j = await make(m, paths); return j.state === "bad" ? no(j.why) : { ok: true, text: j.paths.length === 1 ? `Made ${nameOf(j.paths[0]!)}` : `Made ${j.paths.length} files`, paths: j.paths, show: "shelf" }; }
  const f = movesFor(names), can = [...f.to, ...f.does].map((x) => x.label), was = extOf(names[0]!.name).toUpperCase();
  if (/merge|join|combine/.test(to) && paths.length < 2) return no("That needs at least two files");
  return no(was === to.toUpperCase() ? `It already is a ${was}` : can.length ? `That kind of file can become ${f.to.map((x) => x.label).join(", ") || can.join(", ")}` : "Nothing can be made from that kind of file");
}
const describe = (t: Tool) => `${t.id}: ${t.about}${t.files ? " takes files" : ""}`;
export async function lookFor(what: string): Promise<string[]> { return find(await loadList(), what, 6).map(describe); }
export async function use(id: string, files: unknown): Promise<Said> {
  await loadList(); const t = tool(id); if (!t) return no("There is no tool with that name");
  const paths = t.files ? await theseFiles(files ?? "this") : [], a = actionFor(t, paths); if (a) return hand(a, t.id, paths, t.name);
  bridge.open(siteOf(t.id)); return { ok: true, text: `${t.name} is open in your browser`, paths: [] };
}
