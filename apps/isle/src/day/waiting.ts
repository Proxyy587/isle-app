// A reminder that was said waits in the notch until somebody looks at it.
import type { Task } from "../widgets/tasks";

export const LATER = 10 * 60_000;
/** When the bell rings again for one nobody has looked at, after it was due. Then it only waits. */
export const AGAIN = [60_000, 5 * 60_000];
export const waiting = (l: Task[]) => l.filter((t) => t.at && t.told && !t.done && !t.seen);
export const looked = (l: Task[]): Task[] => l.map((t) => (t.told && !t.seen ? { ...t, seen: true } : t));
export const later = (l: Task[], id: number, now: number): Task[] => l.map((t) => (t.id === id ? { ...t, at: now + LATER, told: undefined, seen: undefined } : t));
/** What the notch says: the reminder, or how many. */
export const words = (l: Task[]) => (l.length === 1 ? l[0]!.text : `${l.length} reminders`);
