// The pictures a shared link shows, 1200 x 630: public/assets/og*.png. They are drawn from the site's own type and world, so serve a build first, then
//   bun scripts/world.ts <folder> && node scripts/share.mjs <address of the site> <that folder> <path to playwright-core> <path to a Chromium browser>
import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const [site, sky, core, browser] = process.argv.slice(2), { chromium } = createRequire(import.meta.url)(core);
const art = (n) => `data:image/png;base64,${readFileSync(`${sky}/${n}.png`, "base64")}`;
const PICS = {
  og: { land: "open.png", ink: "#10131f", top: `<h1>hello, <img src="/assets/logo.webp" alt="">isle</h1><p>a small island in your notch.</p>` },
  "og-download": { land: art("open-dusk"), ink: "#2a1440", size: 128, top: `<h1>get your island.</h1><p>for mac, windows and linux. free.</p>` },
  "og-changelog": { land: art("open-night"), top: `<h1>what is new.</h1><p>every release of Isle, newest first.</p>` },
  "og-pricing": { land: "deep.png", y: 0, x: -300, top: `<h1>free. all of it.</h1><p>no account, nothing locked.</p>`, bare: true },
  "og-setup": { plain: true, top: `<h1>isle in five minutes.</h1>`, cards: [["bring it ashore", "crate", "#ffe08a"], ["point at the notch", "screen", "#b9e8ff"], ["say something", "words", "#ff9d8a"]] },
};
const b = await chromium.launch({ executablePath: browser, headless: true, timeout: 30000 });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "light" }); await p.goto(site, { waitUntil: "networkidle" });
  for (const [name, v] of Object.entries(PICS)) {
    await p.evaluate((v) => {
      const url = v.land && (v.land.startsWith("data:") ? v.land : `/assets/land/${v.land}`);
      document.body.innerHTML = `<div id="og" class="${v.plain ? "plain" : ""}"><style>html,body{overflow:hidden}#og{--u:3px;position:fixed;inset:0;color:#fff;text-align:center;padding-top:96px;image-rendering:pixelated;background:url(${url}) ${v.x ?? -323}px calc(100% + ${(v.y ?? 42) * 3}px)/1920px auto}#og .top{display:flex;align-items:center;justify-content:center;gap:10px;font:600 27px/1 var(--head);letter-spacing:-.02em;color:#fff}#og .top svg{width:24px;height:24px}#og.plain{background:#fff;color:#10131f;padding-top:104px}#og h1{font-size:${v.size ?? 136}px;line-height:1;letter-spacing:-.05em}#og h1 img{width:.76em;height:.76em;margin:0 .16em 0 .04em;vertical-align:-.08em;image-rendering:auto}#og.plain h1{font-size:112px}#og p{margin-top:18px;color:${v.ink ?? "#fff"};font-size:38px;font-weight:600;letter-spacing:-.02em}#og .top{position:absolute;top:0;left:50%;width:280px;height:54px;margin-left:-140px;border-radius:0 0 24px 24px;background:#000}#og .skipper{--u:5px;position:absolute;left:742px;bottom:129px;animation:none}#og ul{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin:54px 48px 0}#og li{display:grid;justify-items:center;gap:30px;height:292px;padding:34px 0 0;border-radius:36px;background:var(--a);font:600 34px/1 var(--head);letter-spacing:-.03em}#og li img{width:220px;height:auto;image-rendering:pixelated}</style>
        <div class="top"><svg viewBox="0 0 24 24" fill="#fff"><rect x="2" y="8" width="4" height="8" rx="2"/><rect x="10" y="4" width="4" height="16" rx="2"/><rect x="18" y="8" width="4" height="8" rx="2"/></svg>isle</div>${v.top}${v.cards ? `<ul>${v.cards.map(([t, i, a]) => `<li style="--a:${a}">${t}<img src="/assets/land/${i}.png"></li>`).join("")}</ul>` : ""}${v.plain || v.bare ? "" : `<i class="skipper"></i>`}</div>`;
    }, v);
    await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))])); await p.waitForTimeout(250); await p.screenshot({ path: `public/assets/${name}.png` }); console.log(name);
  }
} finally { await b.close(); }
