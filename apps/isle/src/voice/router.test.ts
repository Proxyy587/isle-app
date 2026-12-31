import { describe, expect, test } from "bun:test";
import { route, matchCommand, stripWake, validateIntent, dictation } from "./router";
import { parseClock, parseDuration, numberize, words } from "./spoken";

const at = (h: number) => { const d = new Date(2026, 0, 5, h, 0, 0); return d; };

describe("spoken numbers", () => {
  test("number words", () => {
    expect(numberize(words("twenty five minutes"))).toEqual(["25", "minutes"]);
    expect(numberize(words("one hundred and five"))).toEqual(["105"]);
  });
  test("durations", () => {
    expect(parseDuration("10 minutes")).toBe(600);
    expect(parseDuration("ten minutes")).toBe(600);
    expect(parseDuration("an hour and a half")).toBe(5400);
    expect(parseDuration("1 hour 5 minutes")).toBe(3900);
    expect(parseDuration("ninety seconds")).toBe(90);
    expect(parseDuration("half an hour")).toBe(1800);
    expect(parseDuration("for 5", true)).toBe(300);
    expect(parseDuration("for 5")).toBeNull();
  });
  test("clock times", () => {
    expect(parseClock("7 am")).toBe("07:00");
    expect(parseClock("7:30 pm")).toBe("19:30");
    expect(parseClock("seven thirty a m")).toBe("07:30");
    expect(parseClock("half past six pm")).toBe("18:30");
    expect(parseClock("quarter to eight am")).toBe("07:45");
    expect(parseClock("noon")).toBe("12:00");
    expect(parseClock("at 6", at(15))).toBe("18:00");
    expect(parseClock("at 6", at(1))).toBe("06:00");
  });
});

describe("wake word", () => {
  test("strong and weak", () => {
    expect(stripWake("Isle, start a timer").wake).toBe("strong");
    expect(stripWake("hey isle open the clipboard").rest).toBe("open the clipboard");
    expect(stripWake("I'll send it tomorrow").wake).toBe("weak");
    expect(stripWake("Island life is nice").wake).toBeNull();
  });
});

describe("commands", () => {
  const c = (s: string) => matchCommand(s, at(9));
  test("timer", () => {
    expect(c("set a timer for 10 minutes")).toEqual({ t: "timer.start", seconds: 600 });
    expect(c("start a ten minute timer")).toEqual({ t: "timer.start", seconds: 600 });
    expect(c("timer for 5")).toEqual({ t: "timer.start", seconds: 300 });
    expect(c("pause the timer")).toEqual({ t: "timer.pause" });
    expect(c("cancel the timer")).toEqual({ t: "timer.reset" });
    expect(c("add two minutes to the timer")).toEqual({ t: "timer.add", seconds: 120 });
    expect(c("resume the timer")).toEqual({ t: "timer.start" });
    expect(c("how much time is left on the timer")).toEqual({ t: "ask", what: "timer" });
  });
  test("alarm and stopwatch", () => {
    expect(c("set an alarm for 7 am")).toEqual({ t: "alarm.set", time: "07:00" });
    expect(c("wake me up at 6:30 am")).toEqual({ t: "alarm.set", time: "06:30" });
    expect(c("turn off the alarm")).toEqual({ t: "alarm.off" });
    expect(c("start the stopwatch")).toEqual({ t: "stopwatch", cmd: "start" });
    expect(c("reset stopwatch")).toEqual({ t: "stopwatch", cmd: "reset" });
  });
  test("music and volume", () => {
    expect(c("play")).toEqual({ t: "music", cmd: "play" });
    expect(c("pause the music")).toEqual({ t: "music", cmd: "pause" });
    expect(c("skip this song")).toEqual({ t: "music", cmd: "next" });
    expect(c("previous track")).toEqual({ t: "music", cmd: "prev" });
    expect(c("set the volume to 30 percent")).toEqual({ t: "volume.set", level: 30 });
    expect(c("volume to fifty")).toEqual({ t: "volume.set", level: 50 });
    expect(c("turn it up")).toEqual({ t: "volume.step", delta: 12 });
    expect(c("mute")).toEqual({ t: "volume.mute", muted: true });
    expect(c("unmute")).toEqual({ t: "volume.mute", muted: false });
  });
  test("navigation, tasks, notes, theme", () => {
    expect(c("open the clipboard")).toEqual({ t: "open", page: "clipboard" });
    expect(c("go to settings")).toEqual({ t: "open", page: "settings" });
    expect(c("close the island")).toEqual({ t: "island", cmd: "close" });
    expect(c("add a task buy milk")).toEqual({ t: "task.add", text: "Buy milk" });
    expect(c("remind me to call Sam at five")).toEqual({ t: "task.add", text: "Call Sam at five" });
    expect(c("note that the demo is on Friday")).toEqual({ t: "note.add", text: "The demo is on Friday" });
    expect(c("switch to dusk theme")).toEqual({ t: "theme", id: "dusk" });
    expect(c("what's playing")).toEqual({ t: "ask", what: "nowplaying" });
    expect(c("what time is it")).toEqual({ t: "ask", what: "time" });
  });
  test("ordinary speech is not a command", () => {
    expect(c("I need to play the guitar later and then pause")).toBeNull();
    expect(c("the timer on my oven is broken")).toBeNull();
    expect(c("please send the report to Maya")).toBeNull();
  });
});

describe("routing by mode", () => {
  test("commands mode never types", () => {
    expect(route("start a timer for 5 minutes", "commands").kind).toBe("command");
    expect(route("Isle, pause the music", "commands").kind).toBe("command");
    expect(route("hello there how are you", "commands").kind).toBe("unknown");
  });
  test("dictation mode types unless woken", () => {
    expect(route("start a timer for 5 minutes", "dictate").kind).toBe("text");
    expect(route("Isle, start a timer for 5 minutes", "dictate").kind).toBe("command");
    expect(route("Isle, what is the capital of France", "dictate")).toEqual({ kind: "ask", query: "what is the capital of France" });
    expect(route("I'll send it tomorrow", "dictate").kind).toBe("text");
    expect(route("I'll set a timer for 5 minutes", "dictate").kind).toBe("command");
    expect(route("  ", "dictate").kind).toBe("empty");
  });
  test("trailing keys and scratch that", () => {
    expect(dictation("Thanks, see you at six, press enter.")).toEqual({ kind: "text", text: "Thanks, see you at six", keys: ["enter"], scratch: false });
    expect(dictation("Done. New paragraph")).toMatchObject({ text: "Done.", keys: ["enter", "enter"] });
    expect(dictation("scratch that")).toMatchObject({ scratch: true });
    expect(dictation("I will press enter later on")).toMatchObject({ keys: [] });
  });
});

describe("validating what a model returns", () => {
  test("accepts ours, rejects the rest", () => {
    expect(validateIntent({ t: "timer.start", seconds: 90 })).toEqual({ t: "timer.start", seconds: 90 });
    expect(validateIntent({ t: "timer.start", seconds: 1e9 })).toBeNull();
    expect(validateIntent({ t: "open", page: "../etc" })).toBeNull();
    expect(validateIntent({ t: "shell", cmd: "rm -rf /" })).toBeNull();
    expect(validateIntent({ t: "alarm.set", time: "25:00" })).toBeNull();
    expect(validateIntent("timer.start")).toBeNull();
  });
});
test("a length after \"for\" is no label, and nobody is woken up in the evening", () => {
  expect(matchCommand("set a timer for ten minutes")).toEqual({ t: "timer.start", seconds: 600 }); expect(matchCommand("set a timer for ten minutes for the pasta")).toEqual({ t: "timer.start", seconds: 600 }); expect(matchCommand("timer for twenty five minutes")).toEqual({ t: "timer.start", seconds: 1500 });
  const noon = new Date(2026, 0, 5, 14, 0); expect(matchCommand("wake me up at seven", noon)).toEqual({ t: "alarm.set", time: "07:00" }); expect(matchCommand("wake me up at seven pm", noon)).toEqual({ t: "alarm.set", time: "19:00" });
  expect(matchCommand("turn off the music")).toEqual({ t: "music", cmd: "pause" }); expect(matchCommand("mute my mac")).toEqual({ t: "volume.mute", muted: true });
});
