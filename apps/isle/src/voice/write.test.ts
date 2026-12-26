import { describe, expect, test } from "bun:test";
import { named, write } from "./write";

const all = (rows: [string, string][]) => { for (const [said, want] of rows) expect(write(said)).toBe(want); };
describe("write", () => {
  test("hesitations and phrases that say nothing", () => all([
    ["Um, so I was thinking uh of a few destinations.", "So I was thinking of a few destinations."],
    ["So basically I want you to basically copy the design, you know, and make it better.", "I want you to copy the design and make it better."],
    ["Yeah, so, I will send it tomorrow.", "I will send it tomorrow."],
    ["It was, like, really good, you know.", "It was really good."],
    ["I mean, we could go there. So yeah.", "We could go there."],
    ["I'm gonna call him because I gotta know.", "I'm going to call him because I have to know."],
    ["We need chairs, tables and stuff like that.", "We need chairs, tables."],
    ["He has, um, has a dog, let me let me see it, and um my son.", "He has a dog, let me see it, and my son."],
    ["It was very very good, no no, I mean that that works.", "It was very good, no no, I mean that that works."],
    ["It costs 500, sorry, 600 rupees.", "It costs ₹600."],
    ["I I do look forward to my my my holidays.", "I do look forward to my holidays."],
  ]));
  test("what carries meaning stays", () => all([
    ["I like the new design.", "I like the new design."],
    ["Do you know what time it is?", "Do you know what time it is?"],
    ["Well done, everyone.", "Well done, everyone."],
    ["It is basically finished.", "It is basically finished."],
    ["No, I actually like it.", "No, I actually like it."],
    ["There is no wait at the restaurant.", "There is no wait at the restaurant."],
    ["I said no to the offer.", "I said no to the offer."],
    ["What do you mean by that?", "What do you mean by that?"],
    ["Sorry, I can't come on Friday.", "Sorry, I can't come on Friday."],
    ["I am sorry for the delay.", "I am sorry for the delay."],
    ["You are right.", "You are right."],
    ["Turn right.", "Turn right."],
    ["The first time I saw it, the second half was better, and the third one was best.", "The first time I saw it, the second half was better, and the third one was best."],
    ["Okay, I will do that.", "Okay, I will do that."],
    ["Is there no Friday meeting?", "Is there no Friday meeting?"],
  ]));
  test("a correction replaces what it corrects", () => all([
    ["The meeting is on Thursday, no wait, Friday at three thirty.", "The meeting is on Friday at 3:30."],
    ["The meeting is on Thursday No Wait Friday at 3 30.", "The meeting is on Friday at 3:30."],
    ["Let's meet at five, no, at six thirty.", "Let's meet at 6:30."],
    ["Send it to Priya, sorry, to Rahul.", "Send it to Rahul."],
    ["We need two, I mean three chairs.", "We need three chairs."],
    ["Call me tomorrow, actually make that Monday.", "Call me Monday."],
    ["This is bad. Scratch that. I love the idea.", "I love the idea."],
    ["He is happy, no, really.", "He is happy, no, really."],
  ]));
  test("times, amounts and addresses", () => all([
    ["See you at five pm.", "See you at 5 pm."],
    ["See you at 5:30 p.m. tomorrow.", "See you at 5:30 pm tomorrow."],
    ["It is twenty five percent off, so twenty dollars.", "It is 25% off, so $20."],
    ["Write to priya at example dot com please.", "Write to priya@example.com please."],
    ["Look at github dot com.", "Look at github.com."],
    ["My email is sam dot lee at gmail dot com.", "My email is sam.lee@gmail.com."],
    ["I arrived at two.", "I arrived at two."],
    ["We looked at twenty five people.", "We looked at twenty five people."],
  ]));
  test("counting off becomes a list", () => {
    expect(write("Okay, we need three things, first a new logo, second better photos, and third someone to write the text.")).toBe("Okay, we need three things:\n1. A new logo\n2. Better photos\n3. Someone to write the text");
    expect(write("To do. Number one, call the bank. Number two, buy milk. Thanks for helping.")).toBe("To do:\n1. Call the bank\n2. Buy milk\n\nThanks for helping.");
    expect(write("Bring these bullet point water bullet point snacks")).toBe("Bring these:\n- Water\n- Snacks");
  });
  test("a terminal gets it as it was said", () => expect(write("git status", false)).toBe("git status"));
  test("writing it twice changes nothing", () => { for (const t of ["I will send it at 5:30 pm.", "We need:\n1. A new logo\n2. Better photos", "I want to go, and you?"]) expect(write(write(t))).toBe(write(t)); });
});

describe("named", () => {
  const names = ["VS Code", "Arijit Singh", "Rahul", "Brave", "Isle"];
  test("takes a name the other engine heard in the same place", () => {
    expect(named("Play some origin on Spotify.", "Play some Arijit Singh on Spotify", names)).toBe("Play some Arijit Singh on Spotify.");
    expect(named("Open versus code and close Safari.", "Open VS Code and close Safari", names)).toBe("Open VS Code and close Safari.");
    expect(named("Message Rahole, that I am late.", "message Rahul that I am late", names)).toBe("Message Rahul, that I am late.");
  });
  test("leaves everything else alone", () => {
    expect(named("Open the door.", "Open the drawer", names)).toBe("Open the door.");
    expect(named("I miss you.", "Isle miss you", names)).toBe("Isle miss you.");
    expect(named("Hello", "", names)).toBe("Hello");
    expect(named("Rahul is here with me.", "Rahul is here with Rahul", names)).toBe("Rahul is here with me.");
  });
});
