/** Where it lives and how it looks, each with a real picture of the app (public/assets/isle, taken from the demo build). */
const CARDS = [
  { pic: "capsule", w: 1140, h: 640, alt: "Isle as a floating capsule on a screen without a notch", title: "No notch? A capsule.", text: "On Windows, Linux and any other screen, Isle floats at the top as a small black capsule." },
  { pic: "theme-harbour", w: 1112, h: 370, alt: "The music player in the Harbour theme, with a little boat on the progress bar", title: "Make it yours", text: "Nine themes, and your own mix of widgets. In this one a boat sails along with the song." },
];

export function Features() {
  return (
    <section><div className="wrap">
      <div className="head"><h2>At home on every screen.</h2></div>
      <ul className="cards">{CARDS.map((t) => (
        <li key={t.pic}><div className="card-pic"><img src={`/assets/isle/${t.pic}.webp`} width={t.w} height={t.h} alt={t.alt} loading="lazy" decoding="async" /></div><h3>{t.title}</h3><p>{t.text}</p></li>))}</ul>
    </div></section>
  );
}
