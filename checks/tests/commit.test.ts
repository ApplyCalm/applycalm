import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { findCommitFaults, type Commit } from "../commit.ts";
import { readList } from "../lib.ts";

const judge = ["checks/", ".github/", ".oxlintrc.json"];
const verified = "Add the profile form\n\nVerified: bun run check passed, 41 tests.";

function commit(files: string[], message = verified, author = "Abanoub"): Commit {
  return { id: "abc123", author, message, files };
}

const checksOf = (found: Commit) => findCommitFaults(found, judge).map((finding) => finding.check);

void test("a code commit with a Verified line and an updated PROGRESS.md passes", () => {
  assert.deepEqual(checksOf(commit(["packages/core/profile.ts", "PROGRESS.md"])), []);
});

void test("a commit of documents needs neither", () => {
  assert.deepEqual(checksOf(commit(["docs/PRD.md", "README.md"], "Reword the PRD")), []);
});

void test("a code commit with no Verified line is a fault", () => {
  const found = commit(["packages/core/profile.ts", "PROGRESS.md"], "Add the profile form");
  assert.deepEqual(checksOf(found), ["verified-line"]);
});

void test("an empty Verified line is a fault", () => {
  const found = commit(["packages/core/profile.ts", "PROGRESS.md"], "Add the form\n\nVerified: ");
  assert.deepEqual(checksOf(found), ["verified-line"]);
});

void test("a commit that changes a check and the code it judges is a fault", () => {
  const found = commit(["checks/pins.ts", "packages/core/profile.ts", "PROGRESS.md"]);
  assert.deepEqual(checksOf(found), ["judge"]);
});

void test("a commit that changes the list of judge paths and code it took off the list is a fault", () => {
  const found = commit([
    "checks/judge-paths.txt",
    "apps/desktop/tests/e2e/shown.ts",
    "PROGRESS.md",
  ]);
  assert.deepEqual(checksOf(found), ["judge"]);
});

void test("a commit that changes only checks passes", () => {
  assert.deepEqual(checksOf(commit(["checks/pins.ts", ".oxlintrc.json", "PROGRESS.md"])), []);
});

void test("a commit that changes only a list the checks read needs a Verified line and PROGRESS.md", () => {
  const found = commit(["checks/skip-list.txt"], "Skip a test");
  assert.deepEqual(checksOf(found), ["verified-line", "handover"]);
  assert.deepEqual(checksOf(commit(["checks/judge-paths.txt", "PROGRESS.md"])), []);
});

void test("a code commit that leaves PROGRESS.md as it was is a fault", () => {
  assert.deepEqual(checksOf(commit(["packages/core/profile.ts"])), ["handover"]);
});

void test("a markdown document inside a judge folder still counts as a document", () => {
  const found = commit([".github/pull_request_template.md"], "Edit the PR template");
  assert.deepEqual(checksOf(found), []);
});

void test("a Dependabot commit is not judged", () => {
  const found = commit(["package.json", "bun.lock"], "Bump effect", "dependabot[bot]");
  assert.deepEqual(checksOf(found), []);
});

void test("the root package.json, whose scripts pick the checks, is judged, and a package's own is not", () => {
  const listed = readList(join(dirname(fileURLToPath(import.meta.url)), "..", "judge-paths.txt"));
  const app = "apps/desktop/src/main/app.ts";
  const judged = (files: string[]) =>
    findCommitFaults(commit(files), listed).map((one) => one.check);
  assert.deepEqual(judged(["package.json", app, "PROGRESS.md"]), ["judge"]);
  assert.deepEqual(judged(["apps/desktop/package.json", app, "PROGRESS.md"]), []);
});
