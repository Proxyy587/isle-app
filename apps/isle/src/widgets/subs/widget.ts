// Subscriptions: what renews next, what it costs, and the coming renewals as islands on the water (water.ts). Small and medium
// are for looking; adding and changing happens in the large one, and on the widget's own page, which + opens from the others.
import type { PageCtx } from "../../pages/types";
import { CODES } from "../../day/money";
import { glyph } from "../../shell/glyphs";
import { icons } from "../../shell/icons";
import { esc, holdWhileTyping, seg } from "../../shell/ui";
import { register } from "../registry";
import { MOST, UNITS, byNext, clampEvery, dayText, everyText, addDays, hueOf, initial, keepDay, mixed, money, month, nextOf, perMonth, perYear, readDay, readLine, readPrice, soonText, sumText, total, year, type Isle, type Sub, type Unit } from "./model";
import { SUBS_EVENT, freshRates, home, newId, ownCur, putSub, rates, setHome, setSubs, subs, today } from "./store";
import { tip, water, type Span } from "./water";
import "./subs.css";

/** What is being written, kept while the notch closes or another page opens. `id` 0 is a new one. */
interface Draft { id: number; name: string; price: string; cur: string; every: string; unit: Unit; day: string; shown: string }
let draft: Draft | null = null, gone: { s: Sub; at: number } | null = null, span: Span = "month";
const UNDO = 8000;
const fresh = (): Draft => ({ id: 0, name: "", price: "", cur: ownCur(), every: "1", unit: "month", day: "", shown: "" });
const editing = (s: Sub): Draft => { const d = nextOf(s, today()); return { id: s.id, name: s.name, price: String(s.price), cur: s.cur, every: String(s.every), unit: s.unit, day: dayText(d, today()), shown: d }; };
const still = (ctx: PageCtx) => !!ctx.preview || ctx.settings.reduceMotion === "on" || (ctx.settings.reduceMotion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
const tile = (s: Sub) => `<i class="sb-d" style="--hue:${hueOf(s.name)}" aria-hidden="true">${esc(initial(s.name))}</i>`;
const weekday = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long" });

register({
  id: "subs",
  mount(el, ctx, size) {
    el.classList.add("sb", `sbz-${size}`); const big = size === "l" || size === "f"; let isles: Isle[] = [], rise = true, drawn = "", undoT = 0, release: (() => void)[] = [];
    const own = () => ctx.goto("w:subs");
    const edit = (d: Draft) => { if (ctx.preview) return; draft = d; gone = null; if (big) form(); else own(); };
    const add = `<button class="ibtn sb-add" data-new title="Add a subscription" aria-label="Add a subscription">${icons.plus}</button>`;

    // ---- looking
    const sums = (l: Sub[]) => { const h = home(l), r = rates(); return { m: total(l.map((s) => ({ n: perMonth(s), cur: s.cur })), h, r), y: total(l.map((s) => ({ n: perYear(s), cur: s.cur })), h, r) }; };
    const why = (l: Sub[]) => { const r = rates(); return !mixed(l) ? "" : r ? `Converted with the rates of ${dayText(r.date, today())}` : "No exchange rates yet, so each currency stands on its own"; };
    const empty = () => `<div class="sb-e">${size === "s" ? "" : `<div class="sb-w none" aria-hidden="true"><div class="sb-sea"><i></i><i></i><i></i></div><span class="sb-i ghost" style="left:50%;--k:.62"><svg viewBox="0 0 48 24" preserveAspectRatio="none"><path d="M0 24C4 23.500 5 17 9 11C13 4.500 19 0 25 1C33 2.500 35 11 40 17C43 21.500 45 24 48 24Z"/></svg></span></div>`}<b>Calm water</b><span>${size === "s" ? "Add your subscriptions" : "Add what you pay for, and see it coming."}</span><button class="chip${size === "s" ? " sm" : ""} pri" data-new>Add one</button></div>`;
    const line = (s: Sub, day: string, t: string) => `<button class="sb-r" data-id="${s.id}" aria-label="${esc(`${s.name}, ${money(s.price, s.cur)}, ${everyText(s)}, ${soonText(day, t)}. Change it`)}">${tile(s)}<span class="sb-n"><b>${esc(s.name)}</b><small class="tnum">${dayText(day, t)}, ${everyText(s)}</small></span><span class="sb-p tnum"><b>${esc(money(s.price, s.cur))}</b><small>${soonText(day, t)}</small></span></button>`;

    const look = (): string => {
      const l = subs(), t = today(); if (!l.length && !(gone && big)) return `${size === "s" ? "" : `<div class="w-top"><span class="w-head">Subscriptions</span></div>`}${empty()}`;
      const next = byNext(l, t), a = next[0], { m, y } = sums(l), hint = why(l), h = home(l);
      if (size === "s") return `<button class="sb-open" data-sbpage aria-label="${esc(`${a!.s.name} renews ${soonText(a!.day, t)}, ${money(a!.s.price, a!.s.cur)}. All subscriptions`)}"><span class="sb-sr">${tile(a!.s)}<em class="tnum">${esc(money(a!.s.price, a!.s.cur))}</em></span><span class="sb-sn"><b>${esc(a!.s.name)}</b><small class="tnum">${soonText(a!.day, t)}, ${dayText(a!.day, t)}</small></span></button><div class="sb-f"><span class="tnum" title="${esc(hint)}">${esc(sumText(m, m.n >= 1000))} a month</span>${add}</div>`;
      isles = big && span === "year" ? year(l, t, h, rates()) : month(l, t, h, rates());
      const pic = water(isles, big ? span : "month", t, rise && !still(ctx));
      if (size === "m") return `<div class="w-top"><span class="w-head">Subscriptions</span><span class="sb-sum"><span class="tnum" title="${esc(hint)}">${esc(sumText(m))} a month</span>${add}</span></div>${pic}<button class="sb-one" data-sbpage data-tip><span class="sb-one-a">${tile(a!.s)}<b>${esc(a!.s.name)}</b><small class="tnum">${soonText(a!.day, t)}</small></span><em class="tnum">${esc(money(a!.s.price, a!.s.cur))}</em></button>`;
      const flat = (s: typeof m, whole = false) => sumText({ ...s, about: false }, whole), [one, two] = span === "month" ? [m, `${flat(y, true)} a year`] : [y, `${flat(m)} a month`], curs = [...new Set(l.map((s) => s.cur))];
      const undo = gone ? `<div class="sb-gone" role="status"><span>${esc(gone.s.name)} removed</span><button class="chip sm" data-undo>Undo</button></div>` : "";
      return `<div class="w-top"><span class="w-head">Subscriptions</span><span class="sb-sum"><span data-seg></span><button class="ibtn sb-bell" data-bell aria-pressed="${ctx.settings.subsGlance}" title="${ctx.settings.subsGlance ? "The notch says when one is about to renew. Press to turn it off" : "The notch stays quiet. Press to hear before one renews"}" aria-label="Say when one is about to renew">${glyph("bell")}</button>${add}</span></div>
<div class="sb-big" title="${esc(hint)}"><span><b class="tnum">${esc(flat(one, span === "year"))}</b><small>a ${span}${curs.length > 1 ? " in" : ""}</small>${curs.length > 1 ? `<select class="msel sb-cur" data-home aria-label="Currency of the sums">${curs.map((c) => `<option${c === h ? " selected" : ""}>${c}</option>`).join("")}</select>` : ""}</span><small class="sb-tip tnum" data-tip aria-live="polite">${esc(two)}</small></div>${pic}<div class="w-body sb-l">${undo}${next.map((x) => line(x.s, x.day, t)).join("")}</div>`;
    };
    const draw = () => {
      if (big && draft && !ctx.preview) { if (!el.querySelector(".sb-form")) form(); return; }
      const html = look(); if (html === drawn) return; drawn = html; const y = el.querySelector(".sb-l")?.scrollTop ?? 0, had = document.activeElement instanceof HTMLElement && el.contains(document.activeElement) ? document.activeElement : null, back = had?.dataset.id ? `[data-id="${had.dataset.id}"]` : had?.matches("[data-bell]") ? "[data-bell]" : had?.matches("[role=tab]") ? "[role=tab][aria-selected=true]" : "";
      clear(); el.querySelector(".sb-in")?.remove(); const box = document.createElement("div"); box.className = "sb-in"; box.innerHTML = html; el.prepend(box); rise = false;
      const at = box.querySelector("[data-seg]"); if (at) { const s = seg([{ id: "month", label: "Month" }, { id: "year", label: "Year" }], span, (id) => { if (ctx.preview || id === span) return; span = id as Span; rise = true; ctx.haptic("tick"); draw(); }, "sb-seg"); at.replaceWith(s.el); s.place(); }
      const list = box.querySelector(".sb-l"); if (list) { list.scrollTop = y; list.addEventListener("scroll", edge, { passive: true }); edge(); } if (back) box.querySelector<HTMLElement>(back)?.focus();
      const c = box.querySelector<HTMLSelectElement>("[data-home]"); if (c) { release.push(holdWhileTyping(c, ctx.hold, 15_000)); c.addEventListener("change", () => setHome(c.value)); }
    };
    /** A soft fade at the foot while there is more below. */
    const edge = () => { const l = el.querySelector(".sb-l"); l?.classList.toggle("more", l.scrollHeight - l.clientHeight - l.scrollTop > 4); };
    const clear = () => { release.forEach((f) => f()); release = []; };

    // ---- writing
    function form(focus = true) {
      const d = draft!, was = d.id ? subs().find((s) => s.id === d.id) ?? null : null; if (d.id && !was) { draft = null; drawn = ""; draw(); return; }
      clear(); drawn = ""; el.querySelector(".sb-in")?.remove(); const box = document.createElement("form"); box.className = "sb-in sb-form"; box.noValidate = true; box.autocomplete = "off"; el.prepend(box);
      const opt = (v: string, t: string, on: boolean) => `<option value="${v}"${on ? " selected" : ""}>${t}</option>`;
      box.innerHTML = `<div class="w-top"><span class="w-head">${was ? "Change subscription" : "New subscription"}</span>${was ? `<button type="button" class="wlink sb-del" data-del>Remove</button>` : ""}</div>
<label class="sb-field"><span>Name</span><input class="w-input" name="name" maxlength="80" placeholder="Netflix, or Netflix 15 a month"></label>
<div class="sb-field"><span>Price</span><div><input class="w-input" name="price" inputmode="decimal" maxlength="16" placeholder="0.00" aria-label="Price"><select class="msel" name="cur" aria-label="Currency">${CODES.map((c) => opt(c, c, c === d.cur)).join("")}</select></div></div>
<div class="sb-field"><span>Every</span><div><input class="w-input sb-num" name="every" inputmode="numeric" maxlength="4" aria-label="How many"><select class="msel" name="unit" aria-label="Of what">${UNITS.map((u) => opt(u, u, u === d.unit)).join("")}</select></div></div>
<label class="sb-field"><span>Next on</span><div><input class="w-input" name="day" maxlength="24" placeholder="${dayText(addDays(today(), 10), today())}"><small data-when></small></div></label>
<div class="sb-foot"><small role="alert" data-bad></small><button type="button" class="chip" data-cancel>Cancel</button><button class="chip pri">${was ? "Save" : "Add"}</button></div>`;
      const f = <T extends HTMLElement = HTMLInputElement>(n: string) => box.querySelector<T>(`[name=${n}]`)!, bad = box.querySelector<HTMLElement>("[data-bad]")!, when = box.querySelector<HTMLElement>("[data-when]")!;
      const name = f("name"), price = f("price"), cur = f<HTMLSelectElement>("cur"), every = f("every"), unit = f<HTMLSelectElement>("unit"), day = f("day");
      name.value = d.name; price.value = d.price; every.value = d.every; day.value = d.day;
      const read = () => readDay(day.value, d.shown && d.shown < today() ? d.shown : today());
      const keep = () => { Object.assign(d, { name: name.value, price: price.value, cur: cur.value, every: every.value, unit: unit.value, day: day.value }); const v = read(); for (const o of unit.options) o.textContent = every.value.trim() === "1" ? o.value : `${o.value}s`; when.textContent = v ? `${weekday(v)}, ${v < today() ? dayText(v, today()) : soonText(v, today())}` : ""; };
      const wrong = (i: HTMLInputElement, t: string) => { bad.textContent = t; i.setAttribute("aria-invalid", "true"); i.focus(); i.select(); };
      const whole = () => { const r = readLine(name.value, today(), true); if (!r) return false; name.value = r.name; price.value = String(r.price); if (r.cur) cur.value = r.cur; every.value = String(r.every); unit.value = r.unit; if (r.day) day.value = dayText(r.day, today()); keep(); return true; };
      const done = () => { draft = null; rise = true; draw(); (el.querySelector<HTMLElement>(d.id ? `[data-id="${d.id}"]` : "[data-new]"))?.focus(); };
      box.addEventListener("input", (e) => { (e.target as HTMLElement).removeAttribute("aria-invalid"); bad.textContent = ""; keep(); });
      price.addEventListener("change", () => { const p = readPrice(price.value); if (p?.cur) { cur.value = p.cur; price.value = String(p.n); keep(); } });
      name.addEventListener("change", () => void whole());
      box.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(); return; }
        const by = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0; if (!by || (e.target !== day && e.target !== every)) return; e.preventDefault(); e.stopPropagation();
        if (e.target === every) every.value = String(clampEvery((Number(every.value) || 0) + by, unit.value as Unit)); else { const v = addDays(read() ?? today(), by); if (v >= today()) day.value = dayText(v, today()); } bad.textContent = ""; keep();
      });
      box.addEventListener("submit", (e) => {
        e.preventDefault(); if (whole() && !day.value.trim()) { day.focus(); when.textContent = "Which day does it renew?"; return; }
        const p = readPrice(price.value), n = Number(every.value), v = read(), u = unit.value as Unit;
        if (!name.value.trim()) return wrong(name, "What is it called?"); if (!p) return wrong(price, "What does it cost?"); if (!Number.isInteger(n) || n < 1 || clampEvery(n, u) !== n) return wrong(every, "How often does it renew?"); if (!v) return wrong(day, `A day, such as ${dayText(addDays(today(), 10), today())}`);
        if (!putSub({ id: was?.id ?? (d.id = newId()), name: name.value.replace(/\s+/g, " ").trim().slice(0, 60), price: p.n, cur: p.cur ?? cur.value, every: n, unit: u, ...keepDay(was, d.shown, v) })) { bad.textContent = `${MOST} is the most there is room for`; d.id = 0; return; }
        ctx.haptic("success"); void freshRates(); done();
      });
      box.addEventListener("click", (e) => {
        const t = e.target as HTMLElement; if (t.closest("[data-cancel]")) done();
        else if (t.closest("[data-del]") && was) { gone = { s: was, at: Date.now() }; draft = null; setSubs(subs().filter((s) => s.id !== was.id)); ctx.haptic("snap"); draw(); clearTimeout(undoT); undoT = setTimeout(() => { gone = null; draw(); }, UNDO) as unknown as number; el.querySelector<HTMLElement>("[data-undo]")?.focus(); }
      });
      box.querySelectorAll<HTMLElement>("input, select").forEach((i) => release.push(holdWhileTyping(i, ctx.hold, 15_000)));
      keep(); if (focus) (name.value ? price.value ? day.value ? name : day : price : name).focus({ preventScroll: true });
    }

    // ---- pressing and pointing
    const rest = new Map<Element, string>();
    const point = (i: Isle | null) => {
      const t = el.querySelector<HTMLElement>("[data-tip]"); if (!t) return; if (!rest.has(t)) { rest.clear(); rest.set(t, t.innerHTML); } const s = i?.subs[0];
      if (!i || !s) t.innerHTML = rest.get(t)!; else if (size === "m") t.innerHTML = `<span class="sb-one-a">${tile(s)}<b>${esc(i.subs.length > 1 ? `${s.name} +${i.subs.length - 1}` : s.name)}</b><small class="tnum">${soonText(i.day, today())}</small></span><em class="tnum">${esc(sumText(i.sum))}</em>`; else t.textContent = tip(i, span, today());
      el.querySelectorAll<HTMLElement>(".sb-r").forEach((r) => r.classList.toggle("lit", !!i && span === "month" && i.subs.some((x) => x.id === Number(r.dataset.id))));
    };
    const isle = (e: Event) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>(".sb-i[data-i]"); return b ? isles[Number(b.dataset.i)] ?? null : null; };
    const over = (e: Event) => { const i = isle(e); if (i) point(i); }, out = (e: Event) => { if (isle(e)) point(null); };
    el.addEventListener("pointerover", over); el.addEventListener("pointerout", out); el.addEventListener("focusin", over); el.addEventListener("focusout", out);
    el.addEventListener("click", (e) => {
      if (ctx.preview) return; const t = e.target as HTMLElement, l = subs(), id = Number(t.closest<HTMLElement>(".sb-r")?.dataset.id), i = isle(e);
      if (t.closest("[data-new]")) edit(draft && !draft.id ? draft : fresh());
      else if (id) { const s = l.find((x) => x.id === id); if (s) edit(editing(s)); }
      else if (i && span === "month" && big) { if (i.subs.length === 1) edit(editing(i.subs[0]!)); else el.querySelector(`.sb-r[data-id="${i.subs[0]!.id}"]`)?.scrollIntoView({ block: "nearest" }); }
      else if (i && !big) own();
      else if (t.closest("[data-bell]")) { const on = !ctx.settings.subsGlance; ctx.update({ subsGlance: on }); ctx.haptic("tick"); ctx.toast(on ? "Isle says so before one renews" : "No notices before renewals"); draw(); }
      else if (t.closest("[data-undo]") && gone) { const s = gone.s; gone = null; clearTimeout(undoT); putSub(s); el.querySelector<HTMLElement>(`[data-id="${s.id}"]`)?.focus(); }
      else if (t.closest("[data-sbpage]")) own();
    });
    el.addEventListener("keydown", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>(".sb-i[data-i]"), by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!b || !by) return;
      const all = [...el.querySelectorAll<HTMLElement>(".sb-i[data-i]")], n = all[all.indexOf(b) + by]; e.preventDefault(); e.stopPropagation(); if (n) { b.tabIndex = -1; n.tabIndex = 0; n.focus(); }
    });
    const again = () => { rest.clear(); draw(); }; window.addEventListener(SUBS_EVENT, again);
    const beat = setInterval(() => { if (gone && Date.now() - gone.at > UNDO) gone = null; if (ctx.isOpen()) again(); }, 60_000); // midnight, and the bell in Settings
    draw(); if (!ctx.preview) void freshRates(); const ro = new ResizeObserver(edge); ro.observe(el);
    return () => { if (big && draft && !draft.id && !draft.name.trim() && !draft.price.trim()) draft = null; clear(); ro.disconnect(); clearInterval(beat); clearTimeout(undoT); window.removeEventListener(SUBS_EVENT, again); };
  },
});
