import { load, save } from "../shell/store";
import { esc } from "../shell/ui";
import { defineTool, svg } from "./kit";
import { SAMPLE_SCRIPT, SIZE_MAX, SIZE_MIN, SPEED_MAX, SPEED_MIN, addScript, pxPerSecond, removeScript, scriptSummary, updateScript, type Script } from "./prompter-model";

interface Prefs { speed: number; size: number; mirror: boolean; current: string }
const newId = () => Math.random().toString(36).slice(2, 9);

defineTool({
  id: "prompter", name: "Prompter", tint: "#2a5a8a", sub: "Scrolling script under the camera",
  icon: svg('<rect x="4.5" y="4.5" width="15" height="15" rx="3"/><path d="M8.5 9h7M8.5 12h7M8.5 15h4"/>'),
  open({ body }) {
    let scripts = load<Script[]>("prompter.scripts", []);
    if (!scripts.length) scripts = addScript([], newId(), SAMPLE_SCRIPT);
    const prefs: Prefs = { speed: 4, size: 28, mirror: false, current: scripts[0]!.id, ...load<Partial<Prefs>>("prompter.prefs", {}) };
    if (!scripts.some((s) => s.id === prefs.current)) prefs.current = scripts[0]!.id;
    let y = 0, playing = false, raf = 0, last = 0, editing = false;
    body.innerHTML = `
      <div class="pr-win" data-win><div class="pr-text" data-text></div><div class="pr-mark"></div></div>
      <div class="tp-row"><button class="chip sm pri" data-play>Start</button><button class="chip sm" data-restart>Restart</button><button class="chip sm" data-mirror aria-pressed="false">Mirror</button><span data-sum class="tnum"></span></div>
      <div class="tp-row"><label>Speed <input type="range" min="${SPEED_MIN}" max="${SPEED_MAX}" data-speed aria-label="Scroll speed"></label><label>Size <input type="range" min="${SIZE_MIN}" max="${SIZE_MAX}" data-size aria-label="Text size"></label></div>
      <div class="tp-row"><select class="tp-sel" data-sel aria-label="Script"></select><button class="chip sm" data-edit>Edit</button><button class="chip sm" data-new>New</button><button class="chip sm warn" data-del>Delete</button></div>
      <textarea class="tp-ta" data-ta placeholder="Write or paste your script" hidden spellcheck="false"></textarea>`;
    const q = <T extends HTMLElement>(s: string) => body.querySelector<T>(s)!;
    const win = q("[data-win]"), text = q("[data-text]"), sel = q<HTMLSelectElement>("[data-sel]"), ta = q<HTMLTextAreaElement>("[data-ta]");
    const cur = () => scripts.find((s) => s.id === prefs.current)!;
    const persist = () => { save("prompter.scripts", scripts); save("prompter.prefs", prefs); };
    const place = () => { text.style.transform = `translateY(${-y}px)${prefs.mirror ? " scaleX(-1)" : ""}`; };
    const maxY = () => Math.max(0, text.offsetHeight - win.clientHeight);
    const paintText = () => { text.textContent = cur().text || "Nothing here yet. Press Edit to write your script."; text.style.fontSize = `${prefs.size}px`; place(); q("[data-sum]").textContent = scriptSummary(cur().text); };
    const paintSel = () => { sel.innerHTML = scripts.map((s) => `<option value="${s.id}"${s.id === prefs.current ? " selected" : ""}>${esc(s.title)}</option>`).join(""); };
    const paint = () => {
      q<HTMLInputElement>("[data-speed]").value = String(prefs.speed); q<HTMLInputElement>("[data-size]").value = String(prefs.size);
      q("[data-mirror]").setAttribute("aria-pressed", String(prefs.mirror)); q("[data-play]").textContent = playing ? "Pause" : "Start"; paintSel(); paintText();
    };
    const frame = (t: number) => {
      if (!playing) return;
      y = Math.min(maxY(), y + ((t - last) / 1000) * pxPerSecond(prefs.speed)); last = t; place();
      if (y >= maxY()) { playing = false; q("[data-play]").textContent = "Start"; return; }
      raf = requestAnimationFrame(frame);
    };
    const setPlaying = (on: boolean) => { playing = on; q("[data-play]").textContent = on ? "Pause" : "Start"; cancelAnimationFrame(raf); if (on) { if (y >= maxY()) y = 0; last = performance.now(); raf = requestAnimationFrame(frame); } };
    q("[data-play]").addEventListener("click", () => setPlaying(!playing));
    q("[data-restart]").addEventListener("click", () => { y = 0; place(); });
    q("[data-mirror]").addEventListener("click", () => { prefs.mirror = !prefs.mirror; persist(); paint(); });
    q("[data-speed]").addEventListener("input", (e) => { prefs.speed = Number((e.target as HTMLInputElement).value); persist(); });
    q("[data-size]").addEventListener("input", (e) => { prefs.size = Number((e.target as HTMLInputElement).value); persist(); paintText(); });
    sel.addEventListener("change", () => { prefs.current = sel.value; y = 0; persist(); paint(); if (editing) ta.value = cur().text; });
    q("[data-edit]").addEventListener("click", () => { editing = !editing; ta.hidden = !editing; q("[data-edit]").textContent = editing ? "Done" : "Edit"; if (editing) { setPlaying(false); ta.value = cur().text; ta.focus(); } else { paint(); } });
    ta.addEventListener("input", () => { scripts = updateScript(scripts, prefs.current, ta.value); persist(); paintText(); paintSel(); });
    q("[data-new]").addEventListener("click", () => { const id = newId(); scripts = addScript(scripts, id, ""); prefs.current = id; y = 0; editing = true; ta.hidden = false; ta.value = ""; q("[data-edit]").textContent = "Done"; persist(); paint(); ta.focus(); });
    q("[data-del]").addEventListener("click", () => { scripts = removeScript(scripts, prefs.current); if (!scripts.length) scripts = addScript([], newId(), ""); prefs.current = scripts[0]!.id; y = 0; ta.value = cur().text; persist(); paint(); });
    paint();
    return () => { cancelAnimationFrame(raf); persist(); };
  },
});
