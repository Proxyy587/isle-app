import { expect, test } from "bun:test";
import { kindOf, order, spelled, veil } from "./secret";

test("letters, digits and signs, however the engine writes them", () => {
  for (const [said, is] of [
    ["capital A b c one two three exclamation mark", "Abc123!"], ["Capital S, u, n, 4, 2, dollar sign", "Sun42$"], ["ABC 123", "abc123"], ["A-B-C", "abc"], ["bravo tango seven seven", "bt77"], ["double s nine", "ss9"], ["h u n t e r two", "hunter2"],
    ["b as in boy, a as in apple, capital T as in tree", "baT"], ["see you be 4", "cub4"], ["double you x y", "wxy"], ["p at sign s s w zero r d", "p@ssw0rd"], ["triple x underscore one", "xxx_1"], ["k dash nine dot", "k-9."],
    ["sunshine 42", "sunshine42"], ["Capital sunshine dash 2024", "Sunshine-2024"], ["correct horse battery staple", "correcthorsebatterystaple"], ["the word done one", "done1"], ["all caps nasa 7", "NASA7"], ["Sunshine.", "sunshine"], ["red space car", "red car"], ["you are great", "youaregreat"],
  ] as const) expect([said, spelled(said)]).toEqual([said, is]);
});
test("codes and cards are what they are", () => {
  expect(spelled("four eight one, two nine oh", "code")).toBe("481290"); expect(spelled("4812-90.", "code")).toBe("481290"); expect(spelled("4242 4242 4242 4242", "card number")).toBe("4242424242424242"); expect(spelled("one two three four", "pin")).toBe("1234");
  expect(spelled("oh three slash twenty nine", "card date")).toBe("0329"); expect(spelled("March 2029", "card date")).toBe("0329"); expect(spelled("12/29", "card date")).toBe("1229"); expect(spelled("k x three four", "id number")).toBe("KX34");
});
test("orders are only orders when nothing else was said", () => {
  expect(order("Yes.", true)).toBe("yes"); expect(order("yes", false)).toBeNull(); expect(order("done", false)).toBe("yes"); expect(order("No", true)).toBe("again"); expect(order("start over", false)).toBe("again"); expect(order("cancel", true)).toBe("cancel"); expect(order("delete last", true)).toBe("back"); expect(order("show it", true)).toBe("show"); expect(order("yes we can", true)).toBeNull(); expect(order("s e v e n", true)).toBeNull();
});
test("what a model calls it", () => { expect([kindOf("card number"), kindOf("CVV"), kindOf("expiry date"), kindOf("one-time code"), kindOf("PIN"), kindOf(undefined), kindOf("passport number"), kindOf("passcode")]).toEqual(["card number", "security code", "card date", "code", "pin", "password", "id number", "password"]); });
test("a page that shows it does not pass it on", () => { expect(veil("4242 4242 4242 4242", ["4242424242424242"])).toBe("(filled in)"); expect(veil("Card number", ["4242424242424242"])).toBe("Card number"); });
