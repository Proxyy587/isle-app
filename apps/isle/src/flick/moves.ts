// What can be done with files, by kind. The basics happen in Isle, with what the system already has. The rest is Flick's,
// the app beside this one: it opens with the files, and what is saved there comes back to the shelf. Without the app its
// website opens with the files in it.

export type Kind = "image" | "photo" | "pdf" | "video" | "audio" | "office" | "sheet" | "csv" | "json" | "text" | "zip" | "folder" | "other";
const ENDS: [Kind, string][] = [
  ["image", "png jpg jpeg webp gif bmp"], ["photo", "heic tif tiff"], ["pdf", "pdf"], ["video", "mp4 m4v mov webm mkv avi"], ["audio", "mp3 m4a wav ogg opus flac aac aif aiff"],
  ["office", "docx pptx"], ["sheet", "xlsx"], ["csv", "csv tsv"], ["json", "json"], ["zip", "zip"], ["text", "txt md log yml yaml xml html css js ts"],
];
const KIND = new Map(ENDS.flatMap(([k, l]) => l.split(" ").map((e) => [e, k] as const)));
export const nameOf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
export const extOf = (name: string) => (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "").toLowerCase();
export const kindOf = (name: string, folder = false): Kind => (folder ? "folder" : KIND.get(extOf(name)) ?? "other");

export interface Move {
  id: string;
  /** What is on the button: "PDF" after Turn into, or "Merge". */
  label: string;
  /** While it runs: "Making a PDF". */
  busy: string;
  /** Flick does it: the name of its move, or `tool:` and one of its tools. Without it Isle does. */
  flick?: string;
  /** The same on Flick's website, for when the app is not here: the tool, or nothing for its start page. */
  web?: string;
  /** Needs this many files at least. */
  min?: number;
  /** For one file only. */
  one?: boolean;
}
const own = (id: string, label: string, busy: string, rest: Partial<Move> = {}): Move => ({ id, label, busy, ...rest });
const its = (id: string, label: string, flick: string, web: string, rest: Partial<Move> = {}): Move => ({ id, label, busy: label, flick, web, ...rest });
const one = { one: true }, two = { min: 2 };
const JPG = own("jpg", "JPG", "Making a JPG"), PNG = own("png", "PNG", "Making a PNG"), PDF = own("pdf", "PDF", "Making a PDF"), SMALL = own("small", "Make smaller", "Making it smaller"), ZIP = own("zip", "Zip", "Zipping");

/** `to`: what it can become. `more`: what else can be done with it. */
const MOVES: Record<Kind, { to: Move[]; does: Move[] }> = {
  image: { to: [JPG, PNG, PDF], does: [SMALL, ZIP, its("cutout", "Remove background", "remove-bg", "background-remover"), its("crop", "Crop", "crop", "image-cropper", one), its("read", "Copy its text", "ocr", "image-to-text", one)] },
  photo: { to: [JPG, PNG, PDF], does: [SMALL, ZIP] },
  pdf: { to: [its("word", "Word", "to-word", "pdf-to-word"), its("jpg", "JPG", "to-jpg", "pdf-to-jpg"), its("text", "Text", "to-txt", "pdf-to-text")], does: [ZIP, its("merge", "Merge", "merge", "pdf-merge", two), its("small", "Make smaller", "compress", "pdf-compress"), its("split", "Split", "split", "pdf-split", one), its("sign", "Sign", "sign", "pdf-editor", one)] },
  video: { to: [its("gif", "GIF", "gif", "video-to-gif", one), its("mp3", "Sound only", "extract-audio", "extract-audio-from-video", one)], does: [ZIP, its("merge", "Merge", "join", "video-joiner", two), its("small", "Make smaller", "compress", "compress-video", one), its("trim", "Trim", "trim", "trim-video", one)] },
  audio: { to: [its("wav", "WAV", "to-wav", "audio-to-wav", one)], does: [ZIP, its("merge", "Join", "join", "audio-joiner", two), its("small", "Make smaller", "compress", "audio-compressor"), its("clean", "Clean up", "clean-sound", "audio-cleaner")] },
  office: { to: [its("pdf", "PDF", "office-pdf", "office-to-pdf"), its("text", "Text", "to-txt", "document-to-text")], does: [ZIP] },
  sheet: { to: [its("pdf", "PDF", "office-pdf", "office-to-pdf"), its("csv", "CSV", "tool:excel-to-csv", "excel-to-csv", one)], does: [ZIP] },
  csv: { to: [its("json", "JSON", "json", "csv-to-json"), its("excel", "Excel", "tool:csv-to-excel", "csv-to-excel", one)], does: [ZIP] },
  json: { to: [its("csv", "CSV", "csv", "json-to-csv")], does: [ZIP, its("tidy", "Tidy up", "format", "json-formatter")] },
  text: { to: [its("pdf", "PDF", "tool:text-to-pdf", "text-to-pdf", one)], does: [ZIP] },
  zip: { to: [], does: [own("unzip", "Unzip", "Unzipping")] },
  folder: { to: [], does: [ZIP] },
  other: { to: [], does: [ZIP] },
};
/** Everything Flick can do with these files: its wheel opens. */
export const WHEEL: Move = its("more", "More", "wheel", "");

/** What fits these files. Mixed kinds: only what works on all of them. */
export function movesFor(names: { name: string; folder?: boolean }[]): { to: Move[]; does: Move[] } {
  if (!names.length) return { to: [], does: [] };
  const kinds = names.map((n) => kindOf(n.name, n.folder)), l = [...new Set(kinds)].map((k) => MOVES[k]), n = names.length, was = new Set(names.map((x) => extOf(x.name).replace("jpeg", "jpg")));
  const fit = (f: "to" | "does") => l[0]![f].filter((a) => l.every((x) => x[f].some((b) => b.id === a.id && b.flick === a.flick)) && n >= (a.min ?? 1) && !(a.one && n > 1) && !(was.size === 1 && was.has(a.id)));
  return { to: fit("to"), does: fit("does") };
}
/** "turn it into a pdf", "jpg", "make it smaller": the move somebody means. */
export function moveNamed(names: { name: string; folder?: boolean }[], said: string): Move | null {
  const s = said.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().replace(/\bjpeg\b/, "jpg").replace(/\bdocx?\b/, "word").replace(/\bxlsx?\b/, "excel").replace(/\btxt\b/, "text"), f = movesFor(names);
  const all = [...f.to, ...f.does], hit = all.find((x) => x.id === s || x.label.toLowerCase() === s); if (hit) return hit;
  if (/\b(?:small\w*|compress|shrink|reduce)\b/.test(s)) return all.find((x) => x.id === "small") ?? null;
  if (/\b(?:merge|combine|join|together)\b/.test(s)) return all.find((x) => x.id === "merge") ?? null;
  if (/\bbackground\b/.test(s)) return all.find((x) => x.id === "cutout") ?? null;
  return all.find((x) => new RegExp(`\\b${x.id}\\b`).test(s)) ?? null;
}
