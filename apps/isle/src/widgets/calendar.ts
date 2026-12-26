import { bridge, type CalEvent } from "../platform/bridge";
import { esc } from "../shell/ui";
import { agenda, clock, colourOf, joinOf, span, titleOf, when } from "./calendar-model";
import { register } from "./registry";
import "./calendar.css";

// Calendar: what is next today, from the calendars this computer already has. Small: the next event. Medium: the ones after
// it too. Large: the rest of today and tomorrow. It never asks for permission by itself, only from the Allow button.
const subs = new Set<() => void>(); let hooked = false;
const onChange = (f: () => void) => { if (!hooked) { hooked = true; bridge.onCalendarChange(() => subs.forEach((s) => s())); } subs.add(f); return () => { subs.delete(f); }; };
const line = (e: CalEvent) => `<i class="cal-l" style="--c:${colourOf(e)}"></i>`;
const join = (e: CalEvent) => (joinOf(e) ? `<button class="chip sm pri cal-j" data-join="${esc(e.id)}" aria-label="Join ${esc(titleOf(e))}">Join</button>` : "");

register({
  id: "calendar",
  mount(el, ctx, size) {
    el.classList.add("cal");
    el.innerHTML = `<div class="w-top"><span class="w-head">Calendar</span><span class="cal-q" data-q></span></div><div class="cal-b${size === "l" ? " w-body" : ""}" data-b></div>`;
    const b = el.querySelector<HTMLElement>("[data-b]")!, q = el.querySelector<HTMLElement>("[data-q]")!;
    /** undefined: not read yet. null: not allowed. */
    let list: CalEvent[] | null | undefined, can = true, asking = false, refused = false, alive = true, html = "", read = 0, run = 0;

    const next = (e: CalEvent, now: number, h12: boolean) => {
      const tm = when(e, now), sub = tm === "tomorrow" ? `Tomorrow, ${clock(e.start, h12)}` : span(e, h12);
      return `<div class="cal-n">${line(e)}<div class="cal-t"><b title="${esc(titleOf(e))}">${esc(titleOf(e))}</b><span class="tnum">${sub}</span>${e.place && size !== "s" ? `<span title="${esc(e.place)}">${esc(e.place)}</span>` : ""}</div></div><div class="cal-f">${tm === "tomorrow" ? "" : `<em class="tnum">${tm}</em>`}${join(e)}</div>`;
    };
    const row = (e: CalEvent, h12: boolean, more = "") => `<div class="cal-r">${line(e)}<span class="cal-w tnum">${clock(e.start, h12)}</span><div class="cal-t"><b title="${esc(titleOf(e))}">${esc(titleOf(e))}</b>${more}</div>${size === "l" ? join(e) : ""}</div>`;
    const hush = (l: CalEvent[]) => l.map((e) => `<div class="cal-a">${line(e)}<span title="${esc(titleOf(e))}">${esc(titleOf(e))}</span><em>all day</em></div>`).join("");
    const none = (t: string) => `<span class="w-empty">${t}</span>`;

    const body = (): [string, string] => {
      if (list === undefined) return ["", ""];
      if (!list) {
        if (!can) return [none(bridge.native ? "Only on a Mac for now" : "Not available here"), ""];
        if (refused) return [`<p class="cal-p">Not allowed. Turn Isle on in System Settings, Privacy, Calendars.</p>`, ""];
        return [`<p class="cal-p">See your next events here. They stay on this Mac.</p><button class="chip sm" data-allow${asking ? " disabled" : ""}>Allow</button>`, ""];
      }
      const now = Date.now(), h12 = ctx.settings.hour12, a = agenda(list, now);
      if (size === "l") {
        const day = (name: string, quiet: CalEvent[], timed: CalEvent[], empty: string) => (quiet.length || timed.length || empty ? `<h5>${name}</h5>${hush(quiet)}${timed.map((e) => row(e, h12, `<span class="tnum">${esc([e === a.main && name === "Today" ? when(e, now) : span(e, h12), e.place].filter(Boolean).join(" · "))}</span>`)).join("")}${timed.length ? "" : `<span class="cal-e">${empty}</span>`}` : "");
        return [day("Today", a.quietToday, a.today, "Nothing more today") + day("Tomorrow", a.quietTomorrow, a.tomorrow, "Nothing planned"), ""];
      }
      const quiet = a.quietToday.length ? `${titleOf(a.quietToday[0]!)}${a.quietToday.length > 1 ? ` +${a.quietToday.length - 1}` : ""}` : "";
      if (!a.main) return [none(size === "s" ? "Nothing coming up" : "Nothing more today or tomorrow"), quiet];
      const main = `<div class="cal-m">${next(a.main, now, h12)}</div>`, rest = size === "m" ? a.rest.filter((e) => e.start >= now || e.start >= a.main!.start).slice(0, 3) : [];
      return [main + (rest.length ? `<div class="cal-x">${rest.map((e) => row(e, h12)).join("")}</div>` : ""), quiet];
    };
    const draw = () => {
      const [h, s] = body(); b.classList.toggle("two", h.includes("cal-x"));
      if (h !== html) { html = h; const y = b.scrollTop; b.innerHTML = h; b.scrollTop = y; } // only when it changed, so nothing moves under the pointer
      if (q.textContent !== s) { q.textContent = s; q.title = s; }
    };
    const pull = async (ask = false) => {
      const mine = ++run; read = Date.now(); if (ask) { asking = true; draw(); }
      const l = await bridge.calendar(ask).catch(() => null); if (!alive || mine !== run) return;
      if (ask) { asking = false; refused = !l; }
      list = l; draw();
    };
    b.addEventListener("click", (e) => {
      if (ctx.preview) return;
      const t = e.target as HTMLElement, id = t.closest<HTMLElement>("[data-join]")?.dataset.join;
      if (id !== undefined) { const ev = list?.find((x) => x.id === id), url = ev && joinOf(ev); if (url) { ctx.haptic("tick"); bridge.open(url); } return; }
      if (t.closest("[data-allow]") && !asking) void pull(true);
    });
    bridge.capabilities().then((c) => { can = !bridge.native ? false : c.glyphs === "symbols"; if (alive) draw(); }).catch(() => {}); // macOS is the one with the system's symbols
    // While it waits for the answer nothing else reads. Not allowed: look again now and then, it may be switched on in System Settings.
    const again = () => { if (!asking) void pull(); };
    void pull(); const off = onChange(again);
    const id = setInterval(() => { if (!ctx.isOpen()) return; if (Date.now() - read > (list ? 3e5 : 5000)) again(); draw(); }, 1000);
    return () => { alive = false; clearInterval(id); off(); };
  },
});
