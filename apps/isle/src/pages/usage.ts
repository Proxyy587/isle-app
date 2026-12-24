// Settings > AI usage: what Isle has asked of the models, in numbers a person can place. Counted on this computer
// (src-tauri/src/brain/usage.rs); this only adds it up and draws it.
import { isoDay, type UsedBook, type UsedRow } from "../platform/assist";
import { esc } from "../shell/ui";
import type { Entry } from "../voice/diary";

export type Span = "1" | "7" | "30" | "all";
export interface Sum { answers: number; input: number; cached: number; output: number; about: number }
const none = (): Sum => ({ answers: 0, input: 0, cached: 0, output: 0, about: 0 });
const plus = (a: Sum, r: Sum) => { a.answers += r.answers; a.input += r.input; a.cached += r.cached; a.output += r.output; a.about += r.about; return a; };
export const total = (s: Sum) => s.input + s.output;

/** "claude-haiku-5-5-20260915" is Claude Haiku 5.5; anything else keeps the name its maker gave it. */
export function modelName(id: string): string {
  const c = /claude-(haiku|sonnet|opus|fable)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id); if (c) return `Claude ${c[1]![0]!.toUpperCase()}${c[1]!.slice(1)} ${c[2]}${c[3] ? `.${c[3]}` : ""}`;
  return /^(?:haiku|sonnet|opus|fable)$/.test(id) ? `Claude ${id[0]!.toUpperCase()}${id.slice(1)}` : id.split("/").pop() || "Unknown model";
}
export const count = (n: number) => (n < 1000 ? String(Math.round(n)) : n < 999_500 ? `${(n / 1000).toFixed(n < 9950 ? 1 : 0).replace(/\.0$/, "")}k` : `${(n / 1e6).toFixed(n < 9.95e6 ? 1 : 0).replace(/\.0$/, "")}M`);

export function sumUp(book: UsedBook, span: Span, now = new Date()) {
  const last = span === "all" ? 0 : Number(span), first = last ? isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - last + 1)) : "";
  const all = none(), models = new Map<string, Sum>(), uses = new Map<UsedRow["what"], Sum>(), days: { day: string; sum: Sum }[] = [], dates = Object.keys(book.days).sort();
  // Days without use are days too: leaving them out would make a quiet week look busy.
  const from = first || dates[0] || isoDay(now), n = Math.min(400, Math.max(1, Math.round((Date.parse(isoDay(now)) - Date.parse(from)) / 864e5) + 1));
  for (let i = n - 1; i >= 0; i--) { const day = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)), sum = none(); for (const r of book.days[day] ?? []) { plus(sum, r); plus(all, r); const m = modelName(r.model); models.set(m, plus(models.get(m) ?? none(), r)); uses.set(r.what, plus(uses.get(r.what) ?? none(), r)); } days.push({ day, sum }); }
  const big = <K>(m: Map<K, Sum>) => [...m].sort((a, b) => total(b[1]) - total(a[1]));
  // Days before the count began say nothing about how much is used in a day.
  return { all, days, models: big(models), uses: big(uses), since: dates[0] ?? "", counted: days.filter((d) => d.day >= (dates[0] ?? "")).length };
}

const USES: Record<UsedRow["what"], string> = { ask: "Questions and requests", job: "Working in your apps", dictate: "Tidying dictation" };
const date = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const answers = (n: number) => `${n.toLocaleString()} ${n === 1 ? "answer" : "answers"}`;
/** The line above the bars for one day, or for all of them. */
export const readout = (day: string, s: Sum) => `${date(day)}: ${total(s) ? `${count(total(s))} tokens, ${answers(s.answers)}` : "nothing"}`;

export function usageHtml(book: UsedBook | null, span: Span): string {
  if (!book) return `<div class="scard"><div class="srow"><div class="what"><span>Adding it up…</span></div></div></div>`;
  const u = sumUp(book, span), all = total(u.all);
  if (!u.since) return `<div class="scard uempty"><b>Nothing used yet</b><span>Ask Isle something that needs a model, and what it used shows up here. Common requests such as timers and widgets need none.</span></div>`;
  const seg = `<div class="seg sm plain" data-span>${([["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["all", "All"]] as const).map(([v, n]) => `<button type="button" data-spanv="${v}" aria-selected="${v === span}">${n}</button>`).join("")}</div>`;
  const top = Math.max(1, ...u.days.map((d) => total(d.sum))), busy = u.days.length > 1, avg = u.counted > 1 ? `${count(all / u.counted)} a day on average` : "Counting began today";
  const chart = busy ? `<div class="uread" data-uread data-rest="${esc(avg)}">${esc(avg)}</div><div class="ubars" style="--n:${u.days.length}">${u.days.map((d) => { const t = total(d.sum); return `<span class="ubar" tabindex="0" role="img" aria-label="${esc(readout(d.day, d.sum))}" data-day="${esc(readout(d.day, d.sum))}"><i style="height:${t ? Math.max(3, (t / top) * 100).toFixed(1) : 0}%"></i></span>`; }).join("")}</div><div class="uaxis"><span>${date(u.days[0]!.day)}</span><span>Today</span></div>` : "";
  const rows = (l: [string, Sum][]) => l.map(([n, s]) => `<div class="urow"><b title="${esc(n)}">${esc(n)}</b><span>${answers(s.answers)}</span><em class="tnum">${count(total(s))}</em><i><u style="width:${all ? Math.max(1, (total(s) / all) * 100).toFixed(1) : 0}%"></u></i></div>`).join("") || `<div class="urow"><span>Nothing in this time</span></div>`;
  return `<div class="scard ucard"><div class="uhead"><div><strong class="tnum">${count(all)}</strong><span>tokens</span></div>${seg}</div>${chart}
<div class="ustats"><div><b class="tnum">${u.all.answers.toLocaleString()}</b><span>Answers</span></div><div><b class="tnum">${u.all.answers ? count(all / u.all.answers) : 0}</b><span>Per answer</span></div><div><b class="tnum">${count(all - u.all.cached)}</b><span>New</span></div><div title="What the model still knew from the step before. It costs a fraction of new text"><b class="tnum">${count(u.all.cached)}</b><span>Read again</span></div></div></div>
<h4>Models</h4><div class="scard ulist">${rows(u.models)}</div><h4>What for</h4><div class="scard ulist">${rows(u.uses.map(([k, s]) => [USES[k] ?? USES.ask, s]))}</div>
<p class="unote">A token is about four letters; a picture of the screen is roughly a thousand. “Read again” is what the model still knew from the step before, and it costs a fraction of new text. Isle counts only what it asks for itself, since ${date(u.since)}, and the count stays on this computer. With Claude Code, Codex and the like it comes out of the plan you are signed in with; with a key, out of that account.${u.all.about ? ` ${answers(u.all.about)} estimated, because the service gave no numbers.` : ""} <button class="lnk" data-clearusage>Start again from zero</button></p>`;
}

/** When something was, the way people say it. */
export function when(at: number, now = Date.now()): string {
  const m = Math.floor((now - at) / 60_000); if (m < 1) return "Just now"; if (m < 60) return `${m} min ago`; const d = new Date(at), t = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return isoDay(d) === isoDay(new Date(now)) ? t : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}, ${t}`;
}
/** What Isle did lately, newest first. A line opens to show its steps. `all`: more than the first few. */
export function historyHtml(l: Entry[], on: boolean, open: number, all: boolean): string {
  const sw = `<div class="srow"><div class="what"><b>Keep a history</b><span>The last 60 requests, on this computer only. The text Isle types for you is not in it</span></div><div class="val"><button class="sw" role="switch" data-sw="voiceDiary" aria-checked="${on}" aria-label="Keep a history"></button></div></div>`;
  const rows = [...l].reverse(), some = all ? rows : rows.slice(0, 6);
  const one = (e: Entry) => {
    const cost = e.took ? `${count(e.took.input + e.took.output)} tokens` : "no model", ended = e.how === "stopped" ? "stopped" : e.how === "bad" ? "did not work" : "", steps = e.did.length ? `<ol>${e.did.map((d) => `<li>${esc(d)}</li>`).join("")}</ol>` : "", is = e.at === open;
    return `<div class="hrow${is ? " open" : ""}"><button type="button" data-entry="${e.at}" aria-expanded="${is}"><b>${esc(e.by ? `${e.by}${e.said ? `: ${e.said}` : ` used Isle`}` : e.said)}</b><span>${[when(e.at), ended, cost].filter(Boolean).join(" · ")}</span></button>${is ? `<div class="hmore">${steps}${e.say && !e.did.includes(e.say) ? `<p>${esc(e.say)}</p>` : ""}${e.took ? `<p>${esc(modelName(e.took.model))}, ${answers(e.took.answers)}: ${count(e.took.input)} read (${count(e.took.cached)} from memory), ${count(e.took.output)} written. ${(e.ms / 1000).toFixed(1)} s</p>` : ""}</div>` : ""}</div>`;
  };
  return `<h4>Lately</h4><div class="scard hist">${sw}${some.map(one).join("")}</div>${rows.length ? `<p class="unote">${rows.length > some.length ? `<button class="lnk" data-allhistory>Show all ${rows.length}</button> · ` : ""}<button class="lnk" data-clearhistory>Clear the history</button></p>` : ""}`;
}
