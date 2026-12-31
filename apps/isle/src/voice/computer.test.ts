import { expect, test } from "bun:test";
import { clock, computer, sum } from "./computer";
import { norm } from "./names";
const go = (t: string) => computer(norm(t), t, new Date(2026, 11, 26, 9, 0))?.map((c) => `${c.t} ${Object.values(c.a).join(" ")}`.trim()).join("; ") ?? null;

const SAID: [string, string][] = [
  ["Turn on dark mode", "computer dark"], ["switch to light mode", "computer light"], ["turn off dark mode", "computer light"], ["make everything dark", "computer dark"],
  ["Lock my Mac", "computer lock"], ["put the laptop to sleep", "computer sleep"], ["take a screenshot", "computer shot"], ["take a screenshot of this window", "computer shot.window"], ["show the desktop", "computer desktop"],
  ["put this window on the left", "computer win.left"], ["snap Safari's window to the right", ""], ["move it to the right half", "computer win.right"], ["maximize this window", "computer win.max"], ["make this full screen", "computer win.full"], ["exit full screen", "computer win.full"], ["close this window", "computer win.close"], ["minimise it", "computer win.min"],
  ["make the screen a bit brighter", "computer brighter 7"], ["dim the screen", "computer brighter -15"], ["set brightness to fifty percent", "computer bright 50"], ["turn off the Wi-Fi", "computer wifi.off"], ["turn on do not disturb", "computer settings focus"], ["open Bluetooth settings", "computer settings bluetooth"],
  ["find budget on this page", "keys cmd+f 1; type budget"], ["pause the video", "music pause"], ["open my downloads", "file.open ~/Downloads"], ["add eggs to my shopping list", "task.add Buy eggs"], ["directions to the airport", "url https://www.google.com/maps/dir/?api=1&destination=airport"],
  ["what's the date today", "answer Saturday, December 26, 2026"], ["quit this app", "keys cmd+q 1"],
];
test("everyday things of the computer need no model", () => { for (const [t, want] of SAID) expect([t, go(t) ?? ""]).toEqual([t, want]); });

test("what only sounds like it is left to somebody who can think", () => {
  for (const t of ["write an essay about dark mode", "turn on the lights", "close the deal with Priya", "make this paragraph brighter in tone", "move the meeting to the right day", "open settings and change my name", "show me windows of opportunity", "lock the file", "make it", "put milk on the left shelf", "light a candle", "sleep tips", "take a screenshot and send it to Sam", "hide the timer widget", "directions to the airport and then book a cab", "turn off the timer", "top ten movies", "go to the left tab", "connect my spotify"]) expect([t, go(t)]).toEqual([t, null]);
});
test("sums and measures", () => {
  const all: [string, string | null][] = [["what is 15 percent of 240", "36"], ["what's 15% of 80?", "12"], ["how much is twelve times twelve", "144"], ["2 plus 3 times 4", "14"], ["1,200 divided by 5", "240"], ["what is 10 - 4", "6"], ["how many kilometers is 5 miles", "8.05 kilometers"], ["convert 100 fahrenheit to celsius", "37.78 °C"], ["70 kg in pounds", "154.3 pounds"], ["how many minutes in a day", "1,440 minutes"],
    ["what is 5 divided by 0", null], ["convert 20 dollars to rupees", null], ["what is love", null], ["10 kg in miles", null], ["call 98765 43210", null], ["what is 7", null]];
  for (const [t, want] of all) expect([t, sum(t)]).toEqual([t, want]);
});
test("the time elsewhere, and how long until a day", () => {
  const now = new Date(Date.UTC(2026, 11, 20, 9, 0)); expect(clock("what s the time in tokyo", now)).toBe("6:00 PM, Sunday"); expect(clock("what time is it in san francisco", now)).toBe("1:00 AM, Sunday"); expect(clock("what s the time in narnia", now)).toBe(null);
  expect(clock("how many days until christmas", new Date(2026, 11, 20))).toBe("5 days"); expect(clock("how long until christmas", new Date(2026, 11, 26))).toBe("364 days"); expect(clock("how many days until the launch", now)).toBe(null);
});
