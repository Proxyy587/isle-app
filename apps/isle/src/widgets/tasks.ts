import { load, save } from "../shell/store";
import { register } from "./registry";
import { esc, holdWhileTyping } from "../shell/ui";
import { icons } from "../shell/icons";
import { reminder, sayWhen } from "../day/when";
import { later } from "../day/waiting";
import { setTasks } from "../day/store";

export interface Task { id: number; text: string; done: boolean; /** The day it is for, "2026-12-28". */ day?: string; /** What it belongs to: "Physics exam". */ of?: string; /** When to say so, in ms: then it is a reminder. */ at?: number; /** It has been said. */ told?: boolean; /** And looked at, so the notch no longer shows it. */ seen?: boolean; doneAt?: number }

const DAY = /^\d{4}-\d{2}-\d{2}$/, WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Today", "Tomorrow", "Thu", "14 Jan", and whether it is over. */
export function dayWord(day: string, now = new Date()): { text: string; late: boolean } {
  const [y, m, d] = day.split("-").map(Number), at = new Date(y!, m! - 1, d!), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), n = Math.round((at.getTime() - today.getTime()) / 86_400_000);
  return { text: n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n > 1 && n < 7 ? WEEK[at.getDay()]! : `${at.getDate()} ${at.toLocaleDateString("en-GB", { month: "short" })}`, late: n < 0 };
}
/** Those with a day by day, in the order they were given within one; the others stay where they are, before them. */
export const byDay = (l: Task[]): Task[] => [...l.filter((t) => !t.day), ...l.filter((t) => t.day).map((t, i) => [t, i] as const).sort(([a, i], [b, j]) => a.day!.localeCompare(b.day!) || i - j).map(([t]) => t)];

/** Add a task from outside the widget (voice). The widget, if it is showing, reloads from storage. */
export function addTask(text: string) {
  const list = load<Task[]>("tasks", []);
  save("tasks", [{ id: Date.now(), text: text.slice(0, 200), done: false }, ...list]);
  window.dispatchEvent(new Event("isle:tasks"));
}
/** A whole plan at once. One of the same name that was made before goes, apart from what is done; how many were added. */
export function addPlan(of: string, plan: { text: string; day?: string }[]): number {
  const about = of.trim().slice(0, 40), had = load<Task[]>("tasks", []), id = Date.now();
  const fresh = plan.map((t) => ({ text: t.text.replace(/\s+/g, " ").trim().slice(0, 200), day: t.day && DAY.test(t.day) ? t.day : undefined })).filter((t) => t.text).slice(0, 60).map((t, i): Task => ({ id: id + i, text: t.text, done: false, ...(t.day ? { day: t.day } : {}), ...(about ? { of: about } : {}) }));
  save("tasks", [...fresh, ...had.filter((t) => !about || t.of !== about || t.done)]); window.dispatchEvent(new Event("isle:tasks")); return fresh.length;
}

const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 8.3l2.5 2.5 4.8-5.3"/></svg>';

// One list, no tabs: ticking a task fills its circle, strikes it through and dims it where it is, then it slides below the
// open ones. Ticking again brings it back.
register({
  id: "tasks",
  mount(el, ctx) {
    let tasks = load<Task[]>("tasks", []), timer = 0;
    el.classList.add("tasks");
    el.innerHTML = `<div class="w-top"><span class="w-head">Tasks</span><button class="wlink tnum" data-sum></button></div><div class="w-body tlist" data-list></div><label class="tadd">${icons.plus}<input placeholder="Add a task" aria-label="Add a task" maxlength="200"></label>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, input = el.querySelector("input")!, sum = el.querySelector<HTMLButtonElement>("[data-sum]")!;
    const sorted = () => [...byDay(tasks.filter((t) => !t.done)), ...tasks.filter((t) => t.done)];
    const count = () => {
      const done = tasks.filter((t) => t.done).length, left = tasks.length - done;
      sum.innerHTML = tasks.length ? `<span>${left ? `${left} left` : "All done"}</span>${done ? "<em>Clear done</em>" : ""}` : "";
      sum.disabled = !done; sum.setAttribute("aria-label", done ? "Clear done tasks" : `${left} left`);
    };
    const due = (at: number) => `<em class="tkd tnum${at < Date.now() ? " late" : ""}">${esc(sayWhen(at, Date.now(), ctx.settings.hour12).replace(" at ", " "))}</em>`;
    const when = (day: string) => { const w = dayWord(day); return `<em class="tkd${w.late ? " late" : ""}">${w.text}</em>`; };
    const edge = () => list.classList.toggle("more", list.scrollHeight - list.clientHeight - list.scrollTop > 4);
    const row = (t: Task) => `<div class="tk${t.done ? " done" : ""}" data-id="${t.id}"><button class="tkb" role="checkbox" aria-checked="${t.done}" title="${esc(t.of ? `${t.of}: ${t.text}` : t.text)}"><i>${CHECK}</i><span><s>${esc(t.text)}</s></span>${t.at ? due(t.at) : t.day ? when(t.day) : ""}</button>${t.told && !t.done ? `<button class="tkz" data-later title="Remind me again in 10 minutes">In 10 min</button>` : ""}<button class="tkx" data-x title="Remove" aria-label="Remove task">${icons.x}</button></div>`;
    // Rows that moved glide to their new place.
    const draw = (animate = false) => {
      const was = new Map([...list.querySelectorAll<HTMLElement>(".tk")].map((r) => [r.dataset.id, r.offsetTop]));
      list.innerHTML = tasks.length ? sorted().map(row).join("") : `<span class="tnone">Nothing to do. Add one below.</span>`;
      if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) for (const r of list.querySelectorAll<HTMLElement>(".tk")) {
        const y = was.get(r.dataset.id), dy = y === undefined ? 0 : y - r.offsetTop;
        if (y === undefined) r.animate([{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.3,.7,.3,1)" });
        else if (dy) r.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.3,.7,.3,1)" });
      }
      count(); edge();
    };
    const commit = () => save("tasks", tasks);
    list.addEventListener("click", (e) => {
      const r = (e.target as HTMLElement).closest<HTMLElement>(".tk"); if (!r) return;
      const t = tasks.find((x) => x.id === Number(r.dataset.id)); if (!t) return;
      if ((e.target as HTMLElement).closest("[data-x]")) { tasks = tasks.filter((x) => x !== t); commit(); draw(true); return; }
      if ((e.target as HTMLElement).closest("[data-later]")) { setTasks(later(tasks, t.id, Date.now())); ctx.haptic("tick"); return; }
      t.done = !t.done; t.doneAt = t.done ? Date.now() : undefined; commit(); ctx.haptic("snap"); count();
      r.classList.toggle("done", t.done); r.querySelector(".tkb")!.setAttribute("aria-checked", String(t.done));
      clearTimeout(timer); timer = setTimeout(() => draw(true), 700) as unknown as number; // let the strike finish before it moves
    });
    list.addEventListener("scroll", edge, { passive: true });
    sum.addEventListener("click", () => { tasks = tasks.filter((t) => !t.done); commit(); draw(true); });
    const release = holdWhileTyping(input, ctx.hold);
    input.addEventListener("keydown", (e) => {
      const text = input.value.trim(); if (e.key !== "Enter" || !text) return;
      const r = reminder(/remind me/i.test(text) ? text : `remind me to ${text}`, new Date()); // "call Sam at 5" is a reminder for five
      tasks = [{ id: Date.now(), text: r?.text ?? text, done: false, ...(r ? { at: r.at } : {}) }, ...tasks]; input.value = ""; commit(); if (r) window.dispatchEvent(new Event("isle:tasks")); ctx.haptic("tick"); draw(true); list.scrollTop = 0;
    });
    const reload = () => { tasks = load<Task[]>("tasks", []); draw(true); };
    window.addEventListener("isle:tasks", reload);
    draw(); const ro = new ResizeObserver(edge); ro.observe(list);
    return () => { clearTimeout(timer); ro.disconnect(); release(); window.removeEventListener("isle:tasks", reload); };
  },
});
