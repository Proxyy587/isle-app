// Games the voice can play. The model looks and clicks; the rules, the position and the arithmetic are kept here.
import { find, reading, squares, type Eye, type Fit, type Grey } from "./board";
import { START, best, fen, index, key, moves, over, parse, picture, play, reached, read, san, square, type Move, type Position } from "./chess";

export interface Said { ok: boolean; text: string; data: string }
/** Makes a move on the screen: clicks the square it starts from and the one it goes to. */
export type Hand = (from: [number, number], to: [number, number], drag: boolean) => Promise<void>;
interface Game { p: Position; white: boolean; flip: boolean; board: [number, number, number] | null; seen: Set<string>; mine: string }
let game: Game | null = null;
export const forgetGames = () => { game = null; };

type Args = Record<string, unknown>;
const nums = (v: unknown): number[] => (Array.isArray(v) ? v : String(v ?? "").split(/[\s,x]+/)).map(Number).filter(Number.isFinite);

/** Where a square is in the picture. */
export function centre(g: { board: [number, number, number] | null; flip: boolean }, s: number): [number, number] | null {
  if (!g.board) return null; const [x, y, n] = g.board, c = n / 8, f = s & 7, r = s >> 3; return [Math.round(x + c * ((g.flip ? 7 - f : f) + 0.5)), Math.round(y + c * ((g.flip ? 7 - r : r) + 0.5))];
}
function tell(g: Game, m: Move, before: Position, done = false): string {
  const a = centre(g, m.from), b = centre(g, m.to);
  return [`your move: ${san(before, m)}, from ${square(m.from)} to ${square(m.to)}${m.promo ? `, then choose the ${({ q: "queen", r: "rook", b: "bishop", n: "knight" } as Record<string, string>)[m.promo.toLowerCase()]}` : ""}`,
    ...(done ? ["it was made on the screen just now. Check in the next look that the piece moved; if not, make it yourself by click, drag or press"] : a && b ? [`do it with: click {"x":${a[0]},"y":${a[1]}} and then click {"x":${b[0]},"y":${b[1]}}`] : ["no place of the board was given, so press or click the two squares yourself"]),
    over(g.p) ? `after it the game is over: ${over(g.p)}` : `after it the board reads:\n${picture(g.p)}`].join("\n");
}

/** One turn of chess: takes in what the other side did and answers with a move. `hold`: only sets the game up. */
export async function chess(a: Args, hand?: Hand, hold = false): Promise<Said> {
  const no = (text: string, data = text): Said => ({ ok: false, text, data }), me = String(a.me ?? "").toLowerCase(), box = nums(a.board);
  const fresh = typeof a.fen === "string" && a.fen.trim() ? parse(a.fen) : null; if (a.fen && !fresh) return no("That position does not add up", "the fen is not a legal board: 8 rows of 8, one king each. Read it again row by row from the top left (a8)");
  if (a.new === true || fresh || !game) {
    const p = fresh ?? parse(START)!, white = me ? me.startsWith("w") : fresh ? p.white : true;
    game = { p, white, flip: a.flipped === true || (a.flipped === undefined && !white), board: null, seen: new Set([key(p)]), mine: "" };
  }
  const g = game; if (typeof a.flipped === "boolean") g.flip = a.flipped;
  if (box.length >= 3) g.board = [box[0]!, box[1]!, box[2]!];
  const said = String(a.played ?? "").trim();
  if (said) {
    if (g.p.white === g.white) return no("It is your own turn", `it is your turn, the other side has not moved since. ${g.mine}`);
    const m = read(g.p, said) ?? (parse(said) ? reached(g.p, parse(said)!.b) : null);
    if (!m) return no("That move is not possible", `${said} is not legal here. The board before it:\n${picture(g.p)}\nlegal: ${moves(g.p).map((x) => san(g.p, x)).join(" ")}\nLook again at which piece moved, or give the whole board as "fen"`);
    g.p = play(g.p, m); g.seen.add(key(g.p));
  }
  const end = over(g.p); if (end) return { ok: true, text: `Game over: ${end}`, data: `the game is over: ${end}` };
  if (hold) return { ok: true, text: "", data: "" };
  if (g.p.white !== g.white) return { ok: true, text: "Waiting for the other side", data: `the other side is to move. Wait with watch, then say what it played: chess {"played":"e7e5"}. Board:\n${picture(g.p)}` };
  const m = await best(g.p, 700, g.seen); if (!m) return no("No move to make");
  const before = g.p; g.p = play(g.p, m); g.seen.add(key(g.p));
  const from = centre(g, m.from), to = centre(g, m.to); let done = false; if (hand && from && to) { try { await hand(from, to, a.drag === true); done = true; } catch { /* the model makes it itself */ } }
  g.mine = tell(g, m, before, done);
  return { ok: true, text: `Playing ${san(before, m)}`, data: `${g.mine}\nfen: ${fen(g.p)}` };
}

export interface Table {
  hand: Hand;
  /** A square of the last picture in shades of grey. */
  see(x: number, y: number, size: number): Promise<Grey>;
  /** False once the person stopped it, spoke or wants the screen back. */
  mine(): Promise<boolean>;
  /** How long to think about a move, in milliseconds. */
  ms: number;
  played?(text: string): void;
}
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** A little more than the board itself, so that it is found even when its place was given roughly. */
const ROOM = 0.06;

/** Plays the game that is set up to its end by itself: sees the other side's move, answers, checks that the piece went there.
 *  Null when this board cannot be read this way; then the model goes on looking, as before. */
export async function playOn(t: Table): Promise<Said | null> {
  const g = game; if (!g?.board) return null;
  const [x, y, size] = g.board, area: [number, number, number] = [x - size * ROOM, y - size * ROOM, size * (1 + 2 * ROOM)];
  let eye: Eye | null = null; const look = async () => squares(await t.see(...area), eye!);
  try { const p = await t.see(...area), k = p.n / area[2], near: Fit = { x: size * ROOM * k, y: size * ROOM * k, size: size * k }; eye = find(p, g.p.b, near, g.flip);
    if (!eye && g.p.white !== g.white) for (const m of moves(g.p)) if ((eye = find(p, play(g.p, m).b, near, g.flip))) break; // it has moved already
    if (!eye) return null; g.board = [area[0] + eye.fit.x / k, area[1] + eye.fit.y / k, eye.fit.size / k]; } catch { return null; }
  const back = (text: string, data: string): Said => ({ ok: true, text, data: `${data}\nThe board as it is now, your side is ${g.white ? "White" : "Black"}${g.p.white === g.white ? " and it is your turn" : ""}:\n${picture(g.p)}\nfen: ${fen(g.p)}` });
  let count = 0;
  /** Waits until the board shows one of the things that can follow, twice in a row the same. */
  const until = async (ms: number, take: (r: NonNullable<ReturnType<typeof reading>>) => boolean, from: Position): Promise<ReturnType<typeof reading> | "gone"> => {
    const end = performance.now() + ms; let last = "";
    while (performance.now() < end) {
      if (!(await t.mine())) return "gone"; const seen = await look(), r = reading(seen, from), now = seen.join("");
      if (r && take(r) && now === last) return r; last = now; await pause(70);
    }
    return null;
  };
  for (;;) {
    if (g.p.white !== g.white) {
      const r = await until(180_000, (x) => "move" in x, g.p);
      if (r === "gone") return back("Stopped", "the person wants something or used the computer");
      if (!r || !("move" in r)) return back("Waiting for the other side", `${count} moves were played. The other side has not answered, or something covers the board: look`);
      t.played?.(san(g.p, r.move)); g.p = play(g.p, r.move); g.seen.add(key(g.p));
      const end = over(g.p); if (end) return { ok: true, text: `Game over: ${end}`, data: `the game is over: ${end}` };
    }
    const m = await best(g.p, t.ms, g.seen); if (!m || (m.promo && !/q/i.test(m.promo))) return back("Your move", "the next move needs a choice on the screen: ask chess for it with this fen");
    if (!(await t.mine())) return back("Stopped", "the person wants something or used the computer");
    const before = g.p, after = play(g.p, m), a = centre(g, m.from)!, b = centre(g, m.to)!; let there = false;
    for (const drag of [false, true]) {
      await t.hand(a, b, drag); if (m.promo) { await pause(260); await t.hand(b, b, false); } // the queen is offered on the square itself
      const end = performance.now() + 1500; while (!there && performance.now() < end) { const seen = await look(); there = reading(seen, after) !== null; if (!there) await pause(60); }
      if (there || !(await t.mine())) break;
    }
    if (!there) return back("The piece did not move", `${san(before, m)} (${square(m.from)} to ${square(m.to)}) did not show on the board. Look what is in the way`);
    g.p = after; g.seen.add(key(g.p)); count++; t.played?.(san(before, m)); g.mine = "";
    const end = over(g.p); if (end) return { ok: true, text: `Game over: ${end}`, data: `the game is over: ${end}` };
  }
}

/** What the colours of a five letter guess would be: g right, y elsewhere, b not there. */
export function marks(guess: string, word: string): string {
  const out = Array(guess.length).fill("b"), left = [...word]; for (let i = 0; i < guess.length; i++) if (guess[i] === word[i]) { out[i] = "g"; left[i] = ""; }
  for (let i = 0; i < guess.length; i++) if (out[i] === "b") { const j = left.indexOf(guess[i]!); if (j >= 0) { out[i] = "y"; left[j] = ""; } }
  return out.join("");
}
/** Which of the words the model thought of still fit, and which of those tells the most. */
export function wordle(a: Args): Said {
  const rows = String(a.rows ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean).map((r) => r.split(":")), bad = rows.find((r) => r.length !== 2 || r[0]!.length !== r[1]!.length || !/^[a-z]+$/.test(r[0]!) || !/^[gyb]+$/.test(r[1]!));
  if (bad) return { ok: false, text: "Could not read the rows", data: 'write each finished row as word:marks, g green, y yellow, b grey, for example "crane:bygbb slate:gbbyb"' };
  const words = [...new Set(String(a.ideas ?? "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length === (rows[0]?.[0]!.length ?? 5)))];
  const fits = words.filter((w) => rows.every(([g, m]) => marks(g!, w) === m)), used = new Set(rows.map((r) => r[0]));
  const known = Array.from({ length: rows[0]?.[0]!.length ?? 5 }, (_, i) => rows.map(([g, m]) => (m![i] === "g" ? g![i] : "")).find(Boolean) || "_").join(""), has = [...new Set(rows.flatMap(([g, m]) => [...g!].filter((_, i) => m![i] !== "b")))].join(""), gone = [...new Set(rows.flatMap(([g, m]) => [...g!].filter((c, i) => m![i] === "b" && !has.includes(c))))].join("");
  const facts = `pattern ${known}; letters in it: ${has || "none known"}; letters not in it: ${gone || "none known"}`;
  if (!fits.length) return { ok: true, text: "No word fits yet", data: `${facts}\nnone of those words fits. Think of 15 or more others that do and ask again` };
  // The guess that splits the rest into the most different answers.
  const splits = (w: string) => new Set(fits.map((x) => marks(w, x))).size, order = fits.filter((w) => !used.has(w)).sort((x, y) => splits(y) - splits(x));
  return { ok: true, text: `${fits.length} word${fits.length === 1 ? "" : "s"} fit`, data: `${facts}\nthese fit, best first: ${order.slice(0, 12).join(" ")}` };
}
export { index };
