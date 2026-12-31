// Your day: what is still to come today, from the calendar, the reminders and the to-dos, in one list by time. And Rules:
// what Isle does by itself, each with a switch.
import { bridge, type CalEvent } from "../platform/bridge";
import { DAY_EVENT, addRule, calmUntil, dayNow, rules, setCalm, setRules, setTasks, tasks } from "../day/store";
import { knowApps, ruleOf } from "../day/make";
import { glyph } from "../shell/glyphs";
import { icons } from "../shell/icons";
import { esc, holdWhileTyping } from "../shell/ui";
import { clock, colourOf, joinOf, titleOf } from "./calendar-model";
import { register } from "./registry";
import "./day.css";

register({
  id: "day",
  mount(el, ctx, size) {
    el.classList.add("dy"); let alive = true, events: CalEvent[] = [], run = 0;
    el.innerHTML = `<div class="w-top"><span class="w-head">Your day</span><span class="dy-q" data-q></span></div><div class="w-body dy-l" data-l></div>`;
    const list = el.querySelector<HTMLElement>("[data-l]")!, q = el.querySelector<HTMLElement>("[data-q]")!;
    const draw = async () => {
      const mine = ++run, d = await dayNow(); if (!alive || mine !== run) return; events = d.events; const h12 = ctx.settings.hour12, calm = calmUntil(), left = d.events.length + d.reminders.length + d.tasks.length + d.late.length;
      q.innerHTML = calm ? `<button class="wlink" data-calm title="Let everything speak up again">Quiet until ${clock(calm, h12)}</button>` : esc(d.allDay[0] ? titleOf(d.allDay[0]) : left ? `${left} left` : "");
      const rows = [
        ...d.events.map((e) => ({ at: e.start, html: `<div class="dy-r"><time class="tnum">${e.start <= Date.now() ? "Now" : clock(e.start, h12)}</time><i style="--c:${colourOf(e)}"></i><span title="${esc(titleOf(e))}">${esc(titleOf(e))}</span>${joinOf(e) ? `<button class="chip sm pri" data-join="${esc(e.id)}">Join</button>` : ""}</div>` })),
        ...d.reminders.map((t) => ({ at: t.at!, html: `<div class="dy-r${t.at! < Date.now() ? " late" : ""}"><time class="tnum">${clock(t.at!, h12)}</time><button class="dy-c" role="checkbox" aria-checked="false" aria-label="Done: ${esc(t.text)}" data-done="${t.id}">${glyph("check")}</button><span title="${esc(t.text)}">${esc(t.text)}</span></div>` })),
      ].sort((a, b) => a.at - b.at);
      const any = [...d.tasks, ...d.late].map((t) => `<div class="dy-r"><time>${t.day && d.late.includes(t) ? "Late" : "Today"}</time><button class="dy-c" role="checkbox" aria-checked="false" aria-label="Done: ${esc(t.text)}" data-done="${t.id}">${glyph("check")}</button><span title="${esc(t.text)}">${esc(t.text)}</span></div>`);
      const all = [...rows.map((r) => r.html), ...any]; list.innerHTML = all.length ? all.slice(0, size === "l" ? 12 : 4).join("") : `<span class="w-empty">Nothing left today. Say “remind me to water the plants at 6”.</span>`;
    };
    el.addEventListener("click", (e) => {
      if (ctx.preview) return; const t = e.target as HTMLElement, id = t.closest<HTMLElement>("[data-done]")?.dataset.done, j = t.closest<HTMLElement>("[data-join]")?.dataset.join;
      if (id) { ctx.haptic("snap"); setTasks(tasks().map((x) => (x.id === Number(id) ? { ...x, done: true, doneAt: Date.now() } : x))); }
      if (j) { const ev = events.find((x) => x.id === j), url = ev && joinOf(ev); if (url) bridge.open(url); } if (t.closest("[data-calm]")) setCalm(0);
    });
    const again = () => void draw(); addEventListener("isle:tasks", again); addEventListener(DAY_EVENT, again); const id = setInterval(() => { if (ctx.isOpen()) again(); }, 30_000); again();
    return () => { alive = false; clearInterval(id); removeEventListener("isle:tasks", again); removeEventListener(DAY_EVENT, again); };
  },
});

register({
  id: "rules",
  mount(el, ctx) {
    el.classList.add("rl");
    el.innerHTML = `<div class="w-top"><span class="w-head">Rules</span></div><div class="w-body rl-l" data-l></div><label class="tadd">${icons.plus}<input placeholder="When my battery drops to 25%, say it is charger time" aria-label="Add a rule" maxlength="200"></label><p class="rl-e" role="status" hidden></p>`;
    const list = el.querySelector<HTMLElement>("[data-l]")!, input = el.querySelector("input")!, err = el.querySelector<HTMLElement>(".rl-e")!;
    const TRY = ["When my headphones connect, open Spotify", "Every weekday at 9, open Slack", "When I unplug, tell me to save my work"];
    const draw = () => { const l = rules(); list.innerHTML = l.length ? l.map((r) => `<div class="rl-r${r.off ? " off" : ""}" data-id="${r.id}"><span title="${esc(r.words)}">${esc(r.words)}</span><button class="tkx" data-x title="Remove" aria-label="Remove rule">${icons.x}</button><button class="sw" role="switch" aria-checked="${!r.off}" aria-label="${esc(r.words)}" data-sw></button></div>`).join("") : TRY.map((t) => `<button class="rl-t" data-try>${esc(t)}</button>`).join(""); };
    const add = (text: string) => { const r = ruleOf(text); err.hidden = typeof r !== "string"; if (typeof r === "string") { err.textContent = r; return false; } if (!addRule(r)) { err.hidden = false; err.textContent = "That is as many rules as fit. Remove one first."; return false; } ctx.haptic("tick"); return true; };
    el.addEventListener("click", (e) => {
      if (ctx.preview) return; const t = e.target as HTMLElement, tr = t.closest<HTMLElement>("[data-try]"); if (tr) { input.value = tr.textContent!; input.focus(); return; }
      const id = Number(t.closest<HTMLElement>(".rl-r")?.dataset.id); if (!id) return; if (t.closest("[data-x]")) setRules(rules().filter((r) => r.id !== id)); else if (t.closest("[data-sw]")) { ctx.haptic("tick"); setRules(rules().map((r) => (r.id === id ? { ...r, off: !r.off } : r))); }
    });
    const release = holdWhileTyping(input, ctx.hold); input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim() && add(input.value)) input.value = ""; }); input.addEventListener("input", () => { err.hidden = true; });
    void bridge.assist.apps().then(knowApps).catch(() => {}); addEventListener(DAY_EVENT, draw); draw(); return () => { release(); removeEventListener(DAY_EVENT, draw); };
  },
});
