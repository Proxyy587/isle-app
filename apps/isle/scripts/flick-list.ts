// The names of Flick's tools (github.com/Proxyy587/flick, the same owner, MIT), so Isle can find the right one and open it
// there. No code of a tool is copied: Flick does the work.
//   bun scripts/flick-list.ts ../path/to/flick
import { existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const from = resolve(process.argv[2] ?? ""), at = join(from, "packages/tools/src/manifest.generated.ts");
if (!existsSync(at)) throw new Error("Give the folder of a Flick checkout");
const { MANIFEST } = (await import(at)) as { MANIFEST: { id: string; name: string; description: string; keywords: string[]; accepts: { text?: boolean; mime?: string[]; min?: number }; studio?: boolean }[] };
/** Which files Flick lets this tool start with, by the same rule as its own wheel (`fitsWheel`). */
const on = (id: string, a: { text?: boolean; mime?: string[] }) => {
  const m = a.mime ?? [], has = (p: string) => m.some((x) => x.startsWith(p)); if (m.includes("*/*")) return "any";
  return [["image", m.some((x) => x.startsWith("image/") && !x.includes("svg"))], ["pdf", has("application/pdf")], ["video", has("video/")], ["audio", has("audio/")], ["office", m.some((x) => x.includes("officedocument"))], ["zip", has("application/zip")],
    ["json", has("application/json") || (!!a.text && /(^|-)json(-|$)/.test(id))], ["csv", has("text/csv") || (!!a.text && /(^|-)csv(-|$)/.test(id))], ["text", !!a.text]].filter(([, y]) => y).map(([k]) => k).join(" ");
};
const list = MANIFEST.map((t) => [t.id, t.name, t.description, t.keywords.slice(0, 6).join(" "), on(t.id, t.accepts), (t.studio ? "s" : "") + (t.accepts.mime?.length ? "f" : "") + ((t.accepts.min ?? 1) > 1 ? "2" : "")]);
writeFileSync(resolve(import.meta.dir, "../src/flick/list.json"), `[\n${list.map((t) => JSON.stringify(t)).join(",\n")}\n]\n`);
console.log(`${list.length} tools`);
