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
interface Slot { say: string; tokens: number; now: boolean }
const hourly = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
/** The bars: the hours of a day, or the days. A count that began a few days ago is not lost at the edge of an empty month. */
export function slots(book: UsedBook, span: Span, l: Entry[] = [], now = new Date()): { by: "hour" | "day"; bars: Slot[]; from: string; missing: number } {
  const u = sumUp(book, span, now), today = isoDay(now);
  const byDay = (u: ReturnType<typeof sumUp>) => {
    const bars = u.days.slice(-Math.max(7, u.counted)).map((d) => ({ say: `${date(d.day)}: ${total(d.sum) ? `${count(total(d.sum))} tokens, ${answers(d.sum.answers)}` : "nothing"}`, tokens: total(d.sum), now: d.day === today }));
    return { by: "day", bars, from: date(u.days[u.days.length - bars.length]!.day), missing: 0 } as const;
  };
  if (u.counted > 1) return byDay(u);
  // What was counted before the hours were kept still has a time in the history, as far as the history goes back.
  const kept = Array<number>(24).fill(0), told = Array<number>(24).fill(0);
  for (const r of book.days[today] ?? []) for (const [h, n] of Object.entries(r.hours ?? {})) if (kept[Number(h)] !== undefined) kept[Number(h)]! += n;
  for (const e of l) { const d = new Date(e.at); if (e.took && isoDay(d) === today) told[d.getHours()]! += e.took.input + e.took.output; }
  const all = total(u.all), sum = (a: number[]) => a.reduce((x, y) => x + y, 0), most = kept.map((n, h) => Math.max(n, told[h]!)), use = sum(most) <= all ? most : kept, missing = Math.max(0, all - sum(use));
  if (missing > all / 2) return { ...byDay(sumUp(book, "7", now)), missing }; // hours that are mostly unknown say nothing; the days do
  return { by: "hour", bars: use.map((n, h) => ({ say: `${hourly(h)}: ${n ? `${count(n)} tokens` : "nothing"}`, tokens: n, now: h === now.getHours() })), from: hourly(0), missing: missing > all * 0.03 ? missing : 0 };
}
/** The round number just above the highest bar, for the line across the top. */
export function ceiling(n: number): number { const p = 10 ** Math.floor(Math.log10(Math.max(1, n))); return [1, 2, 3, 4, 5, 6, 8, 10].map((x) => x * p).find((x) => x >= n)!; }

export function usageHtml(book: UsedBook | null, span: Span, l: Entry[] = []): string {
  if (!book) return `<div class="scard"><div class="srow"><div class="what"><span>Adding it up…</span></div></div></div>`;
  const u = sumUp(book, span), all = total(u.all);
  if (!u.since) return `<div class="scard uempty"><b>Nothing used yet</b><span>Ask Isle something that needs a model, and what it used shows up here. Common requests such as timers and widgets need none.</span></div>`;
  const seg = `<div class="seg sm plain" data-span>${([["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["all", "All"]] as const).map(([v, n]) => `<button type="button" data-spanv="${v}" aria-selected="${v === span}">${n}</button>`).join("")}</div>`;
  const c = slots(book, span, l), top = ceiling(Math.max(...c.bars.map((b) => b.tokens))), rest = `${all ? answers(u.all.answers) : span === "1" ? "Nothing used today" : "Nothing used in this time"}${u.all.answers ? `, ${count(all / u.all.answers)} each` : ""}${all && u.counted > 1 ? ` · ${count(all / u.counted)} a day` : ""}`;
  const chart = `<div class="uread" data-uread data-rest="${esc(rest)}">${esc(rest)}</div><div class="uplot"><span class="uline"><i>${all ? count(top) : ""}</i></span><span class="uline mid"><i>${all ? count(top / 2) : ""}</i></span><div class="ubars" style="--n:${c.bars.length}">${c.bars.map((b) => `<span class="ubar${b.now ? " now" : ""}" tabindex="0" role="img" aria-label="${esc(b.say)}" data-day="${esc(b.say)}"><i style="height:${b.tokens ? Math.max(3, (b.tokens / top) * 100).toFixed(1) : 0}%"></i></span>`).join("")}</div></div><div class="uaxis">${c.by === "hour" ? [0, 6, 12, 18].map((h) => `<span>${hourly(h)}</span>`).join("") + "<span></span>" : `<span>${c.from}</span><span>Today</span>`}</div>${c.missing ? `<p class="umiss">${c.by === "day" ? "The hours of a day show here from tomorrow" : `${count(c.missing)} of today has no bar: it is from before Isle kept the time`}</p>` : ""}`;
  const parts = ([["New", u.all.input - u.all.cached, "What the model read for the first time"], ["Read again", u.all.cached, "What the model still knew from the step before. It costs a fraction of new text"], ["Written", u.all.output, "What the model answered"]] as const);
  const split = all ? `<div class="usplit" aria-hidden="true">${parts.map(([, n], i) => (n ? `<i data-p="${i}" style="flex-grow:${Math.max(n / all, 0.006).toFixed(4)}"></i>` : "")).join("")}</div><div class="ukey">${parts.map(([name, n, why], i) => `<div title="${why}"><i data-p="${i}"></i><span>${name}</span><b class="tnum">${count(n)}</b></div>`).join("")}</div>` : "";
  const rows = (l: [string, Sum][]) => l.map(([n, s]) => `<div class="urow"><b title="${esc(n)}">${esc(n)}</b><span>${answers(s.answers)}</span><em class="tnum">${count(total(s))}</em><i><u style="width:${all ? Math.max(1, (total(s) / all) * 100).toFixed(1) : 0}%"></u></i></div>`).join("") || `<div class="urow"><span>Nothing in this time</span></div>`;
  return `<div class="scard ucard"><div class="uhead"><div><strong class="tnum">${count(all)}</strong><span>tokens</span></div>${seg}</div>${chart}${split}</div>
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
