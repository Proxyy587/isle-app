import { load, save } from "../shell/store";
import { copyText, defineTool, svg } from "./kit";
import { DEFAULT_PASSWORD, entropyBits, filler, password, strengthLabel, unixNow, uuid4, type PasswordOpts } from "./generate-model";

// Generate: a UUID, a password, the current Unix time or some filler text. Everything is made here from the system's
// random source and nothing is stored or sent (only the password options are remembered).
defineTool({
  id: "generate", name: "Generate", tint: "#9a6a12", sub: "UUID, password, time, filler",
  icon: svg('<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6zM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>'),
  open({ body, ctx }) {
    const o: PasswordOpts = { ...DEFAULT_PASSWORD, ...load<Partial<PasswordOpts>>("generate.pw", {}) };
    let paras = 2;
    const opt = (k: keyof PasswordOpts, label: string) => `<label><input type="checkbox" data-o="${k}"${o[k] ? " checked" : ""}> ${label}</label>`;
    body.innerHTML = `
      <div class="tp-card"><div class="tp-row"><b style="color:var(--ink)">UUID</b><button class="chip sm" data-new="uuid">New</button><button class="chip sm pri" data-copy="uuid">Copy</button></div><div class="tp-out" data-v="uuid"></div></div>
      <div class="tp-card"><div class="tp-row"><b style="color:var(--ink)">Password</b><button class="chip sm" data-new="pw">New</button><button class="chip sm pri" data-copy="pw">Copy</button><span data-str></span></div><div class="tp-out" data-v="pw"></div>
        <div class="tp-row"><label>Length <input type="range" min="8" max="64" data-len value="${o.length}"><span class="tnum" data-lenv>${o.length}</span></label></div>
        <div class="tp-row">${opt("lower", "a-z")}${opt("upper", "A-Z")}${opt("digits", "0-9")}${opt("symbols", "!@#")}${opt("noLookalikes", "No look-alikes")}</div></div>
      <div class="tp-card"><div class="tp-row"><b style="color:var(--ink)">Unix time</b><button class="chip sm" data-new="unix">Now</button><button class="chip sm pri" data-copy="unix">Copy</button><button class="chip sm" data-copy="ms">Copy ms</button></div><div class="tp-out tnum" data-v="unix"></div></div>
      <div class="tp-card"><div class="tp-row"><b style="color:var(--ink)">Filler text</b><button class="chip sm" data-new="text">New</button><button class="chip sm pri" data-copy="text">Copy</button><label>Paragraphs <select class="tp-sel" data-paras>${[1, 2, 3, 5].map((n) => `<option${n === paras ? " selected" : ""}>${n}</option>`).join("")}</select></label></div><div class="tp-out" data-v="text"></div></div>`;
    const q = <T extends HTMLElement>(s: string) => body.querySelector<T>(s)!;
    const val = { uuid: "", pw: "", unix: "", ms: "", text: "" };
    const set = (k: "uuid" | "pw" | "unix" | "text", v: string) => { val[k] = v; q(`[data-v="${k}"]`).textContent = v || "Choose at least one kind of character"; };
    const make = (k: string) => {
      if (k === "uuid") set("uuid", uuid4());
      else if (k === "pw") { set("pw", password(o) ?? ""); const b = entropyBits(o); q("[data-str]").textContent = b ? `${strengthLabel(b)} · ${b} bits` : ""; }
      else if (k === "unix") { const u = unixNow(); val.ms = String(u.millis); set("unix", String(u.seconds)); }
      else set("text", filler(paras));
    };
    body.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, n = t.closest<HTMLElement>("[data-new]"), c = t.closest<HTMLElement>("[data-copy]");
      if (n) make(n.dataset.new!);
      if (c) { const v = val[c.dataset.copy as keyof typeof val]; if (v) copyText(ctx, v); }
    });
    body.addEventListener("change", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.o) { (o as unknown as Record<string, boolean>)[t.dataset.o] = t.checked; save("generate.pw", o); make("pw"); }
      if (t.dataset.paras !== undefined) { paras = Number(t.value); make("text"); }
    });
    q<HTMLInputElement>("[data-len]").addEventListener("input", (e) => { o.length = Number((e.target as HTMLInputElement).value); q("[data-lenv]").textContent = String(o.length); save("generate.pw", o); make("pw"); });
    for (const k of ["uuid", "pw", "unix", "text"]) make(k);
  },
});
