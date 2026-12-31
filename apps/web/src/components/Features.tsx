import { Harbour } from "./Harbour";

/** More of it, each with a real picture of the app (public/assets/isle, taken from the demo build), and the rest by name. */
const CARDS: { pic: string; w: number; h: number; tint?: string; alt: string; title: string; text: string }[] = [
  { pic: "capsule", w: 1140, h: 640, tint: "day", alt: "Isle as a floating capsule on a screen without a notch", title: "No notch? Then it is a capsule.", text: "On a Mac with a notch it grows out of it. On any other screen, on Windows and on Linux, it floats at the top as a small black capsule." },
  { pic: "theme-harbour", w: 1112, h: 370, alt: "The music player in the Harbour theme, with a little boat on the progress bar", title: "Make it yours", text: "Nine themes, and any widget on any screen. This is Harbour, where a boat sails along with the song." },
  { pic: "day", w: 1184, h: 406, tint: "morning", alt: "A list with a design review and a Join button, a reminder to call Sam, and lunch with Maya", title: "Your day in one line", text: "Meetings you can join, reminders and to-dos, in the order they come." },
  { pic: "rules", w: 1184, h: 406, tint: "evening", alt: "Two rules, each with a switch", title: "Rules in plain words", text: "Say what should happen when your battery is low or it is nine o’clock. Isle does it every time." },
];
const MORE = ["Lyrics", "Deep work", "Notes", "Voice memos", "Weather", "Currency", "Keep awake", "Teleprompter", "Camera and mic check", "Colour picker", "Battery and memory", "Volume", "Metronome and tuner", "Send to phone", "Pretty screenshots", "File conversion", "Chess, 2048 and Wordle"];

export function Features() {
  return (
    <section><div className="wrap">
      <div className="head"><h2>It fits in, wherever you work.</h2></div>
      <ul className="cards">{CARDS.map((t) => (
        <li key={t.pic}><div className={`card-pic${t.h < 400 || t.h > 600 ? " tall" : ""}`} style={{ background: `var(--${t.tint ?? "deep"})` }}>{!t.tint && <Harbour rock={0.84} sun={0.16} boat={0.36} hour={12} />}<img src={`/assets/isle/${t.pic}.webp`} width={t.w} height={t.h} alt={t.alt} loading="lazy" decoding="async" /></div><h3>{t.title}</h3><p>{t.text}</p></li>))}</ul>
      <div className="more"><h3>Also in there</h3><ul>{MORE.map((m) => <li key={m}>{m}</li>)}</ul></div>
    </div></section>
  );
}
