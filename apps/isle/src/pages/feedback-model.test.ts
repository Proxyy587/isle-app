import { expect, test } from "bun:test";
import { MAX_BYTES, MAX_PICTURES, bytesOf, emailOk, fit } from "./feedback-model";
test("an email may be left out, but not be half an email", () => {
  for (const ok of ["", "  ", "sam@example.com", " a.b+c@mail.co.uk "]) expect(emailOk(ok)).toBe(true);
  for (const no of ["sam", "sam@", "sam@example", "a b@c.de", "a@b.c", `${"a".repeat(200)}@b.cd`]) expect(emailOk(no)).toBe(false);
});
test("pictures shrink to fit and never grow", () => {
  expect(fit(3840, 2160)).toEqual([1920, 1080]); expect(fit(1000, 4000)).toEqual([480, 1920]); expect(fit(300, 200)).toEqual([300, 200]); expect(fit(9000, 1)).toEqual([1920, 1]);
});
test("a full set of pictures fits in one request", () => { expect(bytesOf(`data:image/jpeg;base64,${btoa("abcd")}`)).toBe(4); expect(MAX_PICTURES * Math.ceil(MAX_BYTES / 3) * 4).toBeLessThan(4_000_000); });
