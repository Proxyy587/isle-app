// What the closed notch says about a change of the computer. No DOM, no clock.
import type { Glance } from "../pages/types";
import type { SystemEvent } from "../platform/bridge";
import type { Settings } from "./settings";

export type SystemSettings = Pick<Settings, "volumeGlance" | "brightnessGlance" | "powerGlance" | "deviceGlance">;

const ROOM = 15; // letters that fit beside the camera

/** "Sam's AirPods Pro" is "AirPods Pro": the owner knows whose they are, and the room is small. */
export const shortName = (name: string) => name.trim().replace(/^\S+(?:\s\S+)?['’]s\s+(?=\S)/u, "") || "Audio device";
/** The end has to stay readable, so the name gives way. */
const withEnd = (name: string, end: string) => {
  const c = [...name], max = ROOM - end.length;
  return (c.length > max ? `${c.slice(0, max - 1).join("").trimEnd()}…` : name) + end;
};

export function glanceOf(e: SystemEvent, s: SystemSettings): Glance | null {
  switch (e.kind) {
    case "volume": {
      if (!s.volumeGlance) return null;
      const off = e.muted || e.level <= 0;
      return { id: "volume", icon: off ? "muted" : "volume", level: off ? 0 : e.level, ms: 1400 };
    }
    case "brightness": return s.brightnessGlance ? { id: "brightness", icon: "brightness", level: e.level, ms: 1400 } : null;
    case "power": {
      if (!s.powerGlance) return null;
      const id = "power";
      switch (e.what) {
        // From 80 on macOS may hold the charge, so "Charging" could be untrue.
        case "plugged": return { id, icon: "charging", text: e.percent >= 100 ? "Charged" : e.percent >= 80 ? "Plugged in" : `Charging ${e.percent}%`, tone: "ok", ms: 2200 };
        case "unplugged": return { id, icon: "battery", text: `Battery ${e.percent}%`, ms: 2200 };
        case "full": return { id, icon: "charging", text: "Charged", tone: "ok", ms: 2600 };
        case "low": return { id, icon: "battery", text: `Low ${e.percent}%`, tone: "warn", ms: 4500, loud: true };
        case "saver-on": return { id, icon: "bolt", text: "Low Power on", ms: 2200 };
        case "saver-off": return { id, icon: "bolt", text: "Low Power off", ms: 2200 };
      }
      return null;
    }
    case "device": {
      if (!s.deviceGlance) return null;
      const name = shortName(e.name), icon = e.type === "headphones" ? "headphones" : e.type === "display" ? "computer" : "volume";
      if (!e.on) return { id: "device", icon, text: withEnd(name, " off"), ms: 2200, loud: true };
      return { id: "device", icon, text: e.percent == null ? name : withEnd(name, ` ${e.percent}%`), tone: "ok", ms: 2600, loud: true };
    }
  }
  return null;
}

/** A dragged slider sends many levels: only the last of each kind counts. Words are never dropped. */
export function squash(queue: SystemEvent[]): SystemEvent[] {
  const bar = (e: SystemEvent) => e.kind === "volume" || e.kind === "brightness";
  return queue.filter((e, i) => !bar(e) || !queue.slice(i + 1).some((l) => l.kind === e.kind));
}
