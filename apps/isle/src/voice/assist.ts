// The assistant: only for "Isle, ..." requests the router could not place, and only if the owner turned it on.
// It can answer in words or ask for exactly one island action. Whatever it returns is validated before it runs.
import { bridge } from "../platform/bridge";
import { PAGE_NAMES, validateIntent, type Intent } from "./router";

export type Assisted = { kind: "say"; text: string } | { kind: "do"; intent: Intent };

const ACTION = {
  type: "function",
  function: {
    name: "isle_action",
    description: "Do one thing in the Isle notch app. Use it whenever the user asks for something Isle can do.",
    parameters: {
      type: "object",
      properties: {
        t: { type: "string", enum: ["timer.start", "timer.pause", "timer.reset", "timer.add", "stopwatch", "alarm.set", "alarm.off", "music", "volume.set", "volume.step", "volume.mute", "open", "island", "task.add", "note.add", "theme", "ask"] },
        seconds: { type: "number", description: "timer.start or timer.add: length in seconds" },
        time: { type: "string", description: "alarm.set: 24-hour HH:MM" },
        cmd: { type: "string", description: "stopwatch: start|stop|reset. music: play|pause|next|prev. island: open|close|expand|collapse" },
        level: { type: "number", description: "volume.set: 0 to 100" },
        delta: { type: "number", description: "volume.step: -100 to 100" },
        muted: { type: "boolean" },
        page: { type: "string", enum: PAGE_NAMES },
        text: { type: "string", description: "task.add or note.add: the text" },
        id: { type: "string", enum: ["midnight", "graphite", "dusk", "moss", "smoke", "soft", "terminal", "pixel"] },
        what: { type: "string", enum: ["nowplaying", "time", "timer"] },
      },
      required: ["t"],
    },
  },
};

const SYSTEM = "You are the voice of Isle, a notch app on the user's computer. The user spoke to you, so replies are shown in a small space: one or two short sentences, plain words, no markdown. To change something in Isle, call isle_action once with the closest action; never say you did something without calling it. If the request is a question, just answer it. If you do not know, say so.";

export async function assist(query: string, model: string): Promise<Assisted> {
  const res = await bridge.voice.chat({
    model, max_tokens: 220, temperature: 0.3,
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: `${query}\n\n(Local time: ${new Date().toString()})` }],
    tools: [ACTION], tool_choice: "auto",
  });
  const msg = res.choices?.[0]?.message;
  const call = msg?.tool_calls?.find((c) => c.function?.name === "isle_action");
  if (call?.function?.arguments) {
    try {
      const intent = validateIntent(JSON.parse(call.function.arguments));
      if (intent) return { kind: "do", intent };
    } catch { /* fall through to the words */ }
    return { kind: "say", text: "I could not do that" };
  }
  const text = (msg?.content ?? "").trim();
  return { kind: "say", text: text || "I did not catch that" };
}
