"use client";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { COFFEE_URL, DOWNLOADS } from "@/lib/config";
import type { Kind } from "@/lib/feedback";
import { RELEASES, mb, type Platform, type useRelease } from "@/lib/release";
import { Feedback } from "./FeedbackForm";
import { icons } from "./Icons";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

type Set<T> = Dispatch<SetStateAction<T>>;
/** The download, coffee and feedback windows. A file of its own, so a visitor who opens none of them does not load them. */
export default function Windows({ dl, setDl, coffee, setCoffee, fb, setFb, about, setAbout, release, macClicked }: { dl: boolean; setDl: Set<boolean>; coffee: boolean; setCoffee: Set<boolean>; fb: boolean; setFb: Set<boolean>; about: Kind; setAbout: Set<Kind>; release: ReturnType<typeof useRelease>; macClicked: () => void }) {
  return (
    <>
      <Feedback open={fb} onOpenChange={setFb} kind={about} setKind={setAbout} />
      <Dialog open={dl} onOpenChange={setDl}>
        <DialogContent aria-describedby={undefined}>
          <div className="dlg-in">
            <div className="dlg-head"><DialogTitle asChild><h3>Download Isle</h3></DialogTitle><DialogClose className="x" aria-label="Close">{icons.x}</DialogClose></div>
            <ul className="plats">
              {([["mac", icons.mac, "macOS", "Apple silicon"], ["mac-intel", icons.mac, "macOS Intel", "Intel Macs"], ["win", icons.win, "Windows", "Windows 10 and 11, .exe installer"], ["linux", icons.lin, "Linux", "AppImage, runs on most distributions"]] as [Platform, ReactNode, string, string][]).map(([p, ic, name, note]) => (
                <li key={p}><span className="pi">{ic}</span><div><b>{name}</b><span>{note}{release ? `, ${mb(release.size[p])}, version ${release.version}` : ""}</span></div>
                  <Button asChild size="sm"><a href={release && release.url[p] ? release.url[p] : RELEASES} {...(release && release.url[p] ? { download: true, onClick: macClicked } : { target: "_blank", rel: "noopener noreferrer" })}>Download</a></Button></li>
              ))}
              <li><span className="pi">{icons.github}</span><div><b>On GitHub</b><span>Every release, and a place to report a problem</span></div><Button asChild size="sm" variant="ghost"><a href={DOWNLOADS} target="_blank" rel="noopener noreferrer">GitHub</a></Button></li>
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
    </>
  );
}
