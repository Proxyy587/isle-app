"use client";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { COFFEE_URL, DOWNLOADS, STATS } from "@/lib/config";
import { LABEL, RELEASES, detect, mb, useRelease, type Platform } from "@/lib/release";
import type { Kind } from "@/lib/feedback";
import { icons } from "./Icons";
import { Button } from "./ui/button";

const Windows = lazy(() => import("./Windows"));

type Ctx = { openDownload: () => void; openFeedback: (kind?: Kind) => void; macClicked: () => void };
const SiteCtx = createContext<Ctx>({ openDownload() {}, openFeedback() {}, macClicked() {} });
export const useSite = () => useContext(SiteCtx);

/** Provides the download and coffee dialogs and the scroll reveals to every page. The coffee dialog opens once, and only after a download. */
export function SiteProvider({ children }: { children: ReactNode }) {
  const [dl, setDl] = useState(false);
  const [coffee, setCoffee] = useState(false);
  const [fb, setFb] = useState(false), [about, setAbout] = useState<Kind>("idea");
  // The three windows are only fetched when the first one opens, and stay after that: what was written in one is still there.
  const [used, setUsed] = useState(false); if (!used && (dl || coffee || fb)) setUsed(true);
  const path = usePathname();
  /** Only the landing, pricing, setup and download pages ask for a coffee. Never the changelog, privacy or terms. */
  const asks = path === "/" || path === "/pricing" || path === "/setup" || path === "/download";
  const release = useRelease();

  const ask = useCallback(() => {
    if (!asks) return;
    try { if (sessionStorage.getItem("coffee-asked")) return; sessionStorage.setItem("coffee-asked", "1"); } catch {}
    setCoffee(true);
  }, [asks]);
  const macClicked = useCallback(() => { setTimeout(() => { setDl(false); setTimeout(ask, 900); }, 400); }, [ask]);

  // page views: one small request per page, to our own stats app. No cookies, no address stored.
  useEffect(() => {
    if (!STATS || navigator.doNotTrack === "1") return;
    try { fetch(`${STATS}/api/collect`, { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ p: path, r: document.referrer }) }).catch(() => {}); } catch {}
  }, [path]);

  // scroll reveals
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".rv:not(.in)"));
    if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((e) => io.observe(e));
    const t = setTimeout(() => els.forEach((e) => e.classList.add("in")), 6000);
    return () => { io.disconnect(); clearTimeout(t); };
  }, [path]);

  return (
    <SiteCtx.Provider value={{ openDownload: () => setDl(true), openFeedback: (k) => { if (k) setAbout(k); setFb(true); }, macClicked }}>
      {children}
      {used && <Suspense fallback={null}><Windows {...{ dl, setDl, coffee, setCoffee, fb, setFb, about, setAbout, release, macClicked }} /></Suspense>}
    </SiteCtx.Provider>
  );
}

/** Download for this visitor's system + chevron that opens the other-downloads dialog. */
/** The download for this computer; the arrow beside it opens the others. */
export function SplitButton({ children }: { children?: ReactNode }) {
  const { openDownload, macClicked } = useSite();
  const release = useRelease();
  const [p, setP] = useState<Platform>("mac");
  useEffect(() => setP(detect()), []);
  const url = release ? release.url[p] : undefined;
  return (
    <div className="split"><span className="duo">
      <a className="btn" href={url ?? RELEASES} {...(url ? { download: true, onClick: macClicked } : { target: "_blank", rel: "noopener noreferrer" })}><span className="bi">{p === "win" ? icons.win : p === "linux" ? icons.lin : icons.mac}</span>Download for {LABEL[p].replace(" (Intel)", "")}</a>
      <button className="btn" aria-haspopup="dialog" aria-label="All downloads" onClick={openDownload}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6.500 4 4 4-4" /></svg></button></span>{children}
    </div>
  );
}
