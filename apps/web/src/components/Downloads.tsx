"use client";
import { useEffect, useState, type ReactNode } from "react";
import { RELEASES, detect, mb, useRelease, type Platform } from "@/lib/release";
import { icons } from "./Icons";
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
  ["mac", "macOS", `curl -fsSL ${HOST}/install.sh | sh`, "Open Terminal (press Command Space and type Terminal), paste, press Return."],
  ["win", "Windows", `irm ${HOST}/install.ps1 | iex`, "Open PowerShell from the Start menu, paste, press Enter."],
  ["linux", "Linux", `curl -fsSL ${HOST}/install.sh | sh`, "Open a terminal, paste, press Enter."],
];

function useCommand() {
  const [os, setOs] = useState<Sys>("mac");
  const [copied, setCopied] = useState(false);
  useEffect(() => { const d = detect(); setOs(d === "win" ? "win" : d === "linux" ? "linux" : "mac"); }, []);
  const [, , cmd, how] = COMMANDS.find((c) => c[0] === os)!;
  const copy = () => navigator.clipboard.writeText(cmd).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {});
  return { os, setOs, copied, setCopied, cmd, how, copy };
}

/** Just the command for this visitor's system, click to copy. */
export function InstallLine() {
  const { cmd, copy, copied } = useCommand();
  return <button type="button" className="iline" onClick={copy} aria-label={`Copy the install command: ${cmd}`}><code>{cmd}</code><span className="bi">{copied ? icons.check : icons.copy}</span><span className="sr" role="status">{copied ? "Copied" : ""}</span></button>;
}

/** The easiest way in: one command, and no "unverified app" warning, because the file does not come through a browser. */
export function QuickInstall() {
  const { os, setOs, copied, setCopied, cmd, how, copy } = useCommand();
  return (
    <section className="qi" aria-labelledby="qi-h">
      <h2 id="qi-h">Install with one line.</h2>
      <p>Skips the security warnings. Run it again any time to update.</p>
      <div className="qi-tabs" role="tablist" aria-label="Your system">{COMMANDS.map(([k, name]) => <button key={k} role="tab" type="button" aria-selected={os === k} onClick={() => { setOs(k); setCopied(false); }}>{name}</button>)}</div>
      <div className="qi-cmd"><code>{cmd}</code><Button size="sm" onClick={copy}>{copied ? "Copied" : "Copy"}</Button></div>
      <p className="qi-how">{how} <a href={`${HOST}/install.${os === "win" ? "ps1" : "sh"}`} target="_blank" rel="noopener noreferrer">Read the script first.</a></p>
    </section>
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
