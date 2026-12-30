// The playbooks an organisation reviewed (ARCHITECTURE §4.4): the agent gets those alone, each only
// with the text that was reviewed. The build's reader needs Bun, so this runs under `bun test`.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { guidesShown, reviewedPlaybooks } from "../../src/main/reviewed-playbooks.ts";
import { readPlaybooks } from "../../scripts/playbooks.ts";

const shipped = readPlaybooks();
const file = (id: string) => join(import.meta.dirname, "../../../../playbooks", `${id}.md`);
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");
const reviewed = (id: string) => ({ id, sha256: hashOf(readFileSync(file(id), "utf8")) });
const policyOf = (playbooks: readonly { id: string; sha256: string }[] | undefined) => ({
  organization: "Harbour University Career Service",
  supportUrl: undefined,
  sites: [],
  playbooks,
});
const idsFor = (playbooks: readonly { id: string; sha256: string }[] | undefined) =>
  reviewedPlaybooks(policyOf(playbooks), shipped).map(({ id }) => id);

void test("with no file, or one that names no list, the agent gets every playbook", () => {
  assert.deepEqual(reviewedPlaybooks(undefined, shipped), shipped);
  assert.deepEqual(reviewedPlaybooks(policyOf(undefined), shipped), shipped);
  assert.equal(guidesShown(policyOf(undefined), shipped), null);
});

void test("an empty list turns every playbook off", () => {
  assert.deepEqual(idsFor([]), []);
  // By name, as a person looks for one.
  const off = [
    "Ashby",
    "Greenhouse",
    "iCIMS",
    "Lever",
    "Oracle Taleo",
    "SAP SuccessFactors",
    "Workday",
  ];
  assert.deepEqual(guidesShown(policyOf([]), shipped), { used: [], changed: [], off });
});

void test("the agent gets a playbook only with the text that was reviewed, whatever its version says", () => {
  const older = { id: "lever", sha256: hashOf("version: 1\nThe text of an older release.") };
  // One this version does not ship, as a later ApplyCalm may drop one.
  const gone = { id: "stepwise", sha256: hashOf("Stepwise") };
  const list = [reviewed("greenhouse"), older, gone];
  assert.deepEqual(idsFor(list), ["greenhouse"]);
  assert.deepEqual(guidesShown(policyOf(list), shipped), {
    used: ["Greenhouse"],
    changed: ["Lever"],
    off: ["Ashby", "iCIMS", "Oracle Taleo", "SAP SuccessFactors", "Workday"],
  });
  // Another playbook's hash says nothing of this one.
  assert.deepEqual(idsFor([{ ...reviewed("greenhouse"), id: "lever" }]), []);
});

void test("a playbook may be named once for each release the organisation has in use", () => {
  const older = { id: "lever", sha256: hashOf("The text of an older release.") };
  assert.deepEqual(idsFor([older, reviewed("lever")]), ["lever"]);
  assert.deepEqual(idsFor([reviewed("lever"), older]), ["lever"]);
});
