import { expect, test } from "bun:test";
import { editing, numbers } from "./edit";

const keys = (s: string, mac = true) => { const c = editing(s, mac); return c ? (c[0]!.a.list as string[] | undefined)?.join(" ") ?? `${c[0]!.a.combo} x${c[0]!.a.times}` : null; };
test("words that edit become keys, on a Mac and elsewhere", () => {
  expect(keys("delete the last three words")).toBe("alt+backspace x3"); expect(keys("delete the last three words", false)).toBe("ctrl+backspace x3");
  expect(keys("delete last word")).toBe("alt+backspace x1"); expect(keys("delete the last line", false)).toBe("end shift+home backspace");
  expect(keys("go to the end of the line")).toBe("cmd+right x1"); expect(keys("go to the end of the line", false)).toBe("end x1"); expect(keys("go to the beginning")).toBe("cmd+up x1");
  expect(keys("select the last two words")).toBe("alt+shift+left x2"); expect(keys("select the line")).toBe("cmd+left cmd+shift+right");
  expect(keys("next field")).toBe("tab x1"); expect(keys("previous field")).toBe("shift+tab x1"); expect(keys("new paragraph")).toBe("shift+enter x2"); expect(keys("go left two words", false)).toBe("ctrl+left x2");
});
test("what only sounds like it is left to the model", () => { for (const s of ["delete the last email", "delete the word document", "go to the end of the street", "select the line chart", "next line of the song", "new line of clothes"]) expect(editing(s, true)).toBe(null); });
test("numbers are only numbers while they are on the screen", () => {
  expect(numbers("show numbers", false)?.[0]!.t).toBe("draw.numbers"); expect(numbers("hide numbers", true)?.[0]!.t).toBe("draw.clear"); expect(numbers("seven", false)).toBe(null); expect(numbers("click 7", false)).toBe(null);
  expect(numbers("seven", true)?.[0]!.a).toEqual({ n: 7 }); expect(numbers("click number twenty three", true)?.[0]!.a).toEqual({ n: 23 }); expect(numbers("right click 7", true)?.[0]!.a).toEqual({ n: 7, kind: "right" }); expect(numbers("double click seven", true)?.[0]!.a).toEqual({ n: 7, kind: "double" });
  expect(numbers("seven minutes", true)).toBe(null); expect(numbers("timer 7", true)).toBe(null);
});
