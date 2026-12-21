import { load, save } from "../shell/store";
import { register } from "./registry";
import { esc, holdWhileTyping } from "../shell/ui";
import { icons } from "../shell/icons";

interface Task { id: number; text: string; done: boolean }

/** Add a task from outside the widget (voice). The widget, if it is showing, reloads from storage. */
export function addTask(text: string) {
  const list = load<Task[]>("tasks", []);
  save("tasks", [{ id: Date.now(), text: text.slice(0, 200), done: false }, ...list]);
  window.dispatchEvent(new Event("isle:tasks"));
}

const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 8.3l2.5 2.5 4.8-5.3"/></svg>';

// One list, no tabs: ticking a task fills its circle, strikes it through and dims it where it is, then it slides below the
// open ones. Ticking again brings it back.
register({
  id: "tasks", name: "Tasks", tint: "#27479f", size: "small",
  mount(el, ctx) {
    let tasks = load<Task[]>("tasks", []), timer = 0;
    el.classList.add("tasks");
    el.innerHTML = `<div class="w-top"><span class="w-head">Tasks</span><button class="wlink tnum" data-sum></button></div><div class="w-body tlist" data-list></div><label class="tadd">${icons.plus}<input placeholder="Add a task" aria-label="Add a task" maxlength="200"></label>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, input = el.querySelector("input")!, sum = el.querySelector<HTMLButtonElement>("[data-sum]")!;
    const sorted = () => [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)];
    const count = () => {
      const done = tasks.filter((t) => t.done).length, left = tasks.length - done;
      sum.innerHTML = tasks.length ? `<span>${left ? `${left} left` : "All done"}</span>${done ? "<em>Clear done</em>" : ""}` : "";
      sum.disabled = !done; sum.setAttribute("aria-label", done ? "Clear done tasks" : `${left} left`);
    };
    const edge = () => list.classList.toggle("more", list.scrollHeight - list.clientHeight - list.scrollTop > 4);
    const row = (t: Task) => `<div class="tk${t.done ? " done" : ""}" data-id="${t.id}"><button class="tkb" role="checkbox" aria-checked="${t.done}" title="${esc(t.text)}"><i>${CHECK}</i><span><s>${esc(t.text)}</s></span></button><button class="tkx" data-x title="Remove" aria-label="Remove task">${icons.x}</button></div>`;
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
      t.done = !t.done; commit(); ctx.haptic("snap"); count();
      r.classList.toggle("done", t.done); r.querySelector(".tkb")!.setAttribute("aria-checked", String(t.done));
      clearTimeout(timer); timer = setTimeout(() => draw(true), 700) as unknown as number; // let the strike finish before it moves
    });
    list.addEventListener("scroll", edge, { passive: true });
    sum.addEventListener("click", () => { tasks = tasks.filter((t) => !t.done); commit(); draw(true); });
    const release = holdWhileTyping(input, ctx.hold);
    input.addEventListener("keydown", (e) => {
      const text = input.value.trim(); if (e.key !== "Enter" || !text) return;
      tasks = [{ id: Date.now(), text, done: false }, ...tasks]; input.value = ""; commit(); ctx.haptic("tick"); draw(true); list.scrollTop = 0;
    });
    const reload = () => { tasks = load<Task[]>("tasks", []); draw(true); };
    window.addEventListener("isle:tasks", reload);
    draw(); const ro = new ResizeObserver(edge); ro.observe(list);
    return () => { clearTimeout(timer); ro.disconnect(); release(); window.removeEventListener("isle:tasks", reload); };
  },
});
