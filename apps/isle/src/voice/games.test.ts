import { beforeEach, expect, test } from "bun:test";
import { START, best, check, fen, moves, over, parse, play, read, san, uci, type Position } from "./chess";
import { centre, chess, forgetGames, marks, wordle } from "./games";

const count = (p: Position, d: number): number => { const l = moves(p); return d === 1 ? l.length : l.reduce((n, m) => n + count(play(p, m), d - 1), 0); };
beforeEach(forgetGames);

test("the rules: as many positions as there should be", () => {
  // Known counts for positions that have every special move in them.
  expect(count(parse(START)!, 3)).toBe(8902);
  expect(count(parse("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1")!, 3)).toBe(97862);
  expect(count(parse("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1")!, 4)).toBe(43238);
  expect(count(parse("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8")!, 3)).toBe(62379);
});
test("a position survives being written down, and nonsense is refused", () => {
  const f = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"; expect(fen(parse(f)!)).toBe(f);
  expect(parse("8/8/8/8/8/8/8/8 w - - 0 1")).toBeNull(); expect(parse("hello")).toBeNull();
  expect(parse("4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1")!.castle).toBe(""); // no rooks, no castling
});
test("moves are read the way people write them", () => {
  const p = parse(START)!; for (const t of ["e4", "e2e4", "e2-e4"]) expect(uci(read(p, t)!)).toBe("e2e4"); expect(uci(read(p, "Nf3!")!)).toBe("g1f3"); expect(read(p, "e5")).toBeNull();
  const c = parse("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")!; expect(uci(read(c, "O-O")!)).toBe("e1g1"); expect(uci(read(c, "0-0-0")!)).toBe("e1c1"); expect(san(c, read(c, "a1a8")!)).toBe("Rxa8+");
});
test("it takes what is free and sees a mate", async () => {
  expect(uci((await best(parse("6k1/5ppp/8/8/8/8/8/R6K w - - 0 1")!, 300))!)).toBe("a1a8");
  expect(uci((await best(parse("4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1")!, 300))!)).toBe("e4d5");
  // Mate in two, with a sacrifice that a player who only counts pieces would not make.
  const p = parse("r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 0")!; expect(san(p, (await best(p, 1500))!)).toBe("Nf6+");
});
test("it beats a player who moves at random, every time to the end", async () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 2; n++) { let p = parse(START)!, i = 0; for (; i < 240 && !over(p); i++) { const l = moves(p); p = play(p, p.white ? (await best(p, 25))! : l[Math.floor(rnd() * l.length)]!); } expect(over(p)).toContain("White wins"); }
}, 30_000);
test("one turn of chess gives a move and where to click", async () => {
  const a = await chess({ new: true, me: "white", board: [100, 200, 800] }); expect(a.ok).toBe(true); expect(a.data).toContain("do it with: click");
  const bad = await chess({ played: "e2e4" }); expect(bad.ok).toBe(false); expect(bad.data).toContain("legal:");
  const b = await chess({ played: "e7e5" }); expect(b.ok).toBe(true); expect(b.text).toMatch(/^Playing /);
  expect((await chess({ played: "" })).data).toContain("other side is to move");
});
test("playing Black the board is turned round", async () => {
  expect(centre({ board: [0, 0, 800], flip: false }, 0)).toEqual([50, 50]); expect(centre({ board: [0, 0, 800], flip: true }, 0)).toEqual([750, 750]);
  const a = await chess({ new: true, me: "black", board: "0 0 800" }); expect(a.data).toContain("other side is to move"); expect((await chess({ played: "e4" })).text).toMatch(/^Playing /);
});
test("the end of a game is said", async () => { const a = await chess({ fen: "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", me: "black" }); expect(a.data).toContain("stalemate"); expect(check(parse("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1")!)).toBe(true); });
test("wordle colours, with letters that come twice", () => {
  expect(marks("allee", "apple")).toBe("gybbg"); expect(marks("speed", "abide")).toBe("bbyby"); expect(marks("crane", "crane")).toBe("ggggg");
  const w = wordle({ rows: `slate:${marks("slate", "crane")}`, ideas: "crane, brace, stale, grape, plate" }); expect(w.data).toContain("best first"); expect(w.data).toContain("crane"); expect(w.data).not.toContain("plate");
  expect(wordle({ rows: "crane", ideas: "x" }).ok).toBe(false);
});
test("with a hand it makes the move itself", async () => {
  const did: unknown[] = [], a = await chess({ new: true, me: "white", board: [0, 0, 800] }, async (f, t) => { did.push(f, t); }); expect(did.length).toBe(2); expect(a.data).toContain("made on the screen");
  const b = await chess({ played: "e7e5" }, async () => { throw new Error("no"); }); expect(b.data).toContain("do it with: click");
});
