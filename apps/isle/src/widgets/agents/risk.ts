// A small tag on a permission question, from the tool's name only: what kind of thing is it about to do.
// Pure and conservative: a name we do not know gets no tag, never a guess. A command shell can do anything, so it says so.
export type Risk = "read" | "write" | "network" | "run";
export interface RiskTag { risk: Risk; label: string }

const LABEL: Record<Risk, string> = { read: "Read-only", write: "Writes files", network: "Network", run: "Runs a command" };
const READ = new Set(["read", "glob", "grep", "ls", "notebookread", "todoread", "view", "find", "cat", "list", "search", "exitplanmode", "todowrite", "taskoutput"]);
const WRITE = new Set(["edit", "write", "multiedit", "notebookedit", "apply_patch", "applypatch", "str_replace_editor", "create", "delete", "move", "rename"]);
const NET = new Set(["webfetch", "websearch", "fetch", "browser"]);
const RUN = new Set(["bash", "shell", "exec", "run", "powershell", "terminal", "task", "agent"]);

export function riskTag(tool: string | undefined | null): RiskTag | null {
  const t = (tool ?? "").trim().toLowerCase();
  if (!t) return null;
  // Tools from connected servers (mcp__server__tool) talk to an outside service.
  if (t.startsWith("mcp__") || t.startsWith("mcp:")) return { risk: "network", label: LABEL.network };
  const risk: Risk | null = RUN.has(t) ? "run" : NET.has(t) ? "network" : WRITE.has(t) ? "write" : READ.has(t) ? "read" : null;
  return risk ? { risk, label: LABEL[risk] } : null;
}

/** The tag as markup, or an empty string. Colour comes from the class (css). */
export function riskHtml(tool: string | undefined | null): string {
  const r = riskTag(tool);
  return r ? `<span class="rtag r-${r.risk}">${r.label}</span>` : "";
}
