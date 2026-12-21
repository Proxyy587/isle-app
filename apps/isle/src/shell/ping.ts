// Opt-in anonymous install ping (Settings > About > Share anonymous usage). Off by default. When on, Isle tells the
// website's counter "one install is alive" once a day: a random id made on this computer, the app version, the system and
// the chip. The request itself is built in Rust (usage_ping), so nothing else can be added to it from here.
import { bridge } from "../platform/bridge";
import { pingDue } from "./ping-model";
import { load, save } from "./store";

const FIRST_DELAY_MS = 20_000;
const CHECK_EVERY_MS = 60_000; // a local check only; the network is touched when a ping is due (once a day)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function newId(): string {
  try { return crypto.randomUUID(); } catch { /* old webview */ }
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40; b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
/** The random id of this install: made once, kept locally, never derived from the machine or an account. */
export function installId(): string {
  const have = load<string>("ping.id", "");
  if (UUID.test(have)) return have;
  const id = newId();
  save("ping.id", id);
  return id;
}

/** Start the schedule. `isOn` is read every time, so turning the setting off stops pings at once. */
export function startPing(isOn: () => boolean) {
  let failed = false, busy = false;
  const tick = async () => {
    if (busy) return;
    const last = load<number | null>("ping.last", null);
    if (!pingDue(isOn(), Date.now(), typeof last === "number" ? last : null, failed)) return;
    busy = true;
    try {
      if (await bridge.usagePing(installId())) save("ping.last", Date.now()); else failed = true;
    } catch { failed = true; } finally { busy = false; }
  };
  setTimeout(() => { void tick(); setInterval(() => void tick(), CHECK_EVERY_MS); }, FIRST_DELAY_MS);
}
