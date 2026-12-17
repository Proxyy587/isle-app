// Local production builds use their own folder so they never clobber a running `next dev` (.next). On Vercel the default
// folders are used, so the static export lands in `out/` as the platform expects.
const separate = process.env.NODE_ENV === "production" && !process.env.VERCEL;
export default { output: "export", images: { unoptimized: true }, trailingSlash: true, ...(separate ? { distDir: ".next-build" } : {}) };
