// Games the voice can play. The model looks and clicks; the rules, the position and the arithmetic are kept here.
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

/** One turn of chess: takes in what the other side did and answers with a move. */
export async function chess(a: Args, hand?: Hand): Promise<Said> {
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
  if (g.p.white !== g.white) return { ok: true, text: "Waiting for the other side", data: `the other side is to move. Wait with watch, then say what it played: chess {"played":"e7e5"}. Board:\n${picture(g.p)}` };
  const m = await best(g.p, 700, g.seen); if (!m) return no("No move to make");
  const before = g.p; g.p = play(g.p, m); g.seen.add(key(g.p));
  const from = centre(g, m.from), to = centre(g, m.to); let done = false; if (hand && from && to) { try { await hand(from, to, a.drag === true); done = true; } catch { /* the model makes it itself */ } }
  g.mine = tell(g, m, before, done);
  return { ok: true, text: `Playing ${san(before, m)}`, data: `${g.mine}\nfen: ${fen(g.p)}` };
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
