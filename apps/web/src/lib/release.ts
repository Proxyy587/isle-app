"use client";
import { useEffect, useState } from "react";
import { DOWNLOADS, STATS } from "./config";

/** Installer files of the newest GitHub release, picked by file type so the site never has to know a version number. */
export type Platform = "mac" | "mac-intel" | "win" | "linux";
export interface Release { version: string; size: Partial<Record<Platform, number>>; url: Partial<Record<Platform, string>>; extra: { winMsi?: string; deb?: string } }

export const RELEASES = `${DOWNLOADS}/releases/latest`;
const API = `https://api.github.com/repos/${DOWNLOADS.split("github.com/")[1]}/releases/latest`;
const KEY = "isle.release.2";

type Asset = { name: string; browser_download_url: string; size: number };
export function pick(tag: string, assets: Asset[]): Release {
  const find = (re: RegExp) => assets.find((a) => re.test(a.name) && !/\.sig$/.test(a.name));
  const out: Release = { version: tag.replace(/^v/, ""), url: {}, size: {}, extra: {} };
  const set = (p: Platform, a?: Asset) => { if (a) { out.url[p] = STATS ? `${STATS}/dl/${p}` : a.browser_download_url; out.size[p] = a.size; } };
  set("mac", find(/(aarch64|arm64).*\.dmg$/i));
  set("mac-intel", find(/(x64|x86_64|amd64).*\.dmg$/i));
  set("win", find(/setup\.exe$/i) ?? find(/\.exe$/i));
  set("linux", find(/\.AppImage$/i));
  out.extra = { winMsi: find(/\.msi$/i)?.browser_download_url, deb: find(/\.deb$/i)?.browser_download_url };
  return out;
}

/** Which installer fits this visitor. Defaults to Mac (Apple silicon). */
export function detect(): Platform {
  if (typeof navigator === "undefined") return "mac";
  const s = `${navigator.userAgent} ${navigator.platform}`;
  if (/Win/i.test(s)) return "win";
  if (/Linux|X11/i.test(s) && !/Android/i.test(s)) return "linux";
  return "mac";
}

export const LABEL: Record<Platform, string> = { mac: "Mac", "mac-intel": "Mac (Intel)", win: "Windows", linux: "Linux" };

/** One question to GitHub for the whole page, however many buttons want the answer. */
let asked: Promise<Release | false> | undefined;
const ask = () => fetch(API, { headers: { Accept: "application/vnd.github+json" } })
  .then((x) => (x.ok ? x.json() : Promise.reject(new Error(String(x.status)))))
  .then((j: { tag_name: string; assets: Asset[] }) => {
    const rel = pick(j.tag_name, j.assets ?? []);
    try { sessionStorage.setItem(KEY, JSON.stringify(rel)); } catch {}
    return rel;
  })
  .catch((): false => { asked = undefined; return false; });

/** null until known; `false` when there is no release yet or GitHub could not be reached (links then go to the releases page). */
export function useRelease(): Release | null | false {
  const [r, setR] = useState<Release | null | false>(null);
  useEffect(() => {
    try { const c = sessionStorage.getItem(KEY); if (c) { setR(JSON.parse(c) as Release); return; } } catch {}
    let live = true;
    void (asked ??= ask()).then((x) => { if (live) setR(x); });
    return () => { live = false; };
  }, []);
  return r;
}

export const mb = (n?: number) => (n ? `${(n / 1048576).toFixed(1)} MB` : "");
