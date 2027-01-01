// The pictures a shared link shows, 1200 x 630: public/assets/og*.png. They are drawn from the site's own type and landscape, so serve a build first, then
//   node scripts/share.mjs <address of the site> <path to playwright-core> <path to a Chromium browser>
import { createRequire } from "node:module";
const [site, core, browser] = process.argv.slice(2), { chromium } = createRequire(import.meta.url)(core);
const PICS = {
  og: { light: "day", top: `<h1>hello, <img src="/assets/logo.webp" alt="">isle</h1><p>a small island in your notch.</p>` },
  "og-download": { light: "dusk", size: 128, top: `<h1>get your island.</h1><p>for mac, windows and linux. free.</p>` },
  "og-changelog": { light: "night", x: -560, top: `<h1>what is new.</h1><p>every release of Isle, newest first.</p>` },
  "og-pricing": { light: "day", x: 0, top: `<h1>free. all of it.</h1><p>no account, nothing locked.</p>`, far: true },
  "og-setup": { light: "dusk", x: 0, size: 118, top: `<h1>isle in five minutes.</h1><p>download it, open it, say hello.</p>`, far: true },
};
const b = await chromium.launch({ executablePath: browser, headless: true, timeout: 30000 });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "light" }); await p.goto(site, { waitUntil: "networkidle" });
  for (const [name, v] of Object.entries(PICS)) {
    await p.evaluate((v) => {
      document.body.innerHTML = `<div id="og"><style>html,body{overflow:hidden}#og{--u:3px;position:fixed;inset:0;isolation:isolate;color:#fff;text-align:center;padding-top:104px}#og .land{--y:42;--x:${v.x ?? -323}px}#og .top{position:absolute;top:0;left:50%;display:flex;align-items:center;justify-content:center;gap:10px;width:280px;height:54px;margin-left:-140px;border-radius:0 0 24px 24px;background:#000;font:600 27px/1 var(--head);letter-spacing:-.02em}#og .top svg{width:24px;height:24px}#og h1{font-size:${v.size ?? 142}px;line-height:1;letter-spacing:-.05em;font-weight:600}#og h1 img{width:.76em;height:.76em;margin:0 .16em 0 .04em;vertical-align:-.08em}#og p{margin-top:16px;font-size:38px;font-weight:600;letter-spacing:-.02em}#og .skipper{--u:${v.far ? 6 : 4}px;position:absolute;left:${v.far ? 534 : 1059 + (v.x ?? -323)}px;bottom:${v.far ? 40 : 129}px;animation:none}</style>
        <div class="land ${v.light}"></div><div class="top"><svg viewBox="0 0 24 24" fill="#fff"><rect x="2" y="8" width="4" height="8" rx="2"/><rect x="10" y="4" width="4" height="16" rx="2"/><rect x="18" y="8" width="4" height="8" rx="2"/></svg>isle</div>${v.top}<i class="skipper"></i></div>`;
    }, v);
    await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))])); await p.waitForTimeout(250); await p.screenshot({ path: `public/assets/${name}.png` }); console.log(name);
  }
} finally { await b.close(); }
