import { expect, test } from "bun:test";
import type { Provider } from "../platform/assist";
import { modelName, modelsHtml, type ModelView } from "./models";

const P = (id: string, kind: Provider["kind"], ready: boolean, models: string[] = []): Provider => ({ id, name: id, kind, ready, models, sees: true, hint: `${id} hint` });
const all = [P("claude", "cli", true, ["haiku", "sonnet"]), P("codex", "cli", false), P("ollama", "local", false), P("openrouter", "key", false, ["a/b"]), P("groq", "key", true, ["openai/gpt-oss-20b"])];
const view = (o: Partial<ModelView> = {}): ModelView => ({ brains: all, current: "claude", models: { voiceFastModel: "", voiceNormalModel: "" }, more: false, open: "", typing: "", ...o });

test("model names read like names", () => {
  expect(["haiku", "claude-haiku-5-5", "anthropic/claude-opus-5.6", "gpt-6.2-sol", "openai/gpt-oss-120b", "deepseek/deepseek-v4.1-flash-1214", "llama4:8b"].map(modelName))
    .toEqual(["Haiku", "Claude Haiku 5.5", "Claude Opus 5.6", "GPT 6.2 Sol", "GPT OSS 120b", "DeepSeek V4.1 Flash 1214", "Llama4:8b"]);
});
test("only what is ready shows until the person asks for more", () => {
  const h = modelsHtml(view(), "note");
  expect(h).toContain('data-brain="claude"'); expect(h).toContain('data-brain="groq"'); expect(h).toContain('data-brain="none"');
  expect(h).not.toContain('data-setup="codex"'); expect(h).toContain("data-moremodels");
  const m = modelsHtml(view({ more: true }), "note"); for (const id of ["codex", "ollama", "openrouter"]) expect(m).toContain(`data-setup="${id}"`);
});
test("with nothing ready, what can be set up is already open", () => {
  const h = modelsHtml(view({ brains: all.map((p) => ({ ...p, ready: false })), current: "" }), "n");
  expect(h).toContain('data-setup="claude"'); expect(h).not.toContain("data-moremodels");
});
test("a chosen one that is not ready stays visible and says so", () => { expect(modelsHtml(view({ current: "ollama" }), "n")).toContain("Not ready. ollama hint"); });
test("a model typed by hand stays chosen, and names are escaped", () => {
  const h = modelsHtml(view({ models: { voiceFastModel: "x<y", voiceNormalModel: "" } }), "n");
  expect(h).toContain('value="x&lt;y" selected'); expect(h).not.toContain("x<y");
});
test("a pasted key says whose it is", async () => {
  const { keyOwner } = await import("./models");
  expect(["sk-ant-api03-x", "sk-or-v1-x", "gsk_abc", ` AIza${"x".repeat(35)} `, "sk-proj-abc", "sk-abc", "hello"].map(keyOwner)).toEqual(["anthropic", "openrouter", "groq", "google", "openai", null, null]);
});
