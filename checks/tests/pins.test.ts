import assert from "node:assert/strict";
import { test } from "node:test";
import { findPinFaults } from "../pins.ts";

const approved = ["effect", "oxlint"];
const manifest = (dependencies: Record<string, string>) => JSON.stringify({ dependencies });

void test("an exact version of an approved package passes", () => {
  assert.deepEqual(findPinFaults("package.json", manifest({ effect: "4.1.7" }), approved), []);
});

void test("a link to a package of this repository passes", () => {
  assert.deepEqual(
    findPinFaults("package.json", manifest({ effect: "workspace:*" }), approved),
    [],
  );
});

for (const range of ["^4.1.7", "~4.1.7", "4.x", "latest", ">=4"]) {
  void test(`the range ${range} is a fault`, () => {
    const findings = findPinFaults("package.json", manifest({ effect: range }), approved);
    assert.deepEqual(
      findings.map((finding) => finding.message),
      [`"effect" has the version "${range}", which is not an exact version.`],
    );
  });
}

void test("a package that is not on the approved list is a fault", () => {
  const findings = findPinFaults("package.json", manifest({ leftpad: "1.0.0" }), approved);
  assert.deepEqual(
    findings.map((finding) => finding.message),
    [`"leftpad" is not in approved-dependencies.txt.`],
  );
});

void test("devDependencies are read too", () => {
  const text = JSON.stringify({ devDependencies: { oxlint: "^1.0.0" } });
  assert.equal(findPinFaults("package.json", text, approved).length, 1);
});

const pinFaults = (version: string) =>
  findPinFaults("package.json", manifest({ effect: version }), approved).length;

void test("an exact version of a trial release passes, and a name npm refuses is a fault", () => {
  for (const version of ["4.0.0-beta.12", "1.2.3-beta-1", "1.2.3-0"])
    assert.equal(pinFaults(version), 0);
  for (const version of ["1.2.3-beta_1", "1.2.3-", "1.2.3-a..b"])
    assert.equal(pinFaults(version), 1);
});
