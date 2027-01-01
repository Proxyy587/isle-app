// Lets the phone page open at once and without internet, for example when the computer hangs on the phone's own hotspot, and
// takes what other apps on the phone share with Isle. Files never pass through here on their way to a computer.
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
    await new Promise((ok, no) => { const o = indexedDB.open("isle", 1); o.onupgradeneeded = () => { for (const s of ["log", "parts", "out", "shared"]) o.result.createObjectStore(s, { keyPath: "id" }); }; o.onerror = no; o.onsuccess = () => { const t = o.result.transaction("shared", "readwrite"); t.objectStore("shared").put({ id: Date.now() + "-" + Math.random(), files, text: files.length ? "" : text }); t.oncomplete = () => { o.result.close(); ok(); }; t.onerror = no; }; });
  } catch { /* the page opens all the same */ }
  return Response.redirect("/s/", 303);
}
addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || !u.pathname.startsWith("/s/")) return;
  if (e.request.method === "POST" && u.pathname === "/s/share") return e.respondWith(shared(e.request));
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate") e.respondWith(page()); else e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
