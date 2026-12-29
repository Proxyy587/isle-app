/** What is in it: six real pictures of the app (public/assets/isle, taken from the demo build), and the rest by name. */
const TILES: { pic: string; tint: string; h: number; alt: string; title: string; text: string }[] = [
  { pic: "day", tint: "day", h: 203, alt: "A list with a design review and a Join button, a reminder to call Sam, and lunch with Maya", title: "Your day in one line", text: "Meetings you can join, reminders and to-dos, in the order they come. A short brief when you start in the morning." },
  { pic: "rules", tint: "evening", h: 203, alt: "Two rules, each with a switch", title: "Rules in plain words", text: "Say what should happen when your battery is low, your headphones connect or it is nine o’clock. Isle does it every time." },
  { pic: "agents", tint: "night", h: 372, alt: "Claude Code asks to run a command, with Allow and Deny. Codex is at work below it", title: "Your coding agents", text: "See what Claude Code, Codex and others are doing, and press Allow or Deny without leaving your work." },
  { pic: "clipboard", tint: "morning", h: 246, alt: "Copied links, text and pictures with a search field", title: "Everything you copied", text: "Text, links and pictures, ready to search. One shortcut pastes the copy that belongs in the field you are in." },
  { pic: "shelf", tint: "leaf", h: 219, alt: "Three files on the shelf", title: "A shelf for files", text: "Drop files on the notch and pick them up where you need them, or send them to your phone over your own network." },
  { pic: "look", tint: "mist", h: 181, alt: "The music player in the Harbour theme, with a little boat on the progress bar", title: "Make it yours", text: "Nine themes, and any widget on any screen. This is Harbour, where a boat sails along with the song." },
];
const MORE = ["Timer, stopwatch and alarm", "Deep work", "Notes", "Voice memos", "Dictation", "Weather", "Lyrics", "Currency", "Keep awake", "Teleprompter", "Camera and mic check", "Colour picker", "Disk clean-up", "Battery and memory", "Volume", "Metronome and tuner", "Chess, 2048 and Wordle"];

export function Features() {
  return (
    <section id="features"><div className="wrap">
      <div className="head"><h2>One place for the small things.</h2><p>Hover the notch and it is there. Move away and it is gone.</p></div>
      <ul className="tiles">{TILES.map((t) => (
        <li key={t.pic} style={{ background: `var(--${t.tint})` }}><img src={`/assets/isle/${t.pic}.webp`} width={592} height={t.h} alt={t.alt} loading="lazy" decoding="async" /><div><h3>{t.title}</h3><p>{t.text}</p></div></li>))}</ul>
      <div className="more"><h3>Also in there</h3><ul>{MORE.map((m) => <li key={m}>{m}</li>)}</ul></div>
    </div></section>
  );
}
