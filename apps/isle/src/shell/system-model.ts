// What the closed notch says about a change of the computer. No DOM, no clock.
import type { Glance } from "../pages/types";
import type { SystemEvent } from "../platform/bridge";
import type { Settings } from "./settings";

export type SystemSettings = Pick<Settings, "volumeGlance" | "brightnessGlance" | "powerGlance" | "deviceGlance">;

/** "Sam's AirPods Pro" is "AirPods Pro": the owner knows whose they are, and the room is small. */
export const shortName = (name: string) => name.trim().replace(/^\S+(?:\s\S+)?['’]s\s+(?=\S)/u, "") || "Audio device";
export function glanceOf(e: SystemEvent, s: SystemSettings): Glance | null {
  switch (e.kind) {
    case "volume": {
      if (!s.volumeGlance) return null;
      const off = e.muted || e.level <= 0;
      return { id: "volume", icon: off ? "muted" : "volume", value: e.muted ? "Off" : `${Math.round(e.level)}%`, ms: 1400 };
    }
    case "brightness": return s.brightnessGlance ? { id: "brightness", icon: "brightness", value: `${Math.round(e.level)}%`, ms: 1400 } : null;
    case "power": {
      if (!s.powerGlance) return null;
      const id = "power", value = `${e.percent}%`;
      switch (e.what) {
        case "plugged": return { id, icon: "charging", value, tone: "ok", ms: 2200 };
        case "unplugged": return { id, icon: "battery", value, ms: 2200 };
        case "full": return { id, icon: "charging", value: "100%", tone: "ok", ms: 2600 };
        case "low": return { id, icon: "battery", value, text: `Low battery, ${e.percent}%`, tone: "warn", ms: 4500, loud: true };
        case "saver-on": return { id, icon: "bolt", value: "On", ms: 2200 };
        case "saver-off": return { id, icon: "bolt", value: "Off", ms: 2200 };
      }
      return null;
    }
    case "device": {
      if (!s.deviceGlance) return null;
      const name = shortName(e.name), icon = e.type === "headphones" ? "headphones" : e.type === "display" ? "computer" : "volume";
      if (!e.on) return { id: "device", icon, value: "Off", text: `${name} disconnected`, ms: 2200, loud: true };
      return { id: "device", icon, value: e.percent == null ? "On" : `${e.percent}%`, text: `${name}${e.percent == null ? " connected" : ` ${e.percent}%`}`, tone: "ok", ms: 2600, loud: true };
    }
  }
  return null;
}

/** A dragged slider sends many levels: only the last of each kind counts. Words are never dropped. */
export function squash(queue: SystemEvent[]): SystemEvent[] {
  const bar = (e: SystemEvent) => e.kind === "volume" || e.kind === "brightness";
  return queue.filter((e, i) => !bar(e) || !queue.slice(i + 1).some((l) => l.kind === e.kind));
}
