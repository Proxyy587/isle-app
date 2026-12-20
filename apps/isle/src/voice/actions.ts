// Doing what was meant. Every intent maps to something the island can already do by hand; nothing here is new power.
import { bridge } from "../platform/bridge";
import { presetPatch, type Settings } from "../shell/settings";
import { timerControl } from "../pages/timer";
import { addTask } from "../widgets/tasks";
import { appendNote } from "../widgets/notes";
import type { Intent } from "./router";
import { clockText } from "./spoken";

/** What the island offers voice. Kept small so tests can stand in for it. */
export interface Stage {
  settings: Settings;
  update(patch: Partial<Settings>): void;
  reveal(page?: string): void;
  close(): void;
  expand(on: boolean): void;
}

export interface Outcome {
  /** Short confirmation for the pill. */
  text: string;
  /** An answer worth reading: shown in the open island for longer. */
  say?: boolean;
}

const hm = (t: string, h12: boolean) => { const [h, m] = t.split(":").map(Number) as [number, number]; return h12 ? `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}` : t; };

export async function runIntent(i: Intent, stage: Stage): Promise<Outcome> {
  switch (i.t) {
    case "timer.start": { const len = timerControl.start(i.seconds); return { text: i.seconds ? `Timer ${clockText(len)}` : "Timer running" }; }
    case "timer.pause": timerControl.pause(); return { text: "Timer paused" };
    case "timer.reset": timerControl.reset(); return { text: "Timer reset" };
    case "timer.add": timerControl.add(i.seconds); return { text: `+${clockText(i.seconds)} on timer` };
    case "stopwatch": timerControl.stopwatch(i.cmd); return { text: i.cmd === "start" ? "Stopwatch running" : i.cmd === "stop" ? "Stopwatch stopped" : "Stopwatch reset" };
    case "alarm.set": timerControl.setAlarm(i.time); return { text: `Alarm ${hm(i.time, stage.settings.hour12)}` };
    case "alarm.off": timerControl.alarmOff(); return { text: "Alarm off" };
    case "music": {
      const m = await bridge.media();
      if (!m) return { text: "No player found" };
      if (i.cmd === "next" || i.cmd === "prev") { bridge.mediaCommand(i.cmd); return { text: i.cmd === "next" ? "Next track" : "Previous track" }; }
      if ((i.cmd === "play") === m.playing) return { text: m.playing ? "Already playing" : "Already paused" };
      bridge.mediaCommand("playpause");
      return { text: i.cmd === "play" ? "Playing" : "Paused" };
    }
    case "volume.set": { const v = await bridge.volume(); if (!v) return { text: "Volume not available" }; bridge.setVolume(i.level, false); return { text: `Volume ${i.level}%` }; }
    case "volume.step": { const v = await bridge.volume(); if (!v) return { text: "Volume not available" }; const l = Math.max(0, Math.min(100, v.level + i.delta)); bridge.setVolume(l, false); return { text: `Volume ${l}%` }; }
    case "volume.mute": { const v = await bridge.volume(); if (!v) return { text: "Volume not available" }; bridge.setVolume(v.level, i.muted); return { text: i.muted ? "Muted" : "Unmuted" }; }
    case "open": stage.reveal(i.page); return { text: i.page[0]!.toUpperCase() + i.page.slice(1) };
    case "island":
      if (i.cmd === "open") stage.reveal(); else if (i.cmd === "close") stage.close(); else { stage.reveal(); stage.expand(i.cmd === "expand"); }
      return { text: i.cmd === "close" ? "Closed" : "Done" };
    case "task.add": addTask(i.text); return { text: "Task added" };
    case "note.add": appendNote(i.text); return { text: "Noted" };
    case "theme": stage.update(presetPatch(i.id)); return { text: `${i.id[0]!.toUpperCase() + i.id.slice(1)} theme` };
    case "ask": {
      if (i.what === "time") return { text: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: stage.settings.hour12 }), say: true };
      if (i.what === "timer") { const t = timerControl.left(); return { text: t.running || t.seconds > 0 ? `${clockText(t.seconds)} left${t.running ? "" : " (paused)"}` : "No timer running", say: true }; }
      const m = await bridge.media();
      return { text: m && m.title ? `${m.title}${m.artist ? ` · ${m.artist}` : ""}` : "Nothing is playing", say: true };
    }
  }
}
