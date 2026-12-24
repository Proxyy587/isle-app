// The Model part of Settings, Voice: what is ready to use first, everything that still needs setting up behind one button.
import type { Provider } from "../platform/assist";
import { glyph } from "../shell/glyphs";
import { esc } from "../shell/ui";

type ModelKey = "voiceFastModel" | "voiceNormalModel";
export interface ModelView {
  brains: Provider[] | null; current: string; models: Record<ModelKey, string>;
  /** The list of what can be set up is open. */
  more: boolean;
  /** The provider whose key is being typed in. */
  open: string;
  /** The model whose name is being typed in by hand. */
  typing: ModelKey | "";
}

const WORDS: Record<string, string> = { gpt: "GPT", oss: "OSS", deepseek: "DeepSeek" };
/** "anthropic/claude-haiku-5-5" -> "Claude Haiku 5.5". Only for show: the real name is what is sent. */
export function modelName(id: string): string {
  const name = (id.split("/").pop() ?? id).replace(/(\d)-(?=\d{1,2}(?:\D|$))/g, "$1.");
  return name.split(/[-_]/).filter(Boolean).map((w) => WORDS[w.toLowerCase()] ?? w[0]!.toUpperCase() + w.slice(1)).join(" ");
}

const GROUPS: [Provider["kind"], string][] = [["cli", "A plan you already have"], ["local", "On this computer"], ["key", "Your own key"]];

function pick(p: Provider, k: ModelKey, label: string, at: number, v: ModelView): string {
  const own = v.models[k], base = p.models[at] ?? p.models[0] ?? "", list = p.models.slice(0, 300), odd = own && !list.includes(own);
  const field = v.typing === k || !list.length
    ? `<input class="stext" data-text="${k}" value="${esc(own)}" placeholder="Model name" aria-label="${label} model" spellcheck="false" autocomplete="off">`
    : `<select class="msel" data-model="${k}" aria-label="${label} model">${base ? `<option value=""${own ? "" : " selected"}>${esc(modelName(base))}</option>` : ""}${odd ? `<option value="${esc(own)}" selected>${esc(modelName(own))}</option>` : ""}${list.filter((m) => m !== base).map((m) => `<option value="${esc(m)}"${m === own ? " selected" : ""}>${esc(modelName(m))}</option>`).join("")}<option value="?">Other…</option></select>`;
  return `<label class="mpick"><span>${label}</span>${field}</label>`;
}

/** Whose key this is, as far as its beginning tells. Pasted in the wrong place it would be sent to the wrong company. */
export const keyOwner = (key: string): string | null => { const k = key.trim(); return k.startsWith("sk-ant-") ? "anthropic" : k.startsWith("sk-or-") ? "openrouter" : k.startsWith("gsk_") ? "groq" : /^AIza[\w-]{20,}$/.test(k) ? "google" : /^sk-(?:proj|svcacct|admin)-/.test(k) ? "openai" : null; };
const keyForm = (p: Provider) => `<div class="keyrow">${p.id === "custom" ? `<input class="stext" data-base placeholder="https://… /v1" aria-label="Server address" autocomplete="off" spellcheck="false">` : ""}<input class="stext" type="password" data-key placeholder="${p.ready ? "Paste a new key" : "Paste your key"}" aria-label="Key" autocomplete="off" spellcheck="false"><button class="chip sm pri" data-savekey="${p.id}">Save</button></div>`;

/** One you can use now. The chosen one also shows its models. */
function choice(p: { id: string; name: string; hint: string }, on: boolean, under = ""): string {
  return `<div class="mitem${on ? " on" : ""}"><button class="mopt" data-brain="${p.id}" role="radio" aria-checked="${on}"><div class="what"><b>${esc(p.name)}</b><span>${esc(p.hint)}</span></div><i class="mcheck">${on ? glyph("check") : ""}</i></button>${under}</div>`;
}

export function modelsHtml(v: ModelView, note: string): string {
  const all = v.brains, head = `<p class="mnote">${esc(note)}</p>`;
  if (!all) return `${head}<div class="scard"><div class="srow"><div class="what"><span>Looking for what you have…</span></div></div></div>`;
  const ready = all.filter((p) => p.ready), away = all.filter((p) => !p.ready), lost = away.find((p) => p.id === v.current);
  const chosen = (p: Provider) => {
    const keyed = p.kind !== "key" ? "" : v.open === p.id ? keyForm(p) : `<div class="mkey"><span>Your key is saved on this computer</span><button class="chip sm" data-changekey="${p.id}">Change</button><button class="chip sm warn" data-forgetkey="${p.id}">Remove</button></div>`;
    const single = p.models.length === 1 && !v.models.voiceFastModel && !v.models.voiceNormalModel && !v.typing; // nothing to choose
    const picks = single ? `<div class="mkey"><span>Uses ${esc(modelName(p.models[0]!))}</span></div>` : `<div class="mpicks">${pick(p, "voiceFastModel", "Fast", 0, v)}${pick(p, "voiceNormalModel", "Normal", 1, v)}</div>`;
    return `<div class="munder">${picks}${keyed}</div>`;
  };
  const list = ready.map((p) => choice(p, p.id === v.current, p.id === v.current ? chosen(p) : "")).join("");
  const gone = lost ? choice({ ...lost, hint: `Not ready. ${lost.hint}` }, true) : "";
  const none = choice({ id: "none", name: "No model", hint: "Built-in commands only. Nothing is sent anywhere" }, v.current === "none");
  const open = v.more || !ready.length, rest = away.filter((p) => p !== lost || p.kind === "key");
  const setUp = (p: Provider) => {
    const form = p.kind === "key" && v.open === p.id;
    return `<div class="msetup"><div class="srow"><div class="what"><b>${esc(p.name)}</b><span>${esc(p.hint)}</span></div><div class="val"><button class="chip sm" data-setup="${p.id}">${p.kind === "key" ? form ? "Cancel" : p.id === "custom" ? "Add" : "Add key" : "Check again"}</button></div></div>${form ? keyForm(p) : ""}</div>`;
  };
  const groups = GROUPS.map(([k, name]) => { const g = rest.filter((p) => p.kind === k); return g.length ? `<h5>${name}</h5>${g.map(setUp).join("")}` : ""; }).join("");
  const more = rest.length ? `<div class="scard mmore">${ready.length ? `<button class="mopt" data-moremodels aria-expanded="${open}"><div class="what"><b>Set up another</b><span>${esc(rest.slice(0, 3).map((p) => p.name).join(", "))}${rest.length > 3 ? ` and ${rest.length - 3} more` : ""}</span></div><i class="mchev">${glyph("right")}</i></button>` : ""}${open ? groups : ""}</div>` : "";
  return `${head}<div class="scard mlist" role="radiogroup" aria-label="Model">${list}${gone}${none}</div>${more}`;
}
