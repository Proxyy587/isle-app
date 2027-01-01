import { expect, mock, test } from "bun:test";
// A busy server is no fault: the last numbers stay, nothing is said about it, and Isle asks again by itself.
const numbers = { agent: "claude", windows: [{ mins: 300, used: 30, resets: null }] }; let asked = 0, answer: () => Promise<unknown> = async () => numbers;
mock.module("../../platform/bridge", () => ({ bridge: { native: true, uses: { onUse() {}, claude: () => { asked++; return answer(); }, codex: async () => null, tokens: async () => ({ days: [], last: {} }), forgetTokens: async () => {} } } }));
test("busy keeps the last numbers and is asked again sooner", async () => {
  const { uses } = await import("./usestore"), real = Date.now; let at = real(); Date.now = () => at;
  try {
    await uses.ask("claude"); expect(uses.get("claude")!.limits[0]!.used).toBe(30); await uses.ask("claude"); expect(asked).toBe(1);
    at += 301_000; answer = async () => { throw "busy"; }; await uses.ask("claude"); expect(asked).toBe(2); expect(uses.why("claude")).toBe(""); expect(uses.get("claude")!.limits[0]!.used).toBe(30);
    at += 10_000; await uses.ask("claude"); expect(asked).toBe(2); at += 11_000; await uses.ask("claude"); expect(asked).toBe(3); at += 21_000; await uses.ask("claude"); expect(asked).toBe(3); // a little later each time
    answer = async () => { throw "Claude Code is not signed in."; }; await uses.ask("claude", true); expect(uses.why("claude")).toContain("not signed in");
  } finally { Date.now = real; }
});
