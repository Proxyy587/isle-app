import type { CSSProperties } from "react";

const ROPES: [string, string, string?][][] = [
  [["Spotify", "#3ddc84"], ["Apple Music", "#ff5a5f"], ["Google Meet", "#ffd23f"], ["Zoom", "#2f86ff", "#fff"]],
  [["Teams", "#7b61ff", "#fff"], ["Claude Code", "#ff9a3d"], ["Codex", "#5fdcf0"], ["Gemini CLI", "#ff8fc0"]],
];
/** What Isle gets along with, strung up like the flags of a boat in harbour. */
export function Flags() {
  return <section><div className="wrap"><div className="two"><h2>it knows your apps already.</h2><p>the song that is on, the next call, the agent that is still working: Isle shows them as they happen.</p></div></div>
    <div className="flags"><div className="ropes">{ROPES.map((r, n) => <ul className="rope" key={n}><svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 100 100 0" vectorEffect="non-scaling-stroke" /></svg>
      {r.map(([name, a, on], i) => <li key={name} className="flag" style={{ "--k": (i + 0.5) / r.length, "--a": a, "--on": on } as CSSProperties}>{name}</li>)}</ul>)}</div></div></section>;
}

const STEPS: [string, string, string, string][] = [
  ["bring it ashore", "download Isle and open it. there is no account to make.", "crate", "#ffe08a"],
  ["point at the notch", "it opens when you come near, and closes when you leave.", "screen", "#b9e8ff"],
  ["say something", "hold the voice key and ask for a song, a timer or a file.", "words", "#ff9d8a"],
];
/** From nothing to talking to it. */
export function Start() {
  return <section><div className="wrap"><div className="two"><h2>three steps to shore.</h2><p>from the download to the first hello.</p></div>
    <ol className="start">{STEPS.map(([h, p, img, a], i) => <li key={h} style={{ "--a": a } as CSSProperties}><b aria-hidden="true">{i + 1}</b><h3>{h}</h3><p>{p}</p><img src={`/assets/land/${img}.png`} width={22} height={15} alt="" /></li>)}</ol></div></section>;
}
