import Link from "next/link";

const MORE: [string, string][] = [
  ["Copied and dropped", "Everything you copy is searchable, and files wait on a shelf until you need them. Copies from password managers are never saved."],
  ["Coding agents", "When Claude Code or Codex needs permission, press Allow or Deny in the notch and stay in your editor."],
  ["17 small tools", "Timers, tasks, notes, a colour picker, a prompter, keep awake and more. One search finds them all."],
  ["Nine looks", "This page wears Harbour, which follows the time of day. Five ready-made packs set up everything else."],
];
/** What else it does, in words. The real thing is right above. */
export function Features() {
  return (
    <section id="features"><div className="wrap">
      <div className="head"><h2>And the rest of your day.</h2></div>
      <div className="more">{MORE.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}</div>
      <p className="under">What you copy, drop and write stays on your computer. Voice reaches an AI model only after you pick one. <Link href="/privacy">See everything Isle can send</Link>.</p>
    </div></section>
  );
}
