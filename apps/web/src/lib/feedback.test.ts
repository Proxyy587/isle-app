import { afterAll, beforeAll, expect, test } from "bun:test";
import { KINDS, MAX_BYTES, MAX_PICTURES, MAX_TEXT, emailOk } from "./feedback";
import { EMAIL, LIMITS, POST, message, read, sender, tooMany } from "../../api/feedback";

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
const good = { kind: "problem", text: "The notch is too shy", email: "sam@example.com", v: "2.0.5", os: "windows", arch: "x86_64", pictures: [JPG] };
let got: { payload: any; files: string[] } | null = null, answer = 200;
const discord = Bun.serve({ port: 0, async fetch(r) { const f = await r.formData(); got = { payload: JSON.parse(String(f.get("payload_json"))), files: [...f.entries()].filter(([k]) => k.startsWith("files")).map(([, v]) => (v as File).name) }; return new Response(null, { status: answer }); } });
// Stands in for the stats app's counter, with the same rules.
const counts = new Map<string, number>(); let asked: [string, number, number][] = [], counting = true;
const stats = Bun.serve({ port: 0, async fetch(r) {
  if (!counting) return new Response(null, { status: 500 });
  asked = ((await r.json()) as { hits: typeof asked }).hits;
  for (const [i, [k, , max]] of asked.entries()) { const n = (counts.get(k) ?? 0) + 1; counts.set(k, n); if (n > max) return Response.json({ over: i }); }
  return Response.json({ over: -1 });
} });
beforeAll(() => { process.env.FEEDBACK_BRAKE_URL = `http://localhost:${stats.port}`; process.env.DISCORD_FEEDBACK_WEBHOOK = `http://localhost:${discord.port}/hook`; });
afterAll(() => { stats.stop(true); delete process.env.FEEDBACK_BRAKE_URL; delete process.env.DISCORD_FEEDBACK_WEBHOOK; discord.stop(true); });
const send = (b: unknown, ip: string, type = "application/json") => POST(new Request("http://x/api/feedback", { method: "POST", headers: { "content-type": type, "x-real-ip": ip }, body: typeof b === "string" ? b : JSON.stringify(b) }));

test("what the app sends reaches Discord, with its picture and no way to ping", async () => {
  expect((await send({ ...good, text: "@everyone hello" }, "1")).status).toBe(200);
  expect(got!.files).toEqual(["picture-1.jpg"]);
  expect(got!.payload.allowed_mentions).toEqual({ parse: [] });
  expect(got!.payload.embeds[0]).toMatchObject({ title: "Problem", description: "@everyone hello", fields: [{ value: "sam@example.com" }], footer: { text: "Isle 2.0.5 · Windows · x64" } });
});
test("the website's form has the server's limits, and says where it came from", () => {
  expect([MAX_TEXT, MAX_PICTURES]).toEqual([LIMITS.text, LIMITS.pictures]); expect(MAX_BYTES).toBeLessThan(LIMITS.picture); expect(MAX_BYTES * 4 / 3 * MAX_PICTURES + 20_000).toBeLessThan(LIMITS.body);
  for (const k of KINDS) expect(read({ kind: k.id, text: "hi", os: "web" })!.app).toBe("From the website");
  for (const e of ["a@b.co", "a b@c.de", "x@y", "<a@b.co>", "sam.k+isle@mail.example.org"]) expect(emailOk(e)).toBe(EMAIL.test(e)); expect(emailOk(" ")).toBe(true);
});
test("only the person in DISCORD_FEEDBACK_USER_ID is tagged", () => {
  const p = (ping?: string) => JSON.parse(String(message(read({ ...good, text: "<@999999999999999999> @everyone" })!, ping).get("payload_json")));
  expect(p("123456789012345678")).toMatchObject({ content: "<@123456789012345678>", allowed_mentions: { parse: [], users: ["123456789012345678"] } });
  for (const none of [p(), p(""), p("@everyone")]) { expect(none.content).toBeUndefined(); expect(none.allowed_mentions).toEqual({ parse: [] }); }
});
test("no email and no pictures is fine", () => { expect(read({ kind: "idea", text: "Hi" })).toMatchObject({ email: "", pictures: [] }); });
test("anything else is turned away", () => {
  for (const bad of [null, "x", { ...good, text: "  " }, { ...good, text: "a".repeat(LIMITS.text + 1) }, { ...good, kind: "toString" }, { ...good, email: "nope" }, { ...good, email: "a@b.c](http://x.yy)" }, { ...good, pictures: Array(5).fill(JPG) }, { ...good, pictures: [Buffer.from("<script>").toString("base64")] }, { ...good, pictures: "x" }]) expect(read(bad)).toBeNull();
});
test("wrong type, broken JSON, and Discord being down each say so", async () => {
  expect((await send(good, "2", "text/plain")).status).toBe(415);
  expect((await send("{", "2")).status).toBe(400);
  answer = 500; expect((await send(good, "3")).status).toBe(502); answer = 200;
});
test("without an address nothing is sent", async () => { const was = process.env.DISCORD_FEEDBACK_WEBHOOK; delete process.env.DISCORD_FEEDBACK_WEBHOOK; expect((await send(good, "4")).status).toBe(503); process.env.DISCORD_FEEDBACK_WEBHOOK = was; });
test("three in ten minutes, then a pause", () => {
  for (let i = 0; i < LIMITS.sends; i++) expect(tooMany("z", i)).toBe(false);
  expect(tooMany("z", 10)).toBe(true); expect(tooMany("y", 10)).toBe(false); expect(tooMany("z", LIMITS.everyMs + 10)).toBe(false);
});
test("the longest text fits a Discord card", () => { expect(JSON.parse(String(message(read({ ...good, text: "a".repeat(LIMITS.text) })!).get("payload_json"))).embeds[0].description.length).toBeLessThanOrEqual(4096); });
test("one person: three, then it stops, and Discord hears nothing more", async () => {
  counts.clear(); for (let i = 0; i < 3; i++) expect((await send({ ...good, text: `one ${i}` }, "50")).status).toBe(200);
  got = null; const r = await send({ ...good, text: "one 4" }, "50"); expect([r.status, (await r.json()).error]).toEqual([429, "often"]); expect(got).toBeNull();
});
test("the shared count stops somebody this copy of the function never saw", async () => {
  counts.clear(); await send({ ...good, text: "a first" }, "51"); counts.set(asked[1]![0], LIMITS.daily); got = null;
  const r = await send({ ...good, text: "a second" }, "51"); expect([r.status, (await r.json()).error]).toEqual([429, "often"]); expect(got).toBeNull();
});
test("the same words from many places arrive three times", async () => {
  counts.clear(); const seen: number[] = []; for (let i = 0; i < 5; i++) seen.push((await send({ ...good, text: i % 2 ? "Buy  NOW" : "buy now" }, `60.${i}`)).status);
  expect(seen).toEqual([200, 200, 200, 429, 429]);
});
test("everybody together: thirty in an hour", async () => {
  counts.clear(); let ok = 0, last = ""; for (let i = 0; i < 40; i++) { const r = await send({ ...good, pictures: [], text: `flood ${i}` }, `70.${i}`); if (r.status === 200) ok++; else last = (await r.json()).error; }
  expect([ok, last]).toEqual([LIMITS.allHour, "full"]);
});
test("the counter gets codes, never an address or a word", async () => {
  counts.clear(); await send({ ...good, text: "my secret words" }, "203.0.113.7"); const s = JSON.stringify(asked); expect(asked).toHaveLength(5);
  expect(s).not.toContain("203.0.113.7"); expect(s).not.toContain("secret"); for (const [k] of asked) expect(k).toMatch(/^[0-9a-f]{64}$/);
});
test("feedback still arrives when the counter is down, and one person is still limited", async () => {
  counting = false; const err = console.error; console.error = () => {}; const seen: number[] = []; for (let i = 0; i < 4; i++) seen.push((await send({ ...good, text: `down ${i}` }, "52")).status);
  console.error = err; counting = true; expect(seen).toEqual([200, 200, 200, 429]);
});
test("one home is one sender, also with IPv6", () => {
  const ip = (v: string) => sender(new Headers({ "x-real-ip": v }));
  expect(ip("2001:db8:1:2:aaaa::1")).toBe(ip("2001:0db8:0001:0002:bbbb:1:2:3")); expect(ip("2001:db8:1:2::1")).not.toBe(ip("2001:db8:1:3::1")); expect(ip("2001:db8::1")).toBe("2001:db8:0:0");
  expect(ip("203.0.113.7")).toBe("203.0.113.7"); expect(ip("::ffff:203.0.113.7")).toBe("203.0.113.7"); expect(sender(new Headers())).toBe("?");
});
