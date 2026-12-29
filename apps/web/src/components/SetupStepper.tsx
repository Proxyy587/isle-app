"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { icons } from "@/components/Icons";
import { APP, sendAll } from "@/lib/config";
import { detect } from "@/lib/release";
import { Harbour } from "./Harbour";

type Os = "mac" | "win" | "linux";
const OSES: [Os, string][] = [["mac", "macOS"], ["win", "Windows"], ["linux", "Linux"]];

const OPEN: Record<Os, string> = {
  mac: "Drag Isle to Applications and open it. If macOS blocks it, press Open Anyway in System Settings, Privacy & Security. If it says damaged, run xattr -cr /Applications/Isle.app in Terminal.",
  win: "Run the installer. If SmartScreen warns you, choose More info, then Run anyway. The app is not code-signed yet.",
  linux: "Make the AppImage runnable with chmod +x, then start it. If it does not open, install libfuse2.",
};
const MEET: Record<Os, [string, string]> = {
  mac: ["Hover the notch to open Isle, or press Control Option Space. Hover away and it tucks itself back.", "Isle has no Dock icon and no window. Quit it from the menu bar."],
  win: ["Point at the top centre of your screen and the island drops down. Move away and it goes.", "There is no notch, so Isle uses the middle of the top edge."],
  linux: ["Point at the top centre of your screen and the island drops down. Move away and it goes.", "There is no notch, so Isle uses the middle of the top edge."],
};

const FILE: Record<Os, [string, string]> = { mac: ["macOS", "Isle_2.0.0_aarch64.dmg"], win: ["Windows", "Isle_2.0.0_x64-setup.exe"], linux: ["Linux", "Isle_2.0.0_amd64.AppImage"] };
const Glyph = ({ os }: { os: Os }) => os === "mac" ? icons.mac : os === "win" ? icons.win : icons.lin;

/** Small pictorial scenes for steps 1 and 2, pure CSS and SVG. */
function Scene({ step, os }: { step: number; os: Os }) {
  const [name, file] = FILE[os];
  if (step === 0) return (
    <div className="sxa">
      <div className="sxa-split"><span className="sxa-glyph"><Glyph os={os} /></span><b>Download for {name}</b><i className="sxa-caret" aria-hidden>{icons.chev}</i></div>
      <div className="sxa-file"><div className="sxa-fi">{os === "mac" ? "DMG" : os === "win" ? "EXE" : "APP"}</div>
        <div className="sxa-fm"><span>{file}</span><small>8 MB</small><div className="sxa-bar"><i /></div></div>
        <svg className="sxa-ok" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" strokeWidth="1.800"/><path d="M7.500 12.500l3 3 6-6.500"/></svg>
      </div>
    </div>);
  if (os === "mac") return (
    <div className="sxa sxa-row">
      <div className="sxa-win"><div className="sxa-tl"><i /><i /><i /></div>
        <div className="sxa-drag"><div className="sxa-app"><img src="/assets/icon.png" alt="" /><small>Isle</small></div>
          <svg viewBox="0 0 60 20" width="60" height="20" aria-hidden><path d="M2 10h52m-8-7l8 7-8 7" fill="none" stroke="#889" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          <div className="sxa-folder"><svg viewBox="0 0 48 40" width="48" height="40" aria-hidden><path d="M2 8a4 4 0 014-4h12l4 5h20a4 4 0 014 4v21a4 4 0 01-4 4H6a4 4 0 01-4-4z" fill="#5b9cf6"/></svg><small>Applications</small></div></div></div>
      <div className="ctxmenu sxa-menu"><div>Get Info</div><div>Move to Trash</div><hr /><div className="sel">Open</div></div>
    </div>);
  if (os === "win") return (
    <div className="sxa">
      <div className="sxa-dlg"><div className="sxa-dh">Isle Setup</div><div className="sxa-db"><span>Installing Isle...</span><div className="sxa-bar"><i /></div></div></div>
      <div className="sxa-ss"><b>Windows protected your PC</b><span>Microsoft Defender SmartScreen prevented an unrecognized app from starting.</span>
        <div><u>More info</u><em>Run anyway</em></div></div>
    </div>);
  return (
    <div className="sxa">
      <div className="sxa-term"><div className="sxa-tl"><i /><i /><i /></div>
        <pre><span>$ </span>chmod +x Isle*.AppImage{"\n"}<span>$ </span>./Isle*.AppImage<b className="sxa-cur" /></pre></div>
    </div>);
}

/** One calm checklist next to a live copy of the app. Pick a stop and the app on the right jumps to the matching page. */
export function SetupStepper() {
  const [os, setOs] = useState<Os>("mac");
  const [cur, setCur] = useState(0);
  useEffect(() => { const d = detect(); setOs(d === "win" ? "win" : d === "linux" ? "linux" : "mac"); }, []);

  const steps: { t: string; p: string; n: string; page: string | null; cta?: boolean }[] = [
    { t: "Download", p: `Get Isle for ${OSES.find((o) => o[0] === os)![1]} from the download page. No sign-in, no account.`, n: "After this it updates itself, so this is the only time you download it.", page: null, cta: true },
    { t: "Open it", p: OPEN[os], n: "You only do this once.", page: null },
    { t: "Meet the island", p: MEET[os][0], n: MEET[os][1], page: "home" },
    { t: "Make it yours", p: "Pick a theme, turn pages on or off and drag them into your order.", n: "It is all in Settings, and changes apply as you make them.", page: "settings" },
    { t: "Watch your agents", p: "Start an AI coding agent. Isle shows which ones are working and which need you.", n: "It reads the process list, never their files.", page: "agents" },
  ];
  const first = useRef("home"); // where the app starts; from there it is told to turn the page
  const go = (i: number) => { setCur(i); const page = steps[i]!.page; if (page && !steps[cur]!.page) first.current = page; else if (page) sendAll({ isle: "page", id: page }, "st-f"); };
  const page = steps[cur]!.page;

  return (
    <div className="sx">
      <div className="sx-list">
        <div className="sx-os" role="tablist" aria-label="Your system">
          {OSES.map(([k, l]) => <button key={k} role="tab" aria-selected={os === k} className={os === k ? "on" : ""} onClick={() => setOs(k)}><span className="bi" style={{ display: "inline-flex", verticalAlign: "-3px", marginRight: 6 }}>{k === "mac" ? icons.mac : k === "win" ? icons.win : icons.lin}</span>{l}</button>)}
        </div>
        <ol>
          {steps.map((s, i) => (
            <li key={s.t} className={i === cur ? "on" : ""}>
              <button className="sx-step" aria-expanded={i === cur} onClick={() => go(i)}>
                <span className="sx-n">{i + 1}</span>
                <span className="sx-b"><b>{s.t}</b>
                  <span className="sx-more"><span><span className="sx-p">{s.p}</span><span className="sx-note">{s.n}</span>
                    {s.cta && <Link className="btn sm" href="/download" onClick={(e) => e.stopPropagation()}>Go to downloads</Link>}</span></span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="sx-stage">
        <Harbour rock={0.2} sun={0.86} boat={0.66} />
        <div className="sx-art" style={{ opacity: page ? 0 : 1 }}>{!page && <Scene key={`${cur}${os}`} step={cur} os={os} />}</div>
        {page && <iframe id="st-f" key={os} data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&${os === "mac" ? "notch" : "docked"}&theme=harbour&page=${first.current}`} />}
      </div>
    </div>
  );
}
