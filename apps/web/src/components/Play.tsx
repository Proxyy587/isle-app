"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { choose, fresh, gridOf, lay, open, step, top, type Tile, type Way } from "@/lib/play";
import { still } from "./Harbour";

const KEYS: Record<string, Way> = { ArrowLeft: "left", ArrowUp: "up", ArrowRight: "right", ArrowDown: "down" };
const START = lay([0, 0, 0, 1, 0, 1, 0, 2, 1, 2, 3, 4, 3, 5, 6, 7]);

/** A game of 2048 that Isle's own player plays, until the visitor wants a go. */
export function Play() {
  const [tiles, setTiles] = useState<Tile[]>(START), [moves, setMoves] = useState(0), [mine, setMine] = useState(false), [seen, setSeen] = useState(false), [run, setRun] = useState(true);
  const board = useRef<HTMLDivElement>(null), from = useRef<[number, number] | null>(null);
  const grid = gridOf(tiles), over = !open(grid).length;
  const push = useCallback((w: Way) => { const next = step(tiles, w); if (next) { setTiles(next); setMoves((n) => n + 1); } }, [tiles]);
  const again = () => { setTiles(fresh()); setMoves(0); };

  useEffect(() => { if (still()) setRun(false); const io = new IntersectionObserver((es) => setSeen(es[es.length - 1]!.isIntersecting), { threshold: 0.3 }); io.observe(board.current!); return () => io.disconnect(); }, []);
  useEffect(() => {
    if (!seen || mine || !run) return;
    const id = setTimeout(() => { if (over) again(); else { const w = choose(grid); if (w) push(w); } }, over ? 3000 : 190); return () => clearTimeout(id);
  }, [tiles, seen, mine, run]); // eslint-disable-line

  const take = () => { setMine(true); if (over) again(); board.current!.focus({ preventScroll: true }); };
  return (
    <section id="play"><div className="wrap play">
      <div className="play-say">
        <h2>It plays, too.</h2>
        <p>Say “play 2048” and Isle reads the board once, then plays the whole game without asking your model for every move. This is its real player, running in your browser. It knows chess and Wordle as well.</p>
        <div className="play-do">{mine ? <button type="button" className="btn" onClick={() => { setMine(false); setRun(true); if (over) again(); }}>Let Isle play</button> : <button type="button" className="btn" onClick={take}>Take over</button>}
          {mine && over ? <button type="button" className="btn ghost" onClick={() => { again(); board.current!.focus({ preventScroll: true }); }}>New game</button> : !mine && !run && <button type="button" className="btn ghost" onClick={() => setRun(true)}>Watch it play</button>}</div>
        <p className="fine" aria-live="polite">{mine ? (over ? "No moves left." : "Your turn. Use the arrow keys, or swipe.") : "Think you can do better?"}</p>
      </div>
      <div className="play-side">
        <div className={`board${mine ? " mine" : ""}`} ref={board} tabIndex={mine ? 0 : -1} role="img" aria-label={`A 2048 board. Highest tile ${top(grid)}`}
          onKeyDown={(e) => { const w = KEYS[e.key]; if (!mine || !w) return; e.preventDefault(); push(w); }}
          onPointerDown={(e) => { if (mine) { from.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); } }}
          onPointerUp={(e) => { const f = from.current; from.current = null; if (!mine || !f) return; const x = e.clientX - f[0], y = e.clientY - f[1]; if (Math.max(Math.abs(x), Math.abs(y)) < 24) return; push(Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : y > 0 ? "down" : "up"); }}>
          {grid.map((_, i) => <i key={i} style={{ "--x": i & 3, "--y": i >> 2 } as React.CSSProperties} />)}
          {[...tiles].sort((a, b) => a.id - b.id).map((t) => <b key={t.id} className={`px v${Math.min(12, t.v)}${t.gone ? " gone" : ""}${t.fresh ? " new" : t.grew ? " grew" : ""}`} data-long={t.v > 9 || undefined} style={{ "--x": t.at & 3, "--y": t.at >> 2 } as React.CSSProperties}><span>{2 ** t.v}</span></b>)}
        </div>
        <dl className="score px tnum"><div><dt>Moves</dt><dd>{moves}</dd></div><div><dt>Highest</dt><dd>{top(grid)}</dd></div><div><dt>Playing</dt><dd>{mine ? "You" : "Isle"}</dd></div></dl>
      </div>
    </div></section>
  );
}
