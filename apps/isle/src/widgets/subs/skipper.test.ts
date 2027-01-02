import { expect, test } from "bun:test";
import { instant } from "../../voice/instant";
import { defaultScreens } from "../../shell/screens";

const now = new Date(2027, 0, 2, 9), go = (t: string) => instant(t, { screens: defaultScreens(), current: "home", apps: [], specs: [] }, now)?.map((c) => `${c.t} ${JSON.stringify(c.a)}`).join(" ; ") ?? null;
test("a subscription in one sentence", () => {
  const n = 'subs.add {"name":"Netflix","price":15,"currency":"USD","every":1,"unit":"month"}';
  for (const s of ["add Netflix, 15 dollars a month", "Add Netflix 15 dollars a month.", "add Netflix for $15 a month", "add my Netflix subscription $15 monthly", "add a subscription for Netflix, fifteen dollars a month"]) expect([s, go(s)]).toEqual([s, n]);
  expect(go("add Gym, 90 euros every 3 months from 5 January")).toBe('subs.add {"name":"Gym","price":90,"currency":"EUR","every":3,"unit":"month","next":"2027-01-05"}');
});
test("asking and removing", () => { for (const s of ["how much do I spend on subscriptions?", "what renews next", "show my subscriptions"]) expect([s, go(s)]).toEqual([s, "subs.read {}"]); expect(go("remove the Netflix subscription")).toBe('subs.drop {"name":"netflix"}'); });
test("everything else is left to others", () => { for (const s of ["add a task pay 15 dollars a month", "add the timer to home", "add lyrics", "add a timer for 15 minutes", "every month remind me to pay rent", "add 15 minutes"]) expect([s, go(s)?.startsWith("subs") ?? false]).toEqual([s, false]); });
