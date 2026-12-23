import { expect, test } from "bun:test";
import { LineReader, type Line } from "./lines";

const isTool = (n: string) => ["widget.add", "undo", "app", "email", "open", "type"].includes(n);

const read = (text: string, n: number) => { const r = new LineReader(isTool), out: Line[] = []; for (let i = 0; i < text.length; i += n) out.push(...r.push(text.slice(i, i + n))); return [...out, ...r.end()]; };
const show = (l: Line[]) => l.map((x) => (x.k === "call" ? `${x.call.t}(${JSON.stringify(x.call.a)})` : x.k === "say" ? `"${x.text}"` : `bad ${x.name}`)).join(" ");

test("commands and words, however the text arrives", () => {
  const t = 'widget.add {"widget":"timer"}\nundo\nAll set: the timer is on Home.\n';
  for (const n of [1, 3, 7, 1000]) expect(show(read(t, n))).toBe('widget.add({"widget":"timer"}) undo({}) "All set: the timer is on Home."');
});
test("a command runs as soon as its line ends, not when the answer does", () => { const r = new LineReader(isTool); expect(show(r.push('app {"name":"Safari"}\nI am sti'))).toBe('app({"name":"Safari"})'); expect(r.tail()).toBe("I am sti"); });
test("habits of models: fences, bullets, back-ticks", () => expect(show(read('```\n- app {"name":"Notes"}\n`undo`\n```', 5))).toBe('app({"name":"Notes"}) "`undo`"'));
test("real line breaks inside a string", () => expect(show(read('email {"to":"a@b.co","body":"Hi\n\nBye"}\nDone', 4))).toBe('email({"to":"a@b.co","body":"Hi\\n\\nBye"}) "Done"'));
test("a half-written command is reported, never run", () => expect(show(read('app {"name":"Saf', 4))).toBe("bad app"));
test("sentences that begin with a tool's name stay words", () => expect(show(read("open the door and search for it", 6))).toBe('"open the door and search for it"'));
test("nothing of a command is ever shown as words", () => { const r = new LineReader(isTool); for (const c of 'type {"text":"secret') { r.push(c); expect(r.tail()).toBe(""); } });
