import { expect, test } from "bun:test";
import { pickNatural, speaker } from "./natural";

test("a natural voice speaks when there is one, and only what it can read", () => {
  expect(pickNatural("Done", "", [])).toBeNull(); expect(pickNatural("Done", "", ["vera", "anna"])).toBe("anna"); expect(pickNatural("Done", "isle:vera", ["vera", "anna"])).toBe("vera"); expect(pickNatural("Done", "isle:eve", ["vera"])).toBe("vera");
  expect(pickNatural("Done", "com.apple.voice.Samantha", ["anna"])).toBeNull(); expect(pickNatural("हो गया, भेज दिया", "", ["anna"])).toBeNull(); expect(pickNatural("42%", "", ["anna"])).toBe("anna");
});
test("when nothing can be played the system reads it instead", async () => {
  const did: string[] = [], call = (async (cmd: string, a?: Record<string, unknown>) => { did.push(`${cmd} ${a?.text ?? ""}`.trim()); return cmd === "natural_state" ? { ready: true, have: ["anna"], bytes: 1 } : cmd === "saying" ? false : undefined; }) as never;
  const s = speaker(call); s.say("It is saved", ""); await new Promise((r) => setTimeout(r, 80)); expect(did.filter((x) => x.startsWith("say "))).toEqual(["say It is saved"]); expect(await s.saying()).toBe(false);
});
