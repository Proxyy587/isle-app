import { expect, test } from "bun:test";
import { riskHtml, riskTag } from "./risk";

test("reading tools are read-only", () => {
  for (const t of ["Read", "Grep", "Glob", "LS"]) expect(riskTag(t)?.label).toBe("Read-only");
});
test("editing tools write files, case does not matter", () => {
  for (const t of ["Edit", "write", "MultiEdit", "NotebookEdit"]) expect(riskTag(t)).toEqual({ risk: "write", label: "Writes files" });
});
test("web and connected-server tools are network", () => {
  for (const t of ["WebFetch", "WebSearch", "mcp__github__create_issue"]) expect(riskTag(t)?.risk).toBe("network");
});
test("a shell says it runs a command, and unknown names get no tag", () => {
  expect(riskTag("Bash")?.label).toBe("Runs a command");
  expect(riskTag("Frobnicate")).toBeNull();
  expect(riskTag("")).toBeNull();
  expect(riskTag(undefined)).toBeNull();
  expect(riskHtml("Frobnicate")).toBe("");
  expect(riskHtml("Edit")).toContain("r-write");
});
