"use client";
import { useEffect, useState, type ReactNode } from "react";
import { RELEASES, detect, mb, useRelease, type Platform } from "@/lib/release";
import { Harbour } from "./Harbour";
import { icons } from "./Icons";
import { Pointer } from "./Island";
import { useSite } from "./Site";
import { Button } from "./ui/button";
import { GH, SITE } from "@/lib/config";

export const Version = () => { const r = useRelease(); return <>{r ? `Version ${r.version}` : "Latest version"}</>; };

const ROWS: [Platform, string, string, ReactNode, string][] = [
  ["mac", "macOS, Apple silicon", "A .dmg. Open it and drag Isle to Applications.", icons.mac, "mac"],
  ["mac-intel", "macOS, Intel", "The same app for Intel Macs.", icons.mac, "mac-intel"],
  ["win", "Windows", "An .exe installer for Windows 10 and 11.", icons.win, "windows"],
  ["linux", "Linux", "An AppImage that runs on most distributions.", icons.lin, "linux"],
];

type Sys = "mac" | "win" | "linux";
// www, because the bare domain answers with a 308 redirect that the PowerShell built into Windows cannot follow
const HOST = SITE.replace("//isleapp.site", "//www.isleapp.site");
const COMMANDS: [Sys, string, string, string][] = [
  ["mac", "Mac", `curl -fsSL ${HOST}/install.sh | sh`, `${HOST}/install.sh`],
  ["win", "Windows", `irm ${HOST}/install.ps1 | iex`, `${HOST}/install.ps1`],
  ["linux", "Linux", `curl -fsSL ${HOST}/install.sh | sh`, `${HOST}/install.sh`],
];

function useCommand() {
  const [os, setOs] = useState<Sys>("mac");
  const [copied, setCopied] = useState(false);
  useEffect(() => { const d = detect(); setOs(d === "win" ? "win" : d === "linux" ? "linux" : "mac"); }, []);
  const [, , cmd, how] = COMMANDS.find((c) => c[0] === os)!;
  const copy = () => navigator.clipboard.writeText(cmd).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {});
  return { os, setOs, copied, setCopied, cmd, how, copy };
}

const FILES: Record<Sys, { ask: string; steps: [string, ReactNode][] }> = {
  mac: { ask: "Open Terminal, paste, press Return. No warning, no dragging.", steps: [
    ["Drag it across", <>Open the file you downloaded and drag Isle onto Applications.</>],
    ["Let it in", <>macOS stops it the first time. Open System Settings, Privacy &amp; Security, and press <b>Open Anyway</b>. Once is enough.</>],
    ["Point at the notch", <>Isle has no window and no Dock icon. Point at the top of your screen and it opens.</>]] },
  win: { ask: "Open PowerShell from the Start menu, paste, press Enter.", steps: [
    ["Run the file", <>Open the installer you downloaded. It is done in a few seconds.</>],
    ["Let it in", <>If Windows warns you, choose <b>More info</b>, then <b>Run anyway</b>.</>],
    ["Point at the top", <>A small black capsule floats at the top of your screen. Point at it and it opens.</>]] },
  linux: { ask: "Open a terminal, paste, press Enter.", steps: [
    ["Allow it to run", <>In a terminal: <code>chmod +x Isle*.AppImage</code></>],
    ["Open it", <>Start the file. If nothing opens, install <code>libfuse2</code> and try again.</>],
    ["Point at the top", <>A small black capsule floats at the top of your screen. Point at it and it opens.</>]] },
};

/** What you will see after pressing Download, on the system you picked. A drawing; the Mac one uses the installer's own picture. */
export function Installer({ os }: { os: Sys }) {
  if (os === "mac") return (
    <div className="mw" key="mac"><div className="mw-bar"><i /><i /><i /><span>Isle</span></div>
      <div className="mw-in"><img src="/assets/installer.webp" width={760} height={480} alt="The Mac installer window: drag Isle to Applications" />
        <span className="mw-app"><img src="/assets/icon-256.webp" width={128} height={128} alt="" />Isle</span>
        <span className="mw-dir"><svg viewBox="0 0 128 128" aria-hidden="true"><path d="M8 34a10 10 0 0 1 10-10h28a10 10 0 0 1 7 3l8 8h49a10 10 0 0 1 10 10v54a10 10 0 0 1-10 10H18a10 10 0 0 1-10-10z" fill="#4fb0ea" /><path d="M8 48h112v51a10 10 0 0 1-10 10H18a10 10 0 0 1-10-10z" fill="#7cccf6" /><path d="M64 60 47 92M64 60l17 32M52 83h24" fill="none" stroke="#3a97d3" strokeWidth="6" strokeLinecap="round" /></svg>Applications</span><Pointer className="in" /></div></div>);
  if (os === "win") return (
    <div className="ww" key="win"><div className="ww-bar"><img src="/assets/icon-256.webp" width={18} height={18} alt="" />Isle Setup<span aria-hidden="true">&#x2013;&ensp;&#x25A1;&ensp;&#x2715;</span></div>
      <div className="ww-in"><img src="/assets/icon-256.webp" width={96} height={96} alt="" /><div><h3>Installing Isle</h3><p>This takes a few seconds.</p><div className="ww-load"><i /></div></div></div></div>);
  return (
    <div className="lw" key="linux"><div className="mw-bar"><i /><i /><i /><span>Terminal</span></div>
      <pre><b>$</b> chmod +x Isle.AppImage{"\n"}<b>$</b> ./Isle.AppImage{"\n"}<em>Point at the top of your screen.</em></pre></div>);
}

/** The top of the download page: pick a system, press one button, and see what comes next. */
export function GetIt() {
  const { os, setOs, copied, setCopied, cmd, how, copy } = useCommand(), { macClicked } = useSite(), r = useRelease(), f = FILES[os];
  const link = (p: Platform) => (r && r.url[p] ? { href: r.url[p], download: true, onClick: macClicked } : { href: RELEASES, target: "_blank", rel: "noopener noreferrer" });
  const name = COMMANDS.find((c) => c[0] === os)![1];
  return (
    <>
      <div className="pills" role="tablist" aria-label="Your system">{COMMANDS.map(([k, n]) => <button key={k} role="tab" type="button" aria-selected={os === k} onClick={() => { setOs(k); setCopied(false); }}><i className="bi">{k === "mac" ? icons.mac : k === "win" ? icons.win : icons.lin}</i>{n}</button>)}</div>
      <div className="gi-get"><a className="btn big" {...link(os)}><i className="bi">{icons.down}</i>Download for {name}</a>
          <p>{r && r.size[os] ? `${mb(r.size[os])}, version ${r.version}. ` : ""}{os === "mac" ? <>For Apple silicon. <a {...link("mac-intel")}>On an Intel Mac?</a></> : os === "win" ? "For Windows 10 and 11." : "An AppImage, for most distributions."}</p></div>
      <div className="gi"><Harbour rock={0.88} sun={0.12} boat={0.2} hour={os === "mac" ? 18.9 : os === "win" ? 11 : 21.5} words key={os} />
        <Installer os={os} />
      </div>
      <ol className="gi-steps">{f.steps.map(([t, p], k) => <li key={os + t}><b>{k + 1}</b><h3>{t}</h3><p>{p}</p></li>)}</ol>
      <section className="qi" aria-labelledby="qi-h">
        <div><h2 id="qi-h">Or one line.</h2><p>{f.ask}</p></div>
        <div className="qi-cmd"><code>{cmd}</code><Button size="sm" onClick={copy}>{copied ? "Copied" : "Copy"}</Button></div>
        <p className="qi-how">Run it again any time to update. <a href={how} target="_blank" rel="noopener noreferrer">Read the script first.</a></p>
      </section>
    </>
  );
}

/** One row per system; the visitor's own system comes first and is marked. */
export function Platforms() {
  const r = useRelease();
  const [me, setMe] = useState<Platform>("mac");
  useEffect(() => setMe(detect()), []);
  const rows = [...ROWS].sort((a, b) => Number(b[0] === me) - Number(a[0] === me));
  return (
    <div className="ports">
      {rows.map(([p, name, note, icon, id]) => {
        const url = r ? r.url[p] : undefined;
        return (
          <div className={`port rv in${p === me ? " me" : ""}`} id={id} key={p}><span className="pi2">{icon}</span>
            <div><h3>{name}{p === me ? <em className="you">Your system</em> : null}</h3><p>{note}{r && r.url[p] ? ` ${mb(r.size[p])}, version ${r.version}.` : ""}</p></div>
            <Button asChild size="sm" variant={p === me ? "default" : "ghost"}><a href={url ?? RELEASES} {...(url ? { download: true } : { target: "_blank", rel: "noopener noreferrer" })}>Download</a></Button></div>
        );
      })}
      <div className="port rv in"><span className="pi2">{icons.code}</span><div><h3>Source</h3><p>Read it, build it, or open an issue.</p></div><Button asChild variant="ghost" size="sm"><a href={GH} target="_blank" rel="noopener noreferrer">GitHub</a></Button></div>
    </div>
  );
}
