import { afterAll, beforeAll, expect, test } from "bun:test";
import { KINDS, MAX_BYTES, MAX_PICTURES, MAX_TEXT, emailOk } from "./feedback";
import { EMAIL, LIMITS, POST, message, read, tooMany } from "../../api/feedback";

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
const good = { kind: "problem", text: "The notch is too shy", email: "sam@example.com", v: "2.0.5", os: "windows", arch: "x86_64", pictures: [JPG] };
let got: { payload: any; files: string[] } | null = null, answer = 200;
const discord = Bun.serve({ port: 0, async fetch(r) { const f = await r.formData(); got = { payload: JSON.parse(String(f.get("payload_json"))), files: [...f.entries()].filter(([k]) => k.startsWith("files")).map(([, v]) => (v as File).name) }; return new Response(null, { status: answer }); } });
beforeAll(() => { process.env.DISCORD_FEEDBACK_WEBHOOK = `http://localhost:${discord.port}/hook`; });
afterAll(() => { delete process.env.DISCORD_FEEDBACK_WEBHOOK; discord.stop(true); });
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
test("five in ten minutes, then a pause", () => {
  for (let i = 0; i < LIMITS.sends; i++) expect(tooMany("z", i)).toBe(false);
  expect(tooMany("z", 10)).toBe(true); expect(tooMany("y", 10)).toBe(false); expect(tooMany("z", LIMITS.everyMs + 10)).toBe(false);
});
test("the longest text fits a Discord card", () => { expect(JSON.parse(String(message(read({ ...good, text: "a".repeat(LIMITS.text) })!).get("payload_json"))).embeds[0].description.length).toBeLessThanOrEqual(4096); });
