import { redirect } from "next/navigation";
import { signedIn } from "@/lib/auth";
import { dashboard, RANGES, type Day, type Range, type Row } from "@/lib/queries";
import { platformOf, releases } from "@/lib/github";

export const dynamic = "force-dynamic";

const nf = new Intl.NumberFormat("en-US");
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const country = (c: string) => { try { return c.length === 2 ? regions.of(c) ?? c : c; } catch { return c; } };
const PLAT: Record<string, string> = { mac: "macOS, Apple silicon", "mac-intel": "macOS, Intel", win: "Windows", linux: "Linux", other: "Other" };

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev) return <small className="d">{cur ? "new" : ""}</small>;
  const p = Math.round(((cur - prev) / prev) * 100);
  return <small className={`d ${p >= 0 ? "up" : "down"}`}>{p >= 0 ? "+" : ""}{p}% vs before</small>;
}

function Kpi({ label, value, cur, prev }: { label: string; value: string; cur: number; prev: number }) {
  return <div className="kpi"><span>{label}</span><b>{value}</b><Delta cur={cur} prev={prev} /></div>;
}

/** Bars for views, a line for visitors, dots for downloads. Hand-drawn SVG: no chart library. */
function Chart({ data }: { data: Day[] }) {
  const W = 900, H = 220, pad = 28, n = Math.max(data.length, 1);
  const max = Math.max(1, ...data.map((d) => d.views));
  const tick = (t: number) => (max <= 2 ? t * max : Math.round(max * t));
  const bw = (W - pad * 2) / n, x = (i: number) => pad + i * bw + bw / 2, y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.visitors).toFixed(1)}`).join("");
  const every = Math.ceil(n / 8);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Views, visitors and downloads over time" className="chart">
      {(max <= 2 ? [0, 1] : [0, 0.5, 1]).map((t) => <g key={t}><line x1={pad} x2={W - pad} y1={y(tick(t))} y2={y(tick(t))} className="grid" /><text x={pad - 6} y={y(tick(t)) + 4} className="axis" textAnchor="end">{tick(t)}</text></g>)}
      {data.map((d, i) => <g key={d.day}><rect x={x(i) - Math.max(bw * 0.36, 1)} y={y(d.views)} width={Math.max(bw * 0.72, 2)} height={H - pad - y(d.views)} rx="3" className="bar"><title>{`${d.day}: ${d.views} views, ${d.visitors} visitors, ${d.downloads} downloads`}</title></rect>
        {d.downloads ? <circle cx={x(i)} cy={y(d.views) - 8} r="4" className="dot" /> : null}
        {i % every === 0 ? <text x={x(i)} y={H - 8} className="axis" textAnchor="middle">{d.day.slice(5)}</text> : null}</g>)}
      {data.some((d) => d.visitors) ? <path d={line} className="line" /> : null}
    </svg>
  );
}

function Table({ title, rows, fmt = (s: string) => s }: { title: string; rows: Row[]; fmt?: (s: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className="card"><h2>{title}</h2>
      {rows.length ? <ul>{rows.map((r) => <li key={r.label}><i style={{ width: `${(r.n / max) * 100}%` }} /><span>{fmt(r.label)}</span><b>{nf.format(r.n)}</b></li>)}</ul> : <p className="none">Nothing yet.</p>}
    </section>
  );
}

const ago = (ts: number) => { const s = Math.max(1, Math.round((Date.now() - ts) / 1000)); return s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)}m` : s < 129600 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`; };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  if (!(await signedIn())) redirect("/login");
  const { range: r } = await searchParams;
  const range = (r && r in RANGES ? r : "7") as Range;
  const [d, rel] = await Promise.all([dashboard(range), releases()]);
  const total = (s: string) => rel.reduce((a, x) => a + x.assets.filter((y) => !/\.(sig|json|txt)$/.test(y.name)).reduce((b, y) => b + (s === "all" || platformOf(y.name) === s ? y.downloads : 0), 0), 0);
  const conv = d.cur.visitors ? Math.min(100, (d.cur.downloaders / d.cur.visitors) * 100).toFixed(1) + "%" : "0%";
  return (
    <main className="dash">
      <header>
        <h1>Isle stats</h1>
        <nav aria-label="Range">{(Object.keys(RANGES) as Range[]).map((k) => <a key={k} href={`/?range=${k}`} aria-current={k === range ? "true" : undefined}>{RANGES[k]}</a>)}</nav>
        <form method="post" action="/api/logout"><button className="ghost" type="submit">Sign out</button></form>
      </header>

      <h2 className="sub">People on the site <small>{RANGES[range]}</small></h2>
      <div className="kpis">
        <Kpi label="Unique visitors" value={nf.format(d.cur.visitors)} cur={d.cur.visitors} prev={d.prev.visitors} />
        <Kpi label="Page views" value={nf.format(d.cur.views)} cur={d.cur.views} prev={d.prev.views} />
        <Kpi label="Unique downloaders" value={nf.format(d.cur.downloaders)} cur={d.cur.downloaders} prev={d.prev.downloaders} />
        <Kpi label="Download clicks" value={nf.format(d.cur.downloads)} cur={d.cur.downloads} prev={d.prev.downloads} />
        <div className="kpi"><span>Visitors who download</span><b>{conv}</b><small className="d">{nf.format(d.cur.downloaders)} of {nf.format(d.cur.visitors)} visitors</small></div>
      </div>

      <h2 className="sub">Downloaded so far <small>all time</small></h2>
      <div className="kpis">
        <div className="kpi"><span>Downloaders, all time</span><b>{nf.format(d.everDl)}</b><small className="d">one per person per day</small></div>
        <div className="kpi"><span>GitHub downloads, all time</span><b>{nf.format(total("all"))}</b><small className="d">every release file, incl. updates</small></div>
      </div>

      <h2 className="sub">People using the app <small>only those who turned on Share anonymous usage</small></h2>
      <div className="kpis">
        <div className="kpi"><span>Installs counted</span><b>{nf.format(d.app.total)}</b><small className="d">{nf.format(d.app.fresh)} new in this range</small></div>
        <div className="kpi"><span>Active today</span><b>{nf.format(d.app.d1)}</b><small className="d">last 24 hours</small></div>
        <div className="kpi"><span>Active this week</span><b>{nf.format(d.app.d7)}</b><small className="d">last 7 days</small></div>
        <div className="kpi"><span>Active this month</span><b>{nf.format(d.app.d30)}</b><small className="d">last 30 days</small></div>
      </div>
      <div className="grid">
        <Table title="App versions" rows={d.app.versions} />
        <Table title="App systems" rows={d.app.systems} />
        <Table title="App users by country" rows={d.app.countries} fmt={(s) => (s === "(none)" ? "Unknown" : country(s))} />
      </div>

      <section className="card wide"><h2>Over time <small>bars: views · line: visitors · dot: a download happened</small></h2><Chart data={d.chart} /></section>

      <div className="grid">
        <Table title="Top pages" rows={d.pages} />
        <Table title="Referrers" rows={d.refs} fmt={(s) => (s === "(none)" ? "Direct or unknown" : s)} />
        <Table title="Countries" rows={d.countries} fmt={(s) => (s === "(none)" ? "Unknown" : country(s))} />
        <Table title="Download clicks by system" rows={d.dlPlat} fmt={(s) => PLAT[s] ?? s} />
        <Table title="Where downloads were clicked" rows={d.dlPages} />
        <Table title="Browsers" rows={d.browsers} />
        <Table title="Operating systems" rows={d.systems} />
        <Table title="Devices" rows={d.devices} />
      </div>

      <section className="card wide"><h2>GitHub release downloads <small>counted by GitHub, includes direct links and updater downloads</small></h2>
        {rel.length ? <table><thead><tr><th>Release</th><th>File</th><th className="r">Downloads</th></tr></thead><tbody>
          {rel.flatMap((x) => x.assets.filter((a) => !/\.(sig|json|txt)$/.test(a.name)).map((a) => <tr key={x.tag + a.name}><td>{x.tag}</td><td>{a.name}</td><td className="r">{nf.format(a.downloads)}</td></tr>))}
        </tbody></table> : <p className="none">Could not reach GitHub, or there are no releases yet.</p>}
      </section>

      <section className="card wide"><h2>Latest activity</h2>
        {d.recent.length ? <ul className="feed">{d.recent.map((e) => <li key={e.ts + e.type}><span className={`tag ${e.type}`}>{e.type === "download" ? "Download" : "View"}</span><b>{e.type === "download" ? PLAT[e.platform] ?? e.platform : e.path}</b><span>{[e.country && country(e.country), e.os, e.browser].filter(Boolean).join(" · ")}</span><time>{ago(e.ts)} ago</time></li>)}</ul> : <p className="none">No events yet. Open the site with the tracker installed.</p>}
      </section>
      <p className="foot">Times are UTC. Visitors are counted per day: the id changes every day and no address is stored.</p>
    </main>
  );
}
