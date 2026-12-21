import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChangelog, type Release } from "./changelog";

/** Reads the repo-root CHANGELOG.md at build time (this runs only while Next renders the static page). */
export function loadChangelog(): Release[] {
  for (const p of [join(process.cwd(), "../../CHANGELOG.md"), join(process.cwd(), "CHANGELOG.md")]) {
    try { return parseChangelog(readFileSync(p, "utf8")); } catch { /* try the next place */ }
  }
  return [];
}
