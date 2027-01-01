// What a shared link shows, 1200 x 630: public/assets/share/*.png, and the icons made from the logo. Drawn from the site's own type, tags and landscape, so serve a build first, then
//   node scripts/share.mjs <address of the site> <path to playwright-core> <path to a Chromium browser>
// Apps keep a share picture for weeks by its address. After a change raise SHARE in src/lib/seo.ts, and they fetch it again.
import { createRequire } from "node:module"; import { writeFileSync } from "node:fs";
const [site, core, browser] = process.argv.slice(2), { chromium } = createRequire(import.meta.url)(core);
const num = (n, t) => `<b><em>${n}</em>${t}</b>`, tick = (t) => `<b><svg viewBox="0 0 24 24"><path d="M5 12.5l4.500 4.500L19 7.500"/></svg>${t}</b>`;
const PICS = {
  home: { light: "day", top: `<h1>hello, <img src="/assets/logo.webp" alt="">isle</h1><p>a small island in your notch.</p>`, tags: "hero" },
  download: { light: "dusk", size: 128, top: `<h1>get your island.</h1><p>free, and it updates itself.</p>`, tags: "runs" },
  changelog: { light: "night", x: -560, top: `<h1>what is new.</h1><p>every release of Isle, newest first.</p>` },
  pricing: { light: "day", x: 0, top: `<h1>free. all of it.</h1><p>nothing to unlock.</p>`, tags: tick("every feature") + tick("no account") + tick("no trial"), far: true },
  setup: { light: "dusk", x: 0, size: 118, top: `<h1>isle in five minutes.</h1><p>on mac, windows and linux.</p>`, tags: num(1, "download it") + num(2, "open it") + num(3, "say hello"), far: true },
};
const b = await chromium.launch({ executablePath: browser, headless: true, timeout: 30000 });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "light" }); await p.goto(site, { waitUntil: "networkidle" });
  const own = await p.evaluate(() => ({ hero: [...document.querySelectorAll(".hero .tag")].map((t) => `<b>${t.innerHTML}</b>`).join(""), runs: [...document.querySelectorAll(".runs b")].map((t) => t.outerHTML.replace("<b>", '<b class="os">')).join("") }));
  for (const [name, v] of Object.entries(PICS)) {
    await p.evaluate((v) => {
      document.body.innerHTML = `<div id="og"><style>html,body{overflow:hidden}#og{--u:3px;position:fixed;inset:0;isolation:isolate;color:#fff;text-align:center;padding-top:88px}#og .land{--y:${v.far ? 42 : 66};--x:${v.x ?? -323}px}#og .top{position:absolute;top:0;left:50%;display:flex;align-items:center;justify-content:center;gap:10px;width:280px;height:54px;margin-left:-140px;border-radius:0 0 24px 24px;background:#000;font:600 27px/1 var(--head);letter-spacing:-.02em}#og .top svg{width:24px;height:24px}#og h1{font-size:${v.size ?? 142}px;line-height:1;letter-spacing:-.05em;font-weight:600}#og h1 img{width:.76em;height:.76em;margin:0 .16em 0 .04em;vertical-align:-.08em}#og p{margin-top:12px;font-size:36px;font-weight:600;letter-spacing:-.02em}#og ul{display:flex;justify-content:center;gap:12px;margin-top:28px;padding:0}#og b{--t:38px;display:inline-flex;align-items:center;gap:12px;height:62px;padding:0 24px 0 14px;border-radius:99px;background:#fff;color:#10131f;font:600 29px/1 var(--font);letter-spacing:-.02em;white-space:nowrap}#og b.os{padding:0 28px 0 24px}#og b>svg{width:30px;height:30px}#og b>svg path[d^="M5 12"]{fill:none;stroke:#1c8a45;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}#og em{display:grid;place-items:center;width:38px;height:38px;border-radius:99px;background:#10131f;color:#fff;font-style:normal;font-size:23px}#og .skipper{--u:4px;position:absolute;left:${v.far ? 556 : 1059 + (v.x ?? -323)}px;bottom:${v.far ? 34 : 57}px;animation:none}</style>
        <div class="land ${v.light}"></div><div class="top"><svg viewBox="0 0 24 24" fill="#fff"><rect x="2" y="8" width="4" height="8" rx="2"/><rect x="10" y="4" width="4" height="16" rx="2"/><rect x="18" y="8" width="4" height="8" rx="2"/></svg>isle</div>${v.top}${v.tags ? `<ul>${v.tags}</ul>` : ""}<i class="skipper"></i></div>`;
    }, { ...v, tags: own[v.tags] ?? v.tags });
    await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))])); await p.waitForTimeout(250); await p.screenshot({ path: `public/assets/share/${name}.png` }); console.log(name);
  }
  // the icons: a phone rounds its own corners and has no see-through, so there the logo stands on white
  const icon = async (px, white) => { await p.setViewportSize({ width: px, height: px }); await p.evaluate(([px, white]) => { document.body.innerHTML = `<style>html,body{background:${white ? "#fff" : "transparent"}!important;overflow:hidden}</style><img src="/assets/logo.webp" style="position:fixed;inset:${white ? px * 0.1 : 0}px;width:${white ? px * 0.8 : px}px;height:${white ? px * 0.8 : px}px">`; return document.images[0].decode(); }, [px, white]); return p.screenshot({ omitBackground: !white }); };
  for (const px of [192, 384]) writeFileSync(`public/assets/icon-${px}.png`, await icon(px)); writeFileSync("public/assets/apple-touch-icon.png", await icon(180, true));
  const small = await icon(48), head = Buffer.alloc(22); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head.set([48, 48], 6); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(small.length, 14); head.writeUInt32LE(22, 18); writeFileSync("public/favicon.ico", Buffer.concat([head, small]));
} finally { await b.close(); }
