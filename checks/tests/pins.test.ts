import { expect, test } from "bun:test";
import { findPinFaults } from "../pins.ts";

const approved = ["effect", "oxlint"];
const manifest = (dependencies: Record<string, string>) => JSON.stringify({ dependencies });

test("an exact version of an approved package passes", () => {
  expect(findPinFaults("package.json", manifest({ effect: "4.1.7" }), approved)).toEqual([]);
});

test("a link to a package of this repository passes", () => {
  expect(findPinFaults("package.json", manifest({ effect: "workspace:*" }), approved)).toEqual([]);
});

test.each(["^4.1.7", "~4.1.7", "4.x", "latest", ">=4"])("the range %s is a fault", (range) => {
  const findings = findPinFaults("package.json", manifest({ effect: range }), approved);
  expect(findings.map((finding) => finding.message)).toEqual([
    `"effect" has the version "${range}", which is not an exact version.`,
  ]);
});

test("a package that is not on the approved list is a fault", () => {
  const findings = findPinFaults("package.json", manifest({ leftpad: "1.0.0" }), approved);
  expect(findings.map((finding) => finding.message)).toEqual([
    `"leftpad" is not in approved-dependencies.txt.`,
  ]);
});

test("devDependencies are read too", () => {
  const text = JSON.stringify({ devDependencies: { oxlint: "^1.0.0" } });
  expect(findPinFaults("package.json", text, approved)).toHaveLength(1);
});
