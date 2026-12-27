// The quick matcher answers only when the whole sentence is that command. Taking a word out of a bigger request
// ("a 3 hour study plan" -> a timer) is the worst thing it can do: the person asked for help and got a stopwatch.
import { expect, test } from "bun:test";
import { defaultScreens } from "../shell/screens";
import { instant, type Known } from "./instant";
import { lead, soon } from "./reflex";

const k: Known = { screens: defaultScreens(), current: "home", apps: ["Safari", "Notes", "Spotify", "Calendar", "Music", "Finder", "Clock", "Preview", "Mail"], specs: [] }, now = new Date(2026, 0, 5, 9, 0);

const BIGGER = `help me prepare for my physics exam in 3 hours with a timer
physics exam in two hours, make me a study plan with a 25 minute timer
set a 3 hour study plan for my physics exam
remind me to study for my physics exam and make notes
make a todo list for my physics exam
make a to-do list for my trip to Goa
create a task plan for the launch
set an alarm and make a plan for my exam at 9
make a note of my physics syllabus and then quiz me
what is the alarm fatigue study about at 5
note taking apps for physics, which is best
write down everything I need for a physics exam
write down what I have to learn
start a 10 minute quiz on physics
wake me up at 6 and tell me my plan
my exam timer app is broken, find me another one
I have a physics exam in 2 hours
I have an exam tomorrow at 9
my physics exam is at 10 tomorrow
prepare me for my physics exam
quiz me on thermodynamics for 20 minutes
plan my week with a timer for every study block
make me a timetable for the exam with 45 minute blocks
how do I set a timer on my oven for 10 minutes
write a story about an alarm clock at 7
is 8 hours of sleep enough before an exam
start a 5 minute meditation
set a 30 minute meeting with Priya
start a 2 hour study session for physics
what does the timer in the kitchen say
research the best stopwatch and stop there
find me an alarm for my bike under 50 dollars
clean up my mac
compress this image
make me an excel sheet of my expenses
turn this pdf into notes
help me study
teach me calculus in 30 minutes
play a quiz with me about physics
open my physics notes and quiz me
add a chapter to my notes about waves
search my notes for physics and make flash cards
note the main points of this page
make a note about the meeting we just had`.split("\n");
for (const t of BIGGER) test(`not a quick command: ${t}`, () => expect(instant(t, k, now)).toBeNull());
test("nothing of them is done while they are being said, or first", () => {
  for (const t of BIGGER) { const w = t.split(" "); for (let i = 1; i <= w.length; i++) { const s = soon(w.slice(0, i).join(" "), k, false); expect([t, s && s.call.t !== "app" && s.call.t !== "url" && s.call.t !== "open" ? s.call.t : null]).toEqual([t, null]); } }
  expect(lead("I have a physics exam in 2 hours, set a timer and make notes", k).first).toEqual([]);
});

const QUICK: [string, string][] = [
  ["set a timer for 10 minutes", "timer.start"], ["start a ten minute timer", "timer.start"], ["timer for 5", "timer.start"], ["10 minute timer please", "timer.start"], ["set a timer for 10 minutes for the pasta", "timer.start"], ["set a 25 minute timer for my exam", "timer.start"], ["can you set a timer for an hour and a half", "timer.start"], ["set 20 minutes", "timer.start"], ["start a countdown for 30 seconds", "timer.start"],
  ["pause the timer", "timer.pause"], ["stop my timer", "timer.pause"], ["cancel the timer", "timer.reset"], ["add two minutes to the timer", "timer.add"], ["give me 5 more minutes on the timer", "timer.add"], ["how much time is left on the timer", "ask"], ["how long is left on my timer", "ask"],
  ["start the stopwatch", "stopwatch"], ["stop the stopwatch", "stopwatch"], ["set an alarm for 7 am", "alarm.set"], ["set an alarm for 7:30 tomorrow morning", "alarm.set"], ["wake me up at half past six", "alarm.set"], ["turn off the alarm", "alarm.off"], ["set an alarm for quarter to eight", "alarm.set"],
  ["remind me to call mom", "task.add"], ["add a task buy milk", "task.add"], ["add a to-do: pay the rent", "task.add"], ["add study physics to my to-do list", "task.add"], ["note that the demo is on Friday", "note.add"], ["take a note: door code 4417", "note.add"], ["write down that Sam owes me 20", "note.add"], ["note: buy stamps", "note.add"],
];
for (const [t, want] of QUICK) test(`quick: ${t}`, () => expect(instant(t, k, now)?.map((c) => c.t).join()).toBe(want));
test("start and stop of the stopwatch are not mixed up", () => { expect(instant("start the stopwatch", k, now)![0]!.a.cmd).toBe("start"); expect(instant("stop the stopwatch", k, now)![0]!.a.cmd).toBe("stop"); });
