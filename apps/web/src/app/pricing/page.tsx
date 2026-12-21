import type { Metadata } from "next";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled, Ticket } from "@/components/Bits";

export const metadata: Metadata = { title: "Pricing: Isle is free", description: "Isle is free and open source. Every feature, no account.", alternates: { canonical: "/pricing/" }, openGraph: { title: "Pricing: Isle is free", description: "Isle is free and open source. Every feature, no account.", url: "/pricing/" } };

export default function Pricing() {
  return (
    <>
      <Nav current="Free" />
      <main id="top"><div className="wrap">
        <header className="hero2"><h1 style={{ maxWidth: "10ch" }}>No fare.</h1><p className="lead">Isle is open source. No trial, no tiers, no account.</p></header>
        <Ticket kick="Boarding pass · One way" title={<>Dock to notch.<br />Free forever.</>} route={[["From", "Your Dock"], ["To", "Your notch"], ["Class", "Open source"]]} fare="$0" />
        <Ruled items={[["On the island", "Clipboard history, timers and alarms, AI agent status, a file shelf, and Allow or Deny for your coding agents."], ["Make it yours", "Eight themes, reorderable pages, your own shortcut, width, speed and typeface."], ["What you get", "Every feature, no account, source on GitHub and free updates."], ["What you don't", "No trial, no tiers, no analytics, no locked pages."]]} />
        <div className="faqp rv" style={{ marginTop: "var(--s6)" }}><h2>Small print.</h2><div><Faq items={[["Is anything locked?", "No. Every feature is in the free build."], ["Will it stay free?", "The source is open under its licence, so the version you have stays yours."], ["Do I need an account?", "No. There is nothing to sign in to."]]} /></div></div>
      </div></main>
      <Footer coffee />
    </>
  );
}
