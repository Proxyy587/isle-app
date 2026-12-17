import type { Metadata } from "next";
import { COFFEE_URL, GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled, Ticket } from "@/components/Bits";
import { icons } from "@/components/Icons";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Pricing: Isle is free", description: "Isle is free and open source. Every feature, no account." };

export default function Pricing() {
  return (
    <>
      <Nav current="Free forever" />
      <main id="top"><div className="wrap">
        <header className="hero2"><h1 style={{ maxWidth: "10ch" }}>No fare.</h1><p className="lead">Isle is open source. No trial, no tiers, no account.</p></header>
        <Ticket kick="Boarding pass · One way" title={<>Dock to notch.<br />Free forever.</>} route={[["From", "Your Dock"], ["To", "Your notch"], ["Class", "Open source"]]} fare="$0" />
        <Ruled items={[["On the island", "Clipboard history, timers and alarms, AI agent status, a file shelf, files from your phone."], ["Make it yours", "Eight themes, reorderable pages, your own shortcut, width, speed and typeface."], ["What you get", "Every feature, no account, source on GitHub and free updates."], ["What you don't", "No trial, no tiers, no analytics, no locked pages."]]} />
        <div className="coffee-big rv"><div><span className="kick">Optional, and appreciated</span><h2>Buy me a coffee.</h2>
          <p>Isle is made by one person and costs nothing. If it earned a place in your notch, a coffee is the nicest way to say so. It never unlocks anything.</p>
          <Button asChild size="lg"><a href={COFFEE_URL} target="_blank" rel="noopener"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></Button></div>
          <svg className="cup" viewBox="0 0 160 160" aria-hidden="true"><g className="stm"><path d="M60 52c-8-10 8-14 0-26M82 52c-8-10 8-14 0-26M104 52c-8-10 8-14 0-26" fill="none" stroke="#2a1c00" strokeWidth="4" strokeLinecap="round" /></g><path d="M34 66h92v34a34 34 0 0 1-34 34H68a34 34 0 0 1-34-34Z" fill="#2a1c00" /><path d="M126 76h10a16 16 0 0 1 0 32h-14" fill="none" stroke="#2a1c00" strokeWidth="9" strokeLinecap="round" /><ellipse cx="80" cy="66" rx="46" ry="7" fill="#7a4b12" /></svg></div>
        <div className="ports">
          <div className="port rv"><span className="pi2">{icons.github}</span><div><h3>Star or contribute</h3><p>Stars help others find it. Issues and pull requests are welcome.</p></div><Button asChild variant="ghost" size="sm"><a href={GH}>Open GitHub</a></Button></div>
        </div>
        <div className="faqp rv" style={{ marginTop: "var(--s6)" }}><h2>Small print.</h2><div><Faq items={[["Is anything locked?", "No. Every feature is in the free build."], ["Will it stay free?", "The source is open under its licence, so the version you have stays yours."], ["Do I need an account?", "No. There is nothing to sign in to."]]} /></div></div>
      </div></main>
      <Footer />
    </>
  );
}
