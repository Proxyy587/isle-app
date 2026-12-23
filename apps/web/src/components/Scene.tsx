"use client";
import { useEffect, useState, type ReactNode } from "react";

/** The illustrated wallpapers. The island always hangs from the top edge of one. */
export type SceneId = "day" | "dusk" | "night" | "dawn" | "dunes" | "ridge" | "tide";
const FILE: Record<SceneId, string> = { day: "scene-day", dusk: "scene-dusk", night: "scene-night", dawn: "scene-dawn", dunes: "wp-dunes", ridge: "wp-ridge", tide: "wp-tide" };

/** A wallpaper that cross-fades when `scene` changes. Only scenes that have been shown are loaded. */
export function Scene({ scene, className = "", children }: { scene: SceneId; className?: string; children?: ReactNode }) {
  const [seen, setSeen] = useState<SceneId[]>([scene]);
  useEffect(() => setSeen((s) => (s.includes(scene) ? s : [...s, scene])), [scene]);
  return (
    <div className={`scene ${className}`}>
      <div className="walls" aria-hidden="true">{seen.map((s) => <i key={s} className={s === scene ? "on" : ""} style={{ backgroundImage: `url(/assets/${FILE[s]}.svg)` }} />)}</div>
      {children}
    </div>
  );
}

/** The three bars from the app icon. */
export const Bars = ({ live = false }: { live?: boolean }) => <span className={`ibars${live ? " live" : ""}`} aria-hidden="true"><i /><i /><i /></span>;
