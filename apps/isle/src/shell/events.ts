/** Raised when something changed its own height or needs, so the island can fit itself again. */
export const REMEASURE_EVENT = "isle:remeasure";
/** Opens the tool on a tile that is already on screen (detail: widget id). Search uses it. */
export const OPEN_TOOL_EVENT = "isle:open-tool";
/** A widget that takes the whole row, or stops doing so, says it with this (the player with its lyrics open). */
export const WHOLE_EVENT = "isle:whole";
