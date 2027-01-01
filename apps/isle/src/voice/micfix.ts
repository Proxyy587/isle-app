// When the microphone cannot be used, one switch in the system's settings is usually the reason, and only the person may turn
// it. This finds which one from what the system said, so the notice and Settings can offer a button that opens that page.

export type MicPage = "mic" | "speech" | "sound";
export interface MicFix { page: MicPage; button: string }

export function micFix(text: string): MicFix | null {
  if (/blocking the microphone|not allowed to use the microphone|allow the microphone/i.test(text)) return { page: "mic", button: "Allow it" };
  if (/online speech recognition|not allowed to turn speech/i.test(text)) return { page: "speech", button: "Turn it on" };
  if (/no microphone|could not hear a microphone/i.test(text)) return { page: "sound", button: "Choose one" };
  return null;
}
