import { expect, mock, test } from "bun:test";
const did: string[] = []; let done = () => {};
mock.module("../../platform/bridge", () => ({ bridge: { native: true, uses: { tokens: () => new Promise((r) => { done = () => { did.push("counted"); r({ days: [[]], last: {} }); }; }), forgetTokens: async () => { did.push("forgot"); } } } }));
test("switching it off during a count leaves no numbers behind", async () => {
  const { tokens } = await import("./tokenstore"); expect(tokens.on({ countTokens: false })).toBe(false);
  const look = tokens.look(), off = tokens.forget(); done(); await look; await off; expect(did).toEqual(["counted", "forgot"]); expect(tokens.get()).toBeNull();
});
