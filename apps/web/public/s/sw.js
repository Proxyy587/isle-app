// Lets the phone page open at once and without internet, for example when the computer hangs on the phone's own hotspot, and
// takes what other apps on the phone share with Isle. And it receives while the page is closed: a notification wakes it, it goes
// to the computer over the same direct connection as the page, and fetches what waits there.
const KEEP = "isle-1", FILES = ["/s/", "/s/app.webmanifest", "/s/icon-180.png", "/s/icon-192.png", "/s/icon-512.png"];
addEventListener("install", (e) => { skipWaiting(); e.waitUntil(caches.open(KEEP).then((c) => c.addAll(FILES))); });
addEventListener("activate", (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("isle-") && k !== KEEP) await caches.delete(k); await clients.claim(); })()));

/** The newest page when the network answers soon, else the one from last time. */
async function page() {
  const c = await caches.open(KEEP), had = await c.match("/s/");
  const net = fetch("/s/", { cache: "no-cache" }).then(async (r) => { if (r.ok && /name="isle-share"/.test(await r.clone().text())) { await c.put("/s/", r.clone()); return r; } return had || r; });
  if (!had) return net;
  return Promise.race([net.catch(() => had), new Promise((r) => setTimeout(r, 1500, had.clone()))]);
}
/** Shared from another app: kept until the page that opens now has picked it up. */
async function shared(req) {
  try {
    const f = await req.formData(), files = f.getAll("files").filter((x) => typeof x !== "string" && x.size >= 0), text = [f.get("title"), f.get("text"), f.get("url")].filter((x, i, a) => x && a.indexOf(x) === i).join("\n");
    await db.put("shared", { id: Date.now() + "-" + Math.random(), files, text: files.length ? "" : text });
  } catch { /* the page opens all the same */ }
  return Response.redirect("/s/", 303);
}
addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || !u.pathname.startsWith("/s/")) return;
  if (e.request.method === "POST" && u.pathname === "/s/share") return e.respondWith(shared(e.request));
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate") e.respondWith(page()); else e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});

// ---- the memory it shares with the page ----
const db = (() => {
  const open = () => new Promise((ok, no) => { const o = indexedDB.open("isle", 1); o.onupgradeneeded = () => { for (const s of ["log", "parts", "out", "shared", "self"]) o.result.createObjectStore(s, { keyPath: "id" }); }; o.onerror = () => no(o.error); o.onsuccess = () => { o.result.onversionchange = () => { o.result.close(); d = null; }; ok(o.result); }; });
  let d = null;
  const run = async (s, mode, f) => { const b = await (d ??= open()); return new Promise((ok, no) => { const t = b.transaction(s, mode), r = f(t.objectStore(s)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
  return { get: (s, id) => run(s, "readonly", (o) => o.get(id)), all: (s) => run(s, "readonly", (o) => o.getAll()), put: (s, v) => run(s, "readwrite", (o) => o.put(v)), del: (s, id) => run(s, "readwrite", (o) => o.delete(id)) };
})();
const PIECE = 2097152, ua = navigator.userAgent, apple = /iPhone|iPad|iPod/.test(ua) || /Macintosh.*Version\//.test(ua);
/** How long a system lets a page work in the background for one notification, with room to spare. */
const TIME = apple || /Firefox/.test(ua) ? 22000 : 75000;
const hex = (b) => { let s = ""; for (const x of b) s += (x < 16 ? "0" : "") + x.toString(16); return s; }, unhex = (s) => Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const has = (b, i) => b[i >> 3] >> (i % 8) & 1, size = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 1e6 ? Math.round(n / 1e6) + " MB" : n >= 1e3 ? Math.round(n / 1e3) + " KB" : n + " bytes";
const page_ = "BroadcastChannel" in self ? new BroadcastChannel("isle-bg") : null, stops = new Set();
// The page was opened: from here on it does the work.
if (page_) page_.onmessage = (e) => { if (e.data === "here") for (const f of stops) f(); };
const looking = async () => (await clients.matchAll({ type: "window", includeUncontrolled: true })).some((c) => c.visibilityState === "visible" && new URL(c.url).pathname.startsWith("/s/"));

/** Goes to the computer and fetches what waits there. One at a time, and never beside the page. Says whether it got there. */
const runs = new Map();
const fetchFrom = (pc, name) => { let r = runs.get(pc.id); if (!r) { r = (navigator.locks ? navigator.locks.request("isle-bg", () => visit(pc, name)) : visit(pc, name)).catch(() => ({ met: false, came: [] })).finally(() => runs.delete(pc.id)); runs.set(pc.id, r); } return r; };

async function visit(pc, name) {
  const came = [], began = Date.now(), o = { serverCertificateHashes: pc.hashes.map((h) => ({ algorithm: "sha-256", value: unhex(h) })), congestionControl: "throughput" };
  const all = []; for (const a of new Set([...pc.addrs.slice(0, 5), pc.host].filter(Boolean))) try { const t = new WebTransport(`https://${a}:${pc.port}/isle`, o); t.closed.catch(() => {}); t.ready.catch(() => {}); all.push(t); } catch { /* not in this browser */ }
  let t; try { t = await Promise.race([Promise.any(all.map((x) => x.ready.then(() => x))), wait(7000).then(() => { throw 0; })]); } catch { for (const x of all) try { x.close(); } catch { /* never opened */ } return { met: false, came }; }
  for (const x of all) if (x !== t) try { x.close(); } catch { /* never opened */ }
  let over; const end = new Promise((r) => over = r); stops.add(over); t.closed.then(over, over); const clock = setTimeout(over, TIME);
  const c = await t.createBidirectionalStream(), w = c.writable.getWriter(), r = c.readable.getReader();
  const say = (m) => { const j = new TextEncoder().encode(JSON.stringify(m)), b = new Uint8Array(4 + j.length); new DataView(b.buffer).setUint32(0, j.length, true); b.set(j, 4); return w.write(b).catch(() => {}); };
  say({ t: "hello", name, key: pc.token, keep: true, v: 2 });
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("isle", { create: true }), jobs = new Map();
  let met = false, last = Date.now(), told = false, work = 0, line = Promise.resolve();
  const settle = setInterval(() => { if (told && !work && !jobs.size && Date.now() - last > 600) over(); }, 150);

  const offered = async (m) => {
    const had = await db.get("log", m.id), same = had && had.files && had.files.length === m.files.length && had.files.every((f, i) => f.s === m.files[i].s && f.m === m.files[i].m);
    if (had && had.up) return; if (had && had.state === "done") return say({ t: "done", id: m.id });
    if (had && (had.state === "stopped" || had.state === "failed")) return say({ t: "stop", id: m.id }); if (had && had.state === "paused") return say({ t: "pause", id: m.id });
    if (pc.hold || jobs.has(m.id)) return;
    const first = []; let n = 0, total = 0; for (const f of m.files) { first.push(n); n += Math.max(1, Math.ceil(f.s / PIECE)); total += f.s; }
    const part = same && await db.get("parts", m.id), fits = part && part.have.length === Math.ceil(n / 8), have = fits ? part.have : new Uint8Array(Math.ceil(n / 8)), loose = fits && part.loose || new Uint8Array(have.length);
    if (had && !fits) for await (const k of dir.keys()) if (k.startsWith(m.id + "-")) await dir.removeEntry(k).catch(() => {});
    let left = 0; for (let i = 0; i < n; i++) if (!has(have, i)) left++;
    const j = { id: m.id, files: m.files, first, n, total, have, loose, left, log: { ...(same ? had : {}), id: m.id, pc: pc.id, up: false, at: same ? had.at : Date.now(), files: m.files, state: "wait", seen: false, disk: true } };
    await db.put("log", j.log); jobs.set(m.id, j); if (left) say({ t: "take", id: m.id, have: hex(have) }); else await whole(j);
  };
  const tell = (id) => { work++; news(pc, id).then(badge).catch(() => {}).finally(() => { work--; }); };
  const whole = async (j) => { jobs.delete(j.id); await db.put("log", { ...j.log, state: "done", loose: j.loose, bg: true, at: Date.now() }); await db.del("parts", j.id); came.push(j.id); say({ t: "done", id: j.id }); tell(j.id); };
  const hear = async (m) => {
    if (m.t === "welcome") { met = true; return; } if (m.t === "no" && !met || m.t === "bye" || m.t === "moved") return over();
    if (m.t === "open") told = true;
    else if (m.t === "text") { if (!await db.get("log", m.id)) { await words(pc, m); came.push(m.id); tell(m.id); } say({ t: "got", id: m.id }); }
    else if (m.t === "offer") await offered(m);
    else if (m.t === "stop") { const j = jobs.get(m.id); if (j) { jobs.delete(m.id); await db.put("log", { ...j.log, state: m.why ? "failed" : "stopped", why: m.why }); } }
  };
  (async () => {
    let parts = [], got = 0, need = 4, head = true; const join = (n) => { const o = new Uint8Array(n); let at = 0; while (at < n) { const p = parts[0], k = Math.min(n - at, p.length); o.set(p.subarray(0, k), at); at += k; k === p.length ? parts.shift() : parts[0] = p.subarray(k); } got -= n; return o; };
    for (;;) { const { value, done } = await r.read(); if (done) return over(); parts.push(value); got += value.length; last = Date.now();
      while (got >= need) { const b = join(need); if (head) { need = new DataView(b.buffer).getUint32(0, true); head = false; if (need) continue; } head = true; need = 4; const m = JSON.parse(new TextDecoder().decode(b)); work++; line = line.then(() => hear(m)).catch(() => {}).finally(() => { work--; last = Date.now(); }); } }
  })().catch(over);
  /** A piece is a small file of its own: it is there whole or not at all, whenever the system stops us. */
  const piece = async (s) => {
    const r = s.getReader(), h = new Uint8Array(16); let b = null, n = 0, at = 0, id, p;
    for (;;) { const { value: v, done } = await r.read(); if (done) break; let i = 0; if (n < 16) { i = Math.min(16 - n, v.length); h.set(v.subarray(0, i), n); n += i; if (n < 16) continue; const d = new DataView(h.buffer), l = d.getUint32(12, true); if (l > PIECE) return r.cancel(); id = hex(h.subarray(0, 8)); p = d.getUint32(8, true); b = new Uint8Array(l); } if (i < v.length) { b.set(v.subarray(i), at); at += v.length - i; } last = Date.now(); }
    const j = jobs.get(id); if (!j || !b || at !== b.length || p >= j.n || has(j.have, p)) return;
    try { const f = await (await dir.getFileHandle(`${id}-p${p}`, { create: true })).createWritable(); await f.write(b); await f.close(); }
    catch (e) { if (jobs.delete(id)) { const full = /Quota/.test(e && e.name); say({ t: "pause", id }); await db.put("log", { ...j.log, state: "paused" }); j.full = full; } return; }
    if (has(j.have, p) || !jobs.has(id)) return; j.have[p >> 3] |= 1 << (p % 8); j.loose[p >> 3] |= 1 << (p % 8); j.left--;
    await db.put("parts", { id, have: j.have, loose: j.loose }); if (!j.left) await whole(j);
  };
  (async () => { const inc = t.incomingUnidirectionalStreams.getReader(), busy = new Set(); for (;;) { const { value, done } = await inc.read(); if (done) return; const x = piece(value).catch(() => {}).finally(() => { busy.delete(x); work--; last = Date.now(); }); work++; busy.add(x); if (busy.size >= 6) await Promise.race(busy); } })().catch(() => {});
  setTimeout(() => { if (!met) over(); }, 9000);
  await end; clearInterval(settle); clearTimeout(clock); stops.delete(over); await wait(60); try { t.close(); } catch { /* gone already */ }
  // What was being written is finished before the page may look.
  for (let i = 0; work && i < 40; i++) await wait(50);
  if (came.length && page_) page_.postMessage("came");
  return { met, came, ms: Date.now() - began };
}
const words = (pc, m) => db.put("log", { id: m.id, pc: pc.id, up: false, text: m.text, state: "done", at: m.at ? m.at * 1000 : Date.now(), seen: false, disk: false });

// ---- what the phone shows ----
const show = (title, body, tag, pc, quiet) => registration.showNotification(title, { body, tag, silent: !!quiet, icon: "/s/icon-192.png", data: { pc } });
async function badge() { try { const n = (await db.all("log")).filter((i) => !i.up && i.seen === false && i.state === "done").length; if (navigator.setAppBadge) await navigator.setAppBadge(n); } catch { /* not on this phone */ } }
const title = (d) => d.files > 1 && !/ more$/.test(d.title) ? `${d.title} and ${d.files - 1} more` : d.title;
/** Something else that came on the same visit. Each is told of once. */
const told_ = new Set();
async function news(pc, id) { if (told_.has(id)) return; const i = await db.get("log", id); if (i) await about(pc, { id, title: i.files ? i.files[0].n.split("/").pop() : "", files: i.files ? i.files.length : 0 }, true); }
/** The notification for one thing, as far as it has come. */
async function about(pc, d, met) {
  const i = await db.get("log", d.id), tag = "isle-" + d.id;
  if (i && i.state === "done") { if (told_.has(d.id)) return; told_.add(d.id); }
  if (i && i.text != null) return show(pc.name, i.text.slice(0, 300), tag, pc.id, d.quiet);
  if (i && i.state === "done") return show(title(d), `From ${pc.name}. Tap to open.`, tag, pc.id);
  if (i && (i.state === "stopped" || i.state === "failed")) return show(title(d), "Stopped", tag, pc.id, 1);
  if (i && i.state === "paused") return show(title(d), "Paused. Open Isle to go on.", tag, pc.id, 1);
  const part = await db.get("parts", d.id); let n = 0, all = 1; if (part) { all = (i && i.files || []).reduce((a, f) => a + Math.max(1, Math.ceil(f.s / PIECE)), 0) || 1; for (let k = 0; k < all; k++) n += has(part.have, k); }
  if (met) return show(title(d), d.total ? `${Math.floor(n / all * 100)}% of ${size(d.total)} from ${pc.name}` : `From ${pc.name}`, tag, pc.id, 1);
  if (registration.sync) registration.sync.register("isle").catch(() => {});
  return show(title(d) || pc.name, n ? `${Math.floor(n / all * 100)}% is here. The rest comes when ${pc.name} is near.` : `Waiting on ${pc.name}. It comes when you are on the same Wi-Fi.`, tag, pc.id, d.quiet);
}
const self_ = async () => { const s = await db.get("self", "pcs"); return { name: s && s.name || "Phone", list: (s && s.list || []).filter((p) => p.kept && p.token && !p.ended) }; };
async function woken(d) {
  const { name, list } = await self_(), pc = list.find((p) => p.id === d.pc);
  // Every one has to show something. This one is from a computer that was disconnected: gone again at once.
  if (!pc) { await show("Isle", "That computer is no longer connected.", "isle-none", "", 1); for (const n of await registration.getNotifications({ tag: "isle-none" })) n.close(); return; }
  if (d.text != null && !await db.get("log", d.id)) { await words(pc, d); if (page_) page_.postMessage("came"); }
  if (await looking()) { if (page_) page_.postMessage("look"); if (apple) await about(pc, d, true); return; }
  if (d.text != null || !apple && d.total > 2e7) await about(pc, d, true);
  await badge(); const { met } = await fetchFrom(pc, name);
  if (d.text == null) await about(pc, d, met); await badge();
}
addEventListener("push", (e) => { let d; try { d = e.data.json(); } catch { d = {}; } e.waitUntil(woken(d)); });
/** The phone is online again, or it is time to have a look: whoever is near is asked what waits. */
async function around() {
  if (await looking()) return; const { name, list } = await self_(); let far = false;
  for (const pc of list) { const r = await fetchFrom(pc, name); if (!r.met) far = true; }
  await badge(); return far;
}
addEventListener("sync", (e) => { if (e.tag === "isle") e.waitUntil(around().then((far) => { if (far && !e.lastChance) throw new Error("not near"); })); });
addEventListener("periodicsync", (e) => { if (e.tag === "isle") e.waitUntil(around()); });
addEventListener("notificationclick", (e) => { e.notification.close(); const pc = e.notification.data && e.notification.data.pc || ""; e.waitUntil((async () => { const c = (await clients.matchAll({ type: "window", includeUncontrolled: true })).find((c) => new URL(c.url).pathname.startsWith("/s/")); if (c) { if (page_) page_.postMessage("show " + pc); return c.focus(); } return clients.openWindow("/s/#pc=" + pc); })()); });
