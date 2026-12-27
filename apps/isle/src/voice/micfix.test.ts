import { expect, test } from "bun:test";
import { micFix } from "./micfix";

test("what the system says leads to the page with its switch", () => {
  for (const [said, page] of [
    ["Windows is blocking the microphone", "mic"],
    ["Isle is not allowed to use the microphone. Allow it in System Settings > Privacy & Security > Microphone", "mic"],
    ["Allow the microphone for Isle", "mic"],
    ["Turn on Online speech recognition in Windows, then try again", "speech"],
    ["Works offline. Online speech recognition in Windows hears better", "speech"],
    ["Isle is not allowed to turn speech into text. Allow it in System Settings > Privacy & Security > Speech Recognition", "speech"],
    ["No microphone found. Plug one in, or choose one in the Windows sound settings", "sound"],
    ["Isle could not hear a microphone. Check that one is connected", "sound"],
  ] as const) expect(micFix(said)?.page, said).toBe(page);
});
test("everything else has no button", () => {
  for (const said of ["", "Didn't hear anything", "Windows speech needs the internet, and it could not connect", "That needs an AI model. Pick one in Settings, Voice"]) expect(micFix(said)).toBeNull();
});
