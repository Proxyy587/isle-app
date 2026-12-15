import { load, save } from "../shell/store";
import { register } from "./registry";
import { esc, seg } from "../shell/ui";

interface Task { id: number; text: string; done: boolean }

register({
  id: "tasks", name: "Tasks", tint: "#27479f", size: "small",
  mount(el, ctx) {
    let tasks = load<Task[]>("tasks", []), tab: "todo" | "done" = "todo", release: (() => void) | null = null;
    el.innerHTML = `<div class="w-head">Today's tasks</div><div data-seg></div><div class="w-body" data-list></div><input class="w-input" placeholder="Add a task" aria-label="Add a task">`;
    const sg = seg([{ id: "todo", label: "To do" }, { id: "done", label: "Done" }], tab, (id) => { tab = id as "todo" | "done"; sg.set(id); draw(); });
    el.querySelector("[data-seg]")!.replaceWith(sg.el);
    const list = el.querySelector<HTMLElement>("[data-list]")!, input = el.querySelector<HTMLInputElement>(".w-input")!;
    const draw = () => {
      const rows = tasks.filter((t) => t.done === (tab === "done"));
      list.innerHTML = rows.length ? rows.map((t) => `<label class="trow"><input type="checkbox" data-id="${t.id}" ${t.done ? "checked" : ""}><span>${esc(t.text)}</span></label>`).join("") : `<div class="w-empty">${tab === "todo" ? "All caught up." : "Nothing done yet."}</div>`;
    };
    list.addEventListener("change", (e) => { const c = e.target as HTMLInputElement; const t = tasks.find((x) => x.id === Number(c.dataset.id)); if (t) { t.done = c.checked; save("tasks", tasks); ctx.haptic("snap"); draw(); } });
    input.addEventListener("focus", () => { release = ctx.hold(); }); input.addEventListener("blur", () => { release?.(); release = null; });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) { tasks = [{ id: Date.now(), text: input.value.trim().slice(0, 200), done: false }, ...tasks]; input.value = ""; save("tasks", tasks); tab = "todo"; sg.set("todo"); ctx.haptic("tick"); draw(); } });
    draw();
    return () => release?.();
  },
});
