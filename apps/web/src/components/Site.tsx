"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { COFFEE_URL, GH, STATS } from "@/lib/config";
import { LABEL, RELEASES, detect, mb, useRelease, type Platform } from "@/lib/release";
import { icons } from "./Icons";
import { Pet } from "./Pets";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

type Ctx = { openDownload: () => void; macClicked: () => void };
const SiteCtx = createContext<Ctx>({ openDownload() {}, macClicked() {} });
export const useSite = () => useContext(SiteCtx);

/** Provides the download and coffee dialogs, the coffee buddy and the scroll reveals to every page. */
export function SiteProvider({ children }: { children: ReactNode }) {
  const [dl, setDl] = useState(false);
  const [coffee, setCoffee] = useState(false);
  const [buddy, setBuddy] = useState<"hidden" | "show" | "gone">("hidden");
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

  useEffect(() => {
    if (!asks) { setBuddy("hidden"); return; }
    try { if (sessionStorage.getItem("buddy-x")) { setBuddy("gone"); return; } } catch {}
    const show = () => setBuddy((b) => (b === "hidden" ? "show" : b));
    const t = setTimeout(show, 9000);
    const onScroll = () => { if (scrollY > innerHeight * 1.2) show(); };
    addEventListener("scroll", onScroll, { passive: true });
    return () => { clearTimeout(t); removeEventListener("scroll", onScroll); };
  }, [asks]);

  useEffect(() => { const t = setTimeout(ask, 60000); return () => clearTimeout(t); }, [ask]);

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
    <SiteCtx.Provider value={{ openDownload: () => setDl(true), macClicked }}>
      {children}
      {asks && (      <aside className={`buddy${buddy === "show" ? " show" : ""}`} hidden={buddy === "hidden"} aria-label="Support Isle">
        <span className="bpet"><Pet kind="puffin" /></span>
        <a className="bub" href={COFFEE_URL} target="_blank" rel="noopener noreferrer"><b>Psst.</b><span>Isle is free. If it helps, a coffee keeps it going.</span><u>Buy me a coffee &rarr;</u></a>
        <button className="bx-close" aria-label="Dismiss" onClick={() => { setBuddy("gone"); try { sessionStorage.setItem("buddy-x", "1"); } catch {} }}>×</button>
      </aside>)}
      <Dialog open={dl} onOpenChange={setDl}>
        <DialogContent aria-describedby={undefined}>
          <div className="dlg-in">
            <div className="dlg-head"><DialogTitle asChild><h3>Download Isle</h3></DialogTitle><DialogClose className="x" aria-label="Close">{icons.x}</DialogClose></div>
            <ul className="plats">
              {([["mac", icons.mac, "macOS", "Apple silicon"], ["mac-intel", icons.mac, "macOS Intel", "Intel Macs"], ["win", icons.win, "Windows", "Windows 10 and 11, .exe installer"], ["linux", icons.lin, "Linux", "AppImage, runs on most distributions"]] as [Platform, ReactNode, string, string][]).map(([p, ic, name, note]) => (
                <li key={p}><span className="pi">{ic}</span><div><b>{name}</b><span>{note}{release ? `, ${mb(release.size[p])}, version ${release.version}` : ""}</span></div>
                  <Button asChild size="sm"><a href={release && release.url[p] ? release.url[p] : RELEASES} {...(release && release.url[p] ? { download: true, onClick: macClicked } : { target: "_blank", rel: "noopener noreferrer" })}>Download</a></Button></li>
              ))}
              <li><span className="pi">{icons.code}</span><div><b>Source code</b><span>Build it yourself</span></div><Button asChild size="sm" variant="ghost"><a href={GH} target="_blank" rel="noopener noreferrer">GitHub</a></Button></li>
            </ul>
            <a className="dlg-all" href="/download">All downloads, checksums and install steps</a>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={coffee} onOpenChange={setCoffee}>
        <DialogContent className="small" aria-describedby={undefined}>
          <div className="dlg-in">
            <div className="dlg-head"><DialogTitle asChild><h3>Enjoying Isle?</h3></DialogTitle><DialogClose className="x" aria-label="Close">{icons.x}</DialogClose></div>
            <DialogDescription>Isle is free and made by one person. If it earned a place in your notch, a coffee keeps it going.</DialogDescription>
            <div className="dlg-actions"><Button asChild><a href={COFFEE_URL} target="_blank" rel="noopener noreferrer"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></Button><DialogClose asChild><Button variant="ghost">Maybe later</Button></DialogClose></div>
          </div>
        </DialogContent>
      </Dialog>
    </SiteCtx.Provider>
  );
}

/** Download for this visitor's system + chevron that opens the other-downloads dialog. */
export function SplitButton() {
  const { openDownload, macClicked } = useSite();
  const release = useRelease();
  const [p, setP] = useState<Platform>("mac");
  useEffect(() => setP(detect()), []);
  const url = release ? release.url[p] : undefined;
  return (
    <div className="split">
      <a className="btn" href={url ?? RELEASES} {...(url ? { download: true, onClick: macClicked } : { target: "_blank", rel: "noopener noreferrer" })}><span className="bi" style={{ display: "inline-flex", marginRight: 8, verticalAlign: "-3px" }}>{p === "win" ? icons.win : p === "linux" ? icons.lin : icons.mac}</span>Download for {LABEL[p].replace(" (Intel)", "")}</a>
      <button className="btn chev" aria-label="Other downloads" aria-haspopup="dialog" onClick={openDownload}>{icons.chev}</button>
    </div>
  );
}
