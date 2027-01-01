import { about } from "@/lib/seo";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled } from "@/components/Bits";
import { SplitButton } from "@/components/Site";

export const metadata = about({ title: "Isle is free, all of it", text: "Every feature, with no account and nothing locked. What Isle costs, and what your own AI plan may cost.", path: "/pricing/", pic: "pricing", alt: "The Isle island with a price tag that says $0 hanging from its palm tree, with the words: free, all of it" });

export default function Pricing() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="phead"><h1>Free. All of it.</h1><p>No trial, no tiers, no account.</p><SplitButton /></header>
        <section><Ruled items={[["On the island", "Clipboard history, timers and alarms, AI agent status, a file shelf, and Allow or Deny for your coding agents."], ["Make it yours", "Nine themes, reorderable pages, your own shortcut, width, speed and typeface."], ["What you get", "Every feature, the source on GitHub and free updates."], ["What you don't", "No trial, no tiers, no account, no locked pages."]]} /></section>
        <section><div className="head"><h2>Small print.</h2></div><Faq items={[["Is anything locked?", "No. Every feature is in the free build."], ["Will it stay free?", "That is the plan. And the version you have keeps working, whatever happens."], ["Do I need an account?", "No. There is nothing to sign in to."]]} /></section>
      </div></main>
      <Footer coffee />
    </>
  );
}
