import { register } from "./registry";

// Analog clock. Redraws once a second only while mounted and the island is open.
register({
  id: "clock", name: "Clock", tint: "#5b2aa6", size: "small",
  mount(el, ctx) {
    el.innerHTML = `<div class="w-head">Clock</div><svg class="analog" viewBox="-50 -50 100 100" aria-hidden="true"><circle r="46" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="-40" x2="0" y2="${i % 3 ? -43 : -37}" stroke="rgba(255,255,255,.7)" stroke-width="${i % 3 ? 1 : 2}" transform="rotate(${i * 30})"/>`).join("")}<line data-h y2="-22" stroke="#fff" stroke-width="3" stroke-linecap="round"/><line data-m y2="-34" stroke="#fff" stroke-width="2" stroke-linecap="round"/><line data-s y2="-38" stroke="#ffb340" stroke-width="1" stroke-linecap="round"/><circle r="2.5" fill="#ffb340"/></svg><div class="w-sub tnum" data-t style="text-align:center"></div>`;
    const h = el.querySelector<SVGElement>("[data-h]")!, m = el.querySelector<SVGElement>("[data-m]")!, s = el.querySelector<SVGElement>("[data-s]")!, t = el.querySelector<HTMLElement>("[data-t]")!;
    const tick = () => {
      const d = new Date(), sec = d.getSeconds(), min = d.getMinutes() + sec / 60, hr = (d.getHours() % 12) + min / 60;
      h.setAttribute("transform", `rotate(${hr * 30})`); m.setAttribute("transform", `rotate(${min * 6})`); s.setAttribute("transform", `rotate(${sec * 6})`);
      t.textContent = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: ctx.settings.hour12 }).toLowerCase();
    };
    tick(); const id = setInterval(() => { if (ctx.isOpen()) tick(); }, 1000);
    return () => clearInterval(id);
  },
});
