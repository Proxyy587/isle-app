import { expect, mock, test } from "bun:test";
const s = {} as import("../platform/bridge").ShelfLink; const opened: string[] = []; const g = globalThis as any; g.location ??= { search: "" }; g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) }); const real = await import("../platform/bridge");
mock.module("../platform/bridge", () => ({ ...real, bridge: { ...real.bridge, shelf: s, open: (u: string) => opened.push(u) } })); // the rest stays: other test files get this one too
import { actionFor, find, loadList, POPULAR, tool } from "./find";
import { moveNamed, movesFor, type Move } from "./moves";

const { allJobs, dropJob, make, onMade, send, startFlick } = await import("./jobs");
const EVERY = ["png", "heic", "pdf", "mp4", "mp3", "docx", "xlsx", "csv", "json", "txt"];
const names = (...l: string[]) => l.map((name) => ({ name })), ids = (l: Move[]) => l.map((m) => m.id);
test("the basics are Isle's, the rest is Flick's", () => {
  const f = (...l: string[]) => { const x = movesFor(names(...l)), all = [...x.to, ...x.does]; return [ids(all.filter((m) => !m.flick)), ids(all.filter((m) => m.flick))]; };
  expect(f("a.png")).toEqual([["jpg", "pdf", "small", "zip"], ["cutout", "crop", "read"]]); expect(f("a.jpeg", "b.jpg")).toEqual([["png", "pdf", "small", "zip"], ["cutout"]]);
  expect(f("a.pdf")).toEqual([["zip"], ["word", "jpg", "text", "small", "split", "sign"]]); expect(f("a.pdf", "b.pdf")[1]).toContain("merge"); expect(f("a.heic", "b.png")).toEqual([["jpg", "png", "pdf", "small", "zip"], []]);
  expect(f("a.png", "b.pdf")).toEqual([["zip"], []]); expect(f("a.zip")).toEqual([["unzip"], []]); expect(ids(movesFor([{ name: "Photos", folder: true }]).does)).toEqual(["zip"]); expect(f("a.docx", "b.xlsx")).toEqual([["zip"], ["pdf"]]);
});
test("a move by how it is said", () => {
  const m = (said: string, ...l: string[]) => { const x = moveNamed(names(...l), said); return x ? x.flick ?? x.id : null; };
  expect(m("docx", "a.pdf")).toBe("to-word"); expect(m("JPEG", "a.png")).toBe("jpg"); expect(m("a pdf", "a.docx")).toBe("office-pdf"); expect(m("smaller", "a.mp4")).toBe("compress"); expect(m("merge", "a.pdf", "b.pdf")).toBe("merge"); expect(m("one pdf", "a.png", "b.jpg")).toBe("pdf"); expect(m("remove the background", "a.png")).toBe("remove-bg"); expect(m("gif", "a.pdf")).toBeNull();
});
test("tools are found by plain words, and open only with files they take", async () => {
  const all = await loadList(), top = (q: string) => find(all, q).slice(0, 4).map((t) => t.id); expect(all.length).toBeGreaterThan(600); for (const id of POPULAR) expect([id, !!tool(id)]).toEqual([id, true]);
  expect(top("merge my pdf files")).toContain("pdf-merge"); expect(top("remove background")).toContain("background-remover"); expect(top("count words")).toContain("word-counter"); expect(find(all, "zzqqx")).toEqual([]);
  expect(actionFor(tool("pdf-compress")!, ["/a/x.pdf"])).toBe("tool:pdf-compress"); expect(actionFor(tool("pdf-merge")!, ["/a/x.pdf"])).toBeNull(); expect(actionFor(tool("pdf-compress")!, ["/a/x.png"])).toBeNull(); expect(actionFor(tool("background-remover")!, ["/a/x.png"])).toBe("remove-bg"); expect(actionFor(tool("invoice-generator")!, ["/a/x.png"])).toBeNull();
  for (const m of ["excel-to-csv", "csv-to-excel", "text-to-pdf", ...EVERY.flatMap((k) => { const x = movesFor([{ name: `a.${k}` }, { name: `b.${k}` }]), y = movesFor([{ name: `a.${k}` }]); return [...x.to, ...x.does, ...y.to, ...y.does].filter((v) => v.flick).map((v) => v.web!); })]) expect([m, !!tool(m)]).toEqual([m, true]);
});
test("work goes one after another, a stuck file lets go, and what Flick saves comes back", async () => {
  const back: [string[], boolean][] = []; let tellBack: Parameters<typeof s.onFlick>[0] = () => {}, stuck = true, here = true; const stopped: number[] = [];
  Object.assign(s, { make: (w: string, p: string[]) => (stuck ? new Promise(() => {}) : w === "zip" ? Promise.reject(new Error("The zip could not be made.")) : Promise.resolve([`${p[0]}.${w}`])), flickSend: async () => (here ? 7 : null), flickWeb: async () => "51234.ab", flickStop: (id: number) => { stopped.push(id); }, onFlick: (cb: typeof tellBack) => { tellBack = cb; } });
  onMade((p, away) => back.push([p, away])); startFlick(); const jpg = moveNamed(names("a.png"), "jpg")!, zip = moveNamed(names("a.png"), "zip")!;
  const first = make(jpg, ["/a.png"]); await new Promise((r) => setTimeout(r, 5)); expect(allJobs()[0]!.state).toBe("run"); const second = make(jpg, ["/b.png"]); stuck = false; dropJob(allJobs()[1]!.id); expect((await first).state).toBe("bad"); expect((await second).paths).toEqual(["/b.png.jpg"]); expect(allJobs()).toHaveLength(0);
  expect((await make(zip, ["/a"])).why).toBe("The zip could not be made"); expect((await send({ action: "merge", web: "pdf-merge", paths: ["/a.pdf", "/b.pdf"], label: "Merge" })).how).toBe("sent"); expect(allJobs().map((j) => [j.state, j.label])).toEqual([["away", "In Flick: 2 files"]]);
  tellBack({ id: 7, paths: ["/merged.pdf"], over: false }); expect(allJobs()).toHaveLength(0); tellBack({ id: 7, paths: ["/merged 2.pdf"], over: false }); tellBack({ id: 7, paths: [], over: true }); expect(back).toEqual([[["/b.png.jpg"], false], [["/merged.pdf"], true], [["/merged 2.pdf"], true]]);
  await send({ action: "wheel", web: "", paths: ["/a"], label: "More" }); dropJob(allJobs()[0]!.id); expect(stopped).toEqual([7]); here = false; expect((await send({ action: "to-word", web: "pdf-to-word", paths: ["/a.pdf"], label: "Word" })).how).toBe("site"); await send({ action: "wheel", web: "", paths: ["/a.pdf"], label: "More" });
  expect(opened).toEqual(["https://www.useflick.site/tools/pdf-to-word/#isle=51234.ab", "https://www.useflick.site/home/#isle=51234.ab"]); expect(allJobs()[0]!.site).toBe(true);
});
