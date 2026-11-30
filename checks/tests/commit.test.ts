import { expect, test } from "bun:test";
import { findCommitFaults, type Commit } from "../commit.ts";

const judge = ["checks/", ".oxlintrc.json"];
const verified = "Add the profile form\n\nVerified: bun run check passed, 41 tests.";

function commit(files: string[], message = verified, author = "Abanoub"): Commit {
  return { id: "abc123", author, message, files };
}

const checksOf = (found: Commit) => findCommitFaults(found, judge).map((finding) => finding.check);

test("a code commit with a Verified line and an updated PROGRESS.md passes", () => {
  expect(checksOf(commit(["packages/core/profile.ts", "PROGRESS.md"]))).toEqual([]);
});

test("a commit of documents needs neither", () => {
  expect(checksOf(commit(["docs/PRD.md", "README.md"], "Reword the PRD"))).toEqual([]);
});

test("a code commit with no Verified line is a fault", () => {
  const found = commit(["packages/core/profile.ts", "PROGRESS.md"], "Add the profile form");
  expect(checksOf(found)).toEqual(["verified-line"]);
});

test("an empty Verified line is a fault", () => {
  const found = commit(["packages/core/profile.ts", "PROGRESS.md"], "Add the form\n\nVerified: ");
  expect(checksOf(found)).toEqual(["verified-line"]);
});

test("a commit that changes a check and the code it judges is a fault", () => {
  const found = commit(["checks/pins.ts", "packages/core/profile.ts", "PROGRESS.md"]);
  expect(checksOf(found)).toEqual(["judge"]);
});

test("a commit that changes only checks passes", () => {
  expect(checksOf(commit(["checks/pins.ts", ".oxlintrc.json", "PROGRESS.md"]))).toEqual([]);
});

test("a code commit that leaves PROGRESS.md as it was is a fault", () => {
  expect(checksOf(commit(["packages/core/profile.ts"]))).toEqual(["handover"]);
});

test("a Dependabot commit is not judged", () => {
  const found = commit(["package.json", "bun.lock"], "Bump effect", "dependabot[bot]");
  expect(checksOf(found)).toEqual([]);
});
