"use client";
import { useState } from "react";
import { MARKS } from "@/lib/marks";
import { icons } from "./Icons";

/* Tools: every one, by name. Point at one, or search, to read what it does. */
const TOOLS: [string, string, string][] = [
  ["Timer", "Focus", "Timers, a stopwatch and alarms."], ["Keep awake", "Focus", "Stops your computer sleeping for as long as you say."], ["Prompter", "Focus", "Your script, right under the camera."], ["Ready check", "Focus", "Camera, mic and light, before a call."],
  ["Colour", "Make", "Pick one and copy it as hex, RGB or HSL."], ["Voice memo", "Make", "Record a thought and keep it on your computer."], ["Notepad", "Make", "Plain text, one click away."], ["Tasks", "Make", "A short list you can finish from the notch."],
  ["Transform", "Text", "Tidy JSON, decode a token, convert a date."], ["Generate", "Text", "A UUID, a password, a timestamp or filler."], ["Clipboard", "Text", "Everything you copied, searchable."],
  ["Now playing", "Music", "Play, skip and scrub. Lyrics if you want them."], ["Metronome", "Music", "30 to 300, with tap tempo."], ["Tuner", "Music", "The note you play, and how far off it is."],
  ["This Mac", "System", "Disk, battery, and live CPU and memory."], ["Agents", "System", "Who is running, who is waiting."], ["Shelf", "System", "Set files aside, then drag them out."],
];
export function Tools() {
  const [q, setQ] = useState("");
  const [on, setOn] = useState(9);
  const s = q.trim().toLowerCase();
  const hit = (k: number) => !s || TOOLS[k].join(" ").toLowerCase().includes(s);
  const hits = TOOLS.filter((_, k) => hit(k)).length;
  const shown = s && !hit(on) ? TOOLS.findIndex((_, k) => hit(k)) : on;
  return (
    <section id="tools"><div className="wrap tools">
      <div className="tools-say"><h2>{TOOLS.length} tools, one search.</h2>
        <label className="find"><span className="bi">{icons.search}</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try “password”" aria-label="Search tools" /></label>
        <p aria-live="polite">{shown < 0 ? "No tool does that yet." : <><b>{TOOLS[shown][0]}</b> {TOOLS[shown][2]}</>}</p>
        <span className="sr" role="status">{s ? `${hits} found` : ""}</span>
      </div>
      <ul className="names">{TOOLS.map(([n], k) => <li key={n}><button type="button" className={hit(k) ? "" : "miss"} aria-pressed={k === shown} onPointerEnter={() => setOn(k)} onFocus={() => setOn(k)} onClick={() => setOn(k)}>{n}</button></li>)}</ul>
    </div></section>
  );
}

/* Who decides: voice and agents, the same six promises the app keeps. */
export function Word() {
  return (
    <section id="word"><div className="wrap">
      <h2>You keep the last word.</h2>
      <dl className="word">
        <div><dt>It asks first</dt><dd>Sending, paying, deleting and quitting wait for your yes. Escape stops everything.</dd></div>
        <div><dt>Only a press can answer</dt><dd>Nothing written inside an agent’s request can approve it. It takes your click in the island.</dd></div>
        <div><dt>It fails safe</dt><dd>If Isle is closed or slow, Claude Code asks in the terminal, the way it always did.</dd></div>
        <div><dt>You add it yourself</dt><dd>One snippet, pasted by you into <code>~/.claude/settings.json</code>. Isle never edits your agent’s files.</dd></div>
        <div><dt>Use the AI you already have</dt><dd>Claude Code, Codex, Gemini or opencode, a model on your computer, or your own key. Quick commands need none.</dd></div>
        <div><dt>It types for you, too</dt><dd>Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>D</kbd> and your words appear wherever your cursor is.</dd></div>
      </dl>
      <div className="marks"><p>Isle also spots these agents while they run.</p><ul>{MARKS.slice(1).map((m) => <li key={m.id}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={m.d} fillRule={m.rule} /></svg>{m.name}</li>)}</ul></div>
    </div></section>
  );
}

/* Privacy, in line with /privacy: what stays, and the only things that can leave. */
const STAYS = ["Clipboard, shelf, notes and tasks", "Which agents are running, by process name only", "Every Allow and Deny"];
const LEAVES: [string, string, string][] = [
  ["Voice and AI models", "Your words and what is on screen go to the model you pick", "Off until you pick one"],
  ["Album covers", "For streamed Apple Music songs, title, artist and album go to Apple", "On, only for Apple Music"],
  ["Lyrics", "Song title, artist and length go to lrclib.net", "Off until you say yes"],
  ["Anonymous usage", "A random id, the version and your system, once a day", "Off until you turn it on"],
  ["Updates", "Asks GitHub for the newest version", "On, and you can turn it off"],
];
export function Privacy() {
  return (
    <section id="privacy"><div className="wrap">
      <div className="stays"><h2>What stays on the island.</h2><ul>{STAYS.map((x) => <li key={x}>{x}</li>)}</ul><p>No account and nothing to sign in to. <a href="/privacy">Read the full policy</a>.</p></div>
      <table className="leaves"><caption>What can leave, and when</caption><tbody>{LEAVES.map(([a, b, c]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td><td>{c}</td></tr>)}</tbody></table>
    </div></section>
  );
}
