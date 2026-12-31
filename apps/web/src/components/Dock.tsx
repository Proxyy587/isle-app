"use client";
import { Skipper } from "./Skipper";
import { Tile } from "./Tile";

/** A row of things to press at the foot of a landscape. Skipper walks to the one that is on. */
export function Dock<K extends string>({ of, on, pick, label }: { of: readonly (readonly [K, string, string])[]; on: K; pick: (k: K) => void; label: string }) {
  const at = Math.max(0, of.findIndex(([k]) => k === on));
  return <div className="dock" role="group" aria-label={label} style={{ "--i": at, "--n": of.length } as React.CSSProperties}>
    <span className="stand" aria-hidden="true"><Skipper /></span>
    {of.map(([k, tile, name]) => <button key={k} type="button" aria-pressed={k === on} onClick={() => pick(k)}><Tile of={tile} />{name}</button>)}</div>;
}
