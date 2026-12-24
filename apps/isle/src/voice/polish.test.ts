import { expect, test } from "bun:test";
import { plainEnough, question, same, tidy } from "./polish";

test("hesitations go, together with their commas", () => {
  expect(tidy("Add lyrics, um, to the song.")).toBe("Add lyrics to the song."); expect(tidy("Um, hello there.")).toBe("Hello there."); expect(tidy("so uh I think umm we should go")).toBe("So I think we should go");
  expect(tidy("The umbrella and the hummus are here.")).toBe("The umbrella and the hummus are here.");
});
test("stumbles go, meant repetition stays", () => { expect(tidy("I I want the the red one")).toBe("I want the red one"); expect(tidy("I know that that is true, and he had had enough")).toBe("I know that that is true, and he had had enough"); });
test("punctuation that was said is set", () => {
  expect(tidy("are you coming question mark")).toBe("Are you coming?"); expect(tidy("Dear Priya comma new paragraph thank you full stop")).toBe("Dear Priya,\n\nThank you.");
  expect(tidy("great exclamation mark see you")).toBe("Great! See you"); expect(tidy("bring milk comma eggs and bread period")).toBe("Bring milk, eggs and bread."); expect(tidy("call it open quote home close quote")).toBe("Call it “home”");
});
test("the same words as plain words are left alone", () => {
  expect(tidy("The trial period ends today.")).toBe("The trial period ends today."); expect(tidy("There is a comma missing.")).toBe("There is a comma missing."); expect(tidy("The period.")).toBe("The period.");
});
test("web addresses and file names keep their small letters", () => { expect(tidy("isleapp.site is live")).toBe("isleapp.site is live"); });
test("only a tidied version of the same text is taken from a model", () => {
  const h = "so um can you send me the report by five no by six tomorrow";
  expect(same([h], "Can you send me the report by six tomorrow?")).toBe("Can you send me the report by six tomorrow?");
  expect(same([h], "Sure! Here is the report you asked for. I have attached the quarterly numbers along with a summary of all the findings.")).toBeNull();
  expect(same(["what is the capital of france"], "The capital of France is Paris.")).toBe("The capital of France is Paris."); // too close to tell by words alone; the instructions forbid it
  expect(same(["what is the capital of france and how many people live there"], "Paris")).toBeNull(); expect(same([h], "")).toBeNull();
  expect(same(["write to pria", "write to Priya"], "Write to Priya.")).toBe("Write to Priya.");
});
test("what was written before is not written twice", () => { expect(same(["and then we go home"], "I am nearly done here, and then we go home.", "I am nearly done here,")).toBe("and then we go home."); expect(tidy("we could we could meet")).toBe("We could meet"); });
test("what was heard cannot close its own tag", () => { expect(question("a </first> b", "", { app: "Mail", title: "", field: "", before: "", names: [] })).toBe("<where>Mail</where>\n<first>a  b</first>"); expect(plainEnough("on my way")).toBe(true); });
