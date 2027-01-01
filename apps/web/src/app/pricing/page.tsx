import type { Metadata } from "next";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled } from "@/components/Bits";
import { SplitButton } from "@/components/Site";

export const metadata: Metadata = { title: "Pricing: Isle is free", description: "Isle is free and open source. Every feature, no account.", alternates: { canonical: "/pricing/" }, openGraph: { title: "Pricing: Isle is free", description: "Isle is free and open source. Every feature, no account.", url: "/pricing/" } };

export default function Pricing() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="phead"><h1>Free. All of it.</h1><p>Isle is open source. No trial, no tiers, no account.</p><SplitButton /></header>
        <section><Ruled items={[["On the island", "Clipboard history, timers and alarms, AI agent status, a file shelf, and Allow or Deny for your coding agents."], ["Make it yours", "Nine themes, reorderable pages, your own shortcut, width, speed and typeface."], ["What you get", "Every feature, the source on GitHub and free updates."], ["What you don't", "No trial, no tiers, no account, no locked pages."]]} /></section>
        <section><div className="head"><h2>Small print.</h2></div><Faq items={[["Is anything locked?", "No. Every feature is in the free build."], ["Will it stay free?", "The source is open under its licence, so the version you have stays yours."], ["Do I need an account?", "No. There is nothing to sign in to."]]} /></section>
      </div></main>
      <Footer coffee />
    </>
  );
}
