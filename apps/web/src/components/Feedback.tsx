"use client";
import { useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { KINDS, MAX_PICTURES, MAX_TEXT, emailOk, sendFeedback, shrink, type Kind } from "@/lib/feedback";
import { icons } from "./Icons";
import { useSite } from "./Site";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

const ICON = { idea: icons.generate, problem: icons.bell, other: icons.message };

/** The same form as in the app. What was written stays while the page is open, also when the dialog is closed. */
export function Feedback({ open, onOpenChange, kind, setKind }: { open: boolean; onOpenChange: (on: boolean) => void; kind: Kind; setKind: (k: Kind) => void }) {
  const [text, setText] = useState(""), [email, setEmail] = useState(""), [pics, setPics] = useState<string[]>([]);
  const [state, setState] = useState<"" | "busy" | "sent">(""), [bad, setBad] = useState(""), [over, setOver] = useState(false), [mailed, setMailed] = useState(false);
  const file = useRef<HTMLInputElement>(null), words = useRef<HTMLTextAreaElement>(null), count = useRef(0), adding = useRef(false);
  const busy = state === "busy";

  const add = async (files: File[]) => {
    if (busy || adding.current || !files.length) return;
    adding.current = true; setBad("");
    for (const f of files) { // one after the other, so that a stack of photos never sits in memory all at once
      if (count.current >= MAX_PICTURES) { setBad(`Up to ${MAX_PICTURES} pictures`); break; }
      try { const p = await shrink(f); count.current++; setPics((l) => [...l, p]); } catch (e) { setBad(String(e)); }
    }
    adding.current = false;
  };
  const submit = async () => {
    if (busy || state === "sent" || !text.trim()) return;
    if (!emailOk(email)) { setBad("That email does not look right"); return; }
    setBad(""); setState("busy");
    try { await sendFeedback({ kind, text: text.trim(), email: email.trim(), pictures: pics }); setMailed(!!email.trim()); setText(""); setEmail(""); setPics([]); count.current = 0; setState("sent"); }
    catch (e) { setBad(String(e)); setState(""); }
  };
  const paste = (e: ClipboardEvent) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); void add(f); } };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); };
  const keys = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); } };
  const pick = (e: KeyboardEvent, i: number) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); const n = (i + d + KINDS.length) % KINDS.length; setKind(KINDS[n]!.id); (e.currentTarget.parentElement!.children[n] as HTMLElement).focus(); };

  return (
    <Dialog open={open} onOpenChange={(on) => { if (!on && state === "sent") setState(""); onOpenChange(on); }}>
      <DialogContent onOpenAutoFocus={(e) => { e.preventDefault(); words.current?.focus(); }}>
        <div className="dlg-in fbf" onPaste={paste} onKeyDown={keys} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }} onDrop={drop}>
          <div className="dlg-head"><DialogTitle asChild><h3>Send feedback</h3></DialogTitle><DialogClose className="x" aria-label="Close">{icons.x}</DialogClose></div>
          {state === "sent" ? (
            <div className="fbf-done" role="status">{icons.check}<h3>Thank you</h3><DialogDescription>{mailed ? "We read everything, and will write if we have an answer." : "We read everything."}</DialogDescription><DialogClose asChild><Button size="sm">Close</Button></DialogClose></div>
          ) : (<>
            <DialogDescription className="fbf-lead">It goes straight to the people who make Isle.</DialogDescription>
            <div className="fbf-kinds" role="radiogroup" aria-label="What is it about?">
              {KINDS.map((k, i) => <button key={k.id} type="button" role="radio" aria-checked={k.id === kind} tabIndex={k.id === kind ? 0 : -1} disabled={busy} onClick={() => setKind(k.id)} onKeyDown={(e) => pick(e, i)}>{k.name}</button>)}
            </div>
            <div className={`fbf-box${over ? " over" : ""}`}>
              <textarea ref={words} aria-label="Your feedback" placeholder={KINDS.find((k) => k.id === kind)!.ask} maxLength={MAX_TEXT} readOnly={busy} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="fbf-pics">
                {pics.map((p, i) => <span className="fbf-pic" key={p.slice(-60) + i}><img src={p} alt={`Picture ${i + 1}`} /><button type="button" aria-label={`Remove picture ${i + 1}`} disabled={busy} onClick={() => { count.current--; setPics((l) => l.filter((_, n) => n !== i)); setBad(""); }}>{icons.x}</button></span>)}
                {pics.length < MAX_PICTURES && <button type="button" className="fbf-add" disabled={busy} onClick={() => file.current?.click()}><span className="bi">{icons.plus}</span>{pics.length ? "Add" : "Add pictures"}</button>}
                {!pics.length && <span>or paste, or drop them here</span>}
                <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} />
              </div>
            </div>
            <label className="fbf-mail">Email<input type="email" inputMode="email" autoComplete="email" maxLength={200} placeholder="Only if you want an answer" readOnly={busy} value={email} onChange={(e) => { setEmail(e.target.value); setBad(""); }} /></label>
            <div className="fbf-foot"><p role="status" className={bad ? "bad" : undefined}>{bad || "Only what you put here is sent."}</p><Button disabled={busy || !text.trim()} onClick={() => void submit()}>{busy ? "Sending…" : "Send"}</Button></div>
          </>)}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function FeedbackLink({ className }: { className?: string }) {
  const { openFeedback } = useSite();
  return <button type="button" className={className} aria-haspopup="dialog" onClick={() => openFeedback()}>Feedback</button>;
}

/** Above the footer on every page. */
export function FeedbackBand() {
  const { openFeedback } = useSite();
  return (
    <div className="fbb"><div><h2>Tell us what you think.</h2><p>With pictures if they help. We read everything.</p></div>
      <ul>{KINDS.map((k) => <li key={k.id}><button type="button" aria-haspopup="dialog" onClick={() => openFeedback(k.id)}><span className="bi">{ICON[k.id]}</span><b>{k.title}</b><small>{k.about}</small></button></li>)}</ul></div>
  );
}
