import { bridge, type AwakeState } from "../platform/bridge";
import { AWAKE_CHOICES, activeChoice, awakeLine, type AwakeChoice } from "./awake-model";
import { register } from "./registry";
import "./tools-extra.css";

// Keep awake: 15 min, 1 hour, or until switched off. The hold itself is owned by the native app and released on quit.

register({
  id: "awake",
  mount(el, ctx) {
    el.innerHTML = `<div class="w-top"><span class="w-head">Keep awake</span><i class="live-dot" data-dot hidden title="Keeping your computer awake"></i></div><div class="w-sub" data-s>…</div><div class="awk" data-c></div>`;
    const s = el.querySelector<HTMLElement>("[data-s]")!, dot = el.querySelector<HTMLElement>("[data-dot]")!, c = el.querySelector<HTMLElement>("[data-c]")!;
    let st: AwakeState = { on: false, untilMs: null, supported: true }, started: AwakeChoice["id"] | null = null, alive = true;
    const draw = () => {
      const cur = activeChoice(st, started);
      s.textContent = awakeLine(st, Date.now());
      dot.hidden = !st.on;
      c.innerHTML = st.supported ? AWAKE_CHOICES.map((o) => `<button class="chip sm" data-id="${o.id}" aria-pressed="${cur === o.id}">${o.label}</button>`).join("") + (st.on ? `<button class="chip sm warn" data-stop>Stop</button>` : "") : "";
    };
    const sync = async () => { const n = await bridge.awake(); if (!alive) return; if (st.on && !n.on) started = null; st = n; draw(); };
    c.addEventListener("click", async (e) => {
      const t = (e.target as HTMLElement).closest("button"); if (!t) return;
      if (t.hasAttribute("data-stop")) { started = null; st = await bridge.setAwake(false); }
      else { const o = AWAKE_CHOICES.find((x) => x.id === t.dataset.id)!; started = o.id; st = await bridge.setAwake(true, o.secs); }
      if (alive) draw();
    });
    void sync(); const id = setInterval(() => { if (ctx.isOpen()) { if (st.on && st.untilMs) draw(); void sync(); } }, 1000);
    return () => { alive = false; clearInterval(id); };
  },
});
