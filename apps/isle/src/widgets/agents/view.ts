// Shared markup for an agent row (Agents page and the widget). Flat tonal rows, a coloured monogram per harness
// (own palette, no vendor marks), one state pill.
import { contextFill, type AgentRow, type RowState } from "./model";
import { esc } from "../../shell/ui";
import { AGENT_MARKS } from "./marks";
import { riskHtml } from "./risk";
import { ringSvg } from "../../shell/cards";

const HUE: Record<string, string> = { claude: "#e0825f", codex: "#8fb0ff", gemini: "#9b8cff", opencode: "#3ddc97", aider: "#ffd84d", cursor: "#c7c7cc", amp: "#ff6b8b", droid: "#4dd0e1", goose: "#b0e060", qwen: "#a78bfa", crush: "#ff8fd8", copilot: "#c7c7cc", windsurf: "#34e0a1", cline: "#c7c7cc", kiro: "#b794ff", kimi: "#4d8bff", mistral: "#ff9f43", deepseek: "#4d8bff", grok: "#e5e5ea", trae: "#3ddc97", junie: "#ff6bd6", devin: "#3ddc97", openhands: "#ffd84d", ollama: "#e5e5ea", roocode: "#c7c7cc" };
/** The harness's real brand mark when we have one, else its first letter. */
export const mark = (id: string, name: string): string => {
  const m = AGENT_MARKS[id];
  return m ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${m.d}"${m.rule ? ` fill-rule="${m.rule}"` : ""}/></svg>` : esc(name[0]!);
};
export const hue = (id: string) => HUE[id] ?? "#8e8e93";
export const STATE_LABEL: Record<RowState, string> = { running: "Working", waiting: "Needs you", idle: "Idle", done: "Done", failed: "Failed", cancelled: "Stopped" };
export const SRC: Record<string, string> = { acp: "ACP", hook: "Hooks", history: "History", proc: "Detected" };

export function elapsed(iso?: string): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${Math.round(s / 360) / 10} h`.replace(".0", "");
  return `${Math.round(s / 86400)} d`;
}

const folderOf = (cwd: string) => cwd.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
/** One short line under the name: what it is doing now, else how long it has run. Never more. */
const subline = (r: AgentRow): string => {
  const now = (r.now ?? "").trim();
  return now ? (now.length > 46 ? now.slice(0, 45) + "…" : now) : r.startedAt ? elapsed(r.startedAt) : "";
};
/** Only the states that matter get a pill; quiet ones are just the dot on the logo. */
const PILL: Partial<Record<RowState, string>> = { running: "Working", waiting: "Needs you", failed: "Failed" };

export function agentRow(r: AgentRow, open: boolean, canAnswer: boolean): string {
  const fill = contextFill(r);
  const place = r.source === "proc" ? r.title : folderOf(r.cwd) || (r.title !== r.agent.name ? r.title : "");
  const sub = r.ask ? "" : subline(r); // a question already says what it wants
  return `<div class="arow s-${r.state}${open ? " open" : ""}" data-key="${esc(r.key)}" role="button" tabindex="0">
    <div class="aline"><span class="mono" style="--h:${hue(r.agent.id)}">${mark(r.agent.id, r.agent.name)}<i class="dot"></i></span>
      <div class="amain"><b>${esc(r.agent.name)}${place ? ` <em>${esc(place)}</em>` : ""}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</div>
      ${fill !== null && r.state !== "idle" ? `<span class="ctxring" title="Context ${Math.round(fill * 100)}% used">${ringSvg(fill, `Context ${Math.round(fill * 100)}% used`)}</span>` : ""}${PILL[r.state] ? `<span class="st">${PILL[r.state]}</span>` : ""}</div>
    ${r.ask ? `<div class="ask">${riskHtml(r.ask.tool)}<span class="asum">${esc(r.ask.summary || r.ask.tool)}</span>${r.ask.holdable && canAnswer ? `<button class="chip pri sm" data-ans="allow" data-rid="${esc(r.ask.requestId)}">Allow</button><button class="chip sm" data-ans="deny" data-rid="${esc(r.ask.requestId)}">Deny</button>` : `<span class="dim">In its terminal</span>`}</div>` : ""}
    ${open ? `<div class="adetail"><div class="dim">${[esc(r.cwd || "Folder unknown"), r.plan ? `${r.plan.done}/${r.plan.total} steps` : "", r.usage?.costUsd !== undefined ? `$${r.usage.costUsd.toFixed(2)}` : "", fill !== null ? `context ${Math.round(fill * 100)}%` : ""].filter(Boolean).join(" · ")}</div>
      ${r.plan ? `<ul class="plan">${r.plan.entries.map((e) => `<li class="${e.status}">${esc(e.content)}</li>`).join("")}</ul>` : ""}
      ${r.subagents.length ? `<div class="subs">${r.subagents.map((s) => `<div class="sub s-${s.state}"><i class="dot"></i>${esc(s.name)}<span class="dim">${esc(s.last ?? s.state)}</span></div>`).join("")}</div>` : ""}
      ${r.source === "proc" ? `<div class="dim">Basic view. Hooks add plans and questions.</div>` : ""}</div>` : ""}</div>`;
}

export const KNOWN = [["claude", "Claude Code"], ["codex", "Codex"], ["gemini", "Gemini CLI"], ["opencode", "opencode"], ["aider", "Aider"], ["cursor", "Cursor Agent"], ["amp", "Amp"], ["droid", "Droid"], ["goose", "Goose"]] as const;
