import { expect, test } from "bun:test";
import { TRANSFORMS, b64decode, b64encode, camelCase, jsonMin, jsonPretty, jwtPayload, kebabCase, snakeCase, titleCase, unixToDate, urlDecode, urlEncode } from "./transform-model";

test("json", () => {
  expect(jsonPretty('{"a":1,"b":[2]}')).toBe('{\n  "a": 1,\n  "b": [\n    2\n  ]\n}');
  expect(jsonMin('{ "a": 1,\n "b": [ 2 ] }')).toBe('{"a":1,"b":[2]}');
  expect(() => jsonPretty("{nope")).toThrow(/Not valid JSON/);
});
test("base64 is utf-8 safe and url-safe tolerant", () => {
  expect(b64encode("héllo ✓")).toBe("aMOpbGxvIOKckw==");
  expect(b64decode("aMOpbGxvIOKckw==")).toBe("héllo ✓");
  expect(b64decode("aMOpbGxvIOKckw")).toBe("héllo ✓");
  expect(b64decode("aGk_Pw")).toBe("hi??"); // url-safe alphabet accepted
  expect(() => b64decode("-_8")).toThrow(/not text/);
  expect(() => b64decode("***")).toThrow(/base64/);
});
test("jwt payload decodes without verifying", () => {
  const seg = (o: object) => b64encode(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const t = `${seg({ alg: "none" })}.${seg({ sub: "42", exp: 1700000000 })}.sig`;
  const out = jwtPayload(`Bearer ${t}`);
  expect(out).toContain('"sub": "42"');
  expect(out).toContain("exp: 2023-11-14T22:13:20.000Z");
  expect(() => jwtPayload("abc")).toThrow(/JWT/);
  expect(() => jwtPayload("a.b.c")).toThrow(/payload/);
});
test("url", () => {
  expect(urlEncode("a b&c=é")).toBe("a%20b%26c%3D%C3%A9");
  expect(urlDecode("a%20b+c")).toBe("a b c");
  expect(() => urlDecode("%E0%A4%A")).toThrow(/URL encoding/);
});
test("unix time", () => {
  expect(unixToDate("0").split("\n")[0]).toBe("1970-01-01T00:00:00.000Z");
  expect(unixToDate("1700000000000").split("\n")[0]).toBe("2023-11-14T22:13:20.000Z");
  expect(unixToDate("1700000000").split("\n")[0]).toBe("2023-11-14T22:13:20.000Z");
  expect(() => unixToDate("soon")).toThrow();
});
test("cases", () => {
  expect(camelCase("hello big_world-now")).toBe("helloBigWorldNow");
  expect(snakeCase("helloBigWorld")).toBe("hello_big_world");
  expect(kebabCase("Hello Big World")).toBe("hello-big-world");
  expect(titleCase("the QUICK brown-fox")).toBe("The Quick Brown-Fox");
  expect(TRANSFORMS.length).toBe(14);
});
