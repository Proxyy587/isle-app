import { about } from "@/lib/seo";
import { Footer, Nav } from "@/components/Chrome";
import { DOWNLOADS } from "@/lib/config";
import { longDate, spans, type Release } from "@/lib/changelog";
import { loadChangelog } from "@/lib/changelog-file";

export const metadata = about({ title: "What is new in Isle", text: "Every release of Isle in plain words, newest first: new features, fixes and what got faster.", path: "/changelog/", pic: "changelog", alt: "The Isle island at night looking up at a shooting star, with the words: what is new" });

function Text({ s }: { s: string }) {
  return <>{spans(s).map((x, i) => x.t === "b" ? <strong key={i}>{x.v}</strong> : x.t === "code" ? <code key={i}>{x.v}</code> : <span key={i}>{x.v}</span>)}</>;
}

function Rel({ r }: { r: Release }) {
  return (
    <article className="cl-rel" id={r.id} aria-labelledby={`${r.id}-h`}>
      <header>
        <h2 id={`${r.id}-h`}><a href={`#${r.id}`}>{r.unreleased ? "Unreleased" : `Version ${r.name}`}</a></h2>
        {r.date ? <time dateTime={r.date}>{longDate(r.date)}</time> : <span className="cl-tag">Next release</span>}
      </header>
      {r.groups.map((g) => (
        <div key={g.title} className="cl-grp">
          <h3>{g.title}</h3>
          <ul>{g.entries.map((e, i) => <li key={i}>{e.area ? <b className="cl-area">{e.area}</b> : null}<span><Text s={e.text.charAt(0).toUpperCase() + e.text.slice(1)} /></span></li>)}</ul>
        </div>
      ))}
    </article>
  );
}

export default function Changelog() {
  const rels = loadChangelog();
  return (
    <>
      <Nav current="Changelog" />
      <main id="top"><div className="wrap cl">
        <header className="phead"><h1>Changelog</h1><p>What changed in Isle, newest first. Written for people who use it.</p></header>
        <div className="cl-body">
          <nav className="cl-toc" aria-label="Releases"><ul>{rels.map((r) => <li key={r.id}><a href={`#${r.id}`}>{r.unreleased ? "Unreleased" : r.name}</a></li>)}</ul></nav>
          <div className="cl-list">
            {rels.length ? rels.map((r) => <Rel key={r.id} r={r} />) : <p className="lead">No releases are listed yet. See <a href={`${DOWNLOADS}/releases`} target="_blank" rel="noopener noreferrer">GitHub releases</a>.</p>}
          </div>
        </div>
      </div></main>
      <Footer />
    </>
  );
}
