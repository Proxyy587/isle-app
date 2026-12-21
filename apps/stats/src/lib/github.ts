const repo = () => process.env.GITHUB_REPO || "Proxyy587/isle-app";

export interface Asset { name: string; downloads: number; size: number; url: string }
export interface Release { tag: string; published: string; assets: Asset[] }

/** All releases with their per-file download counts, from GitHub. Cached for ten minutes. */
export async function releases(): Promise<Release[]> {
  try {
    const r = await fetch(`https://api.github.com/repos/${repo()}/releases?per_page=30`, { headers: { accept: "application/vnd.github+json" }, next: { revalidate: 600 } });
    if (!r.ok) return [];
    const j = (await r.json()) as { tag_name: string; published_at: string; assets: { name: string; download_count: number; size: number; browser_download_url: string }[] }[];
    return j.map((x) => ({ tag: x.tag_name, published: x.published_at, assets: x.assets.map((a) => ({ name: a.name, downloads: a.download_count, size: a.size, url: a.browser_download_url })) }));
  } catch { return []; }
}

export const PLATFORMS = { mac: /aarch64\.dmg$/i, "mac-intel": /(x64|x86_64)\.dmg$/i, win: /(setup\.exe|\.msi)$/i, linux: /\.AppImage$/i } as const;
export type PlatformId = keyof typeof PLATFORMS;
export const isPlatform = (s: string): s is PlatformId => s in PLATFORMS;

export const platformOf = (file: string): PlatformId | "other" => (Object.keys(PLATFORMS) as PlatformId[]).find((p) => PLATFORMS[p].test(file)) ?? "other";

/** The newest release's file for a platform. Falls back to the releases page. */
export async function latestFor(p: PlatformId): Promise<{ url: string; version: string }> {
  const rs = await releases();
  const a = rs[0]?.assets.find((x) => PLATFORMS[p].test(x.name));
  return a ? { url: a.url, version: rs[0].tag.replace(/^v/, "") } : { url: `https://github.com/${repo()}/releases/latest`, version: "" };
}
