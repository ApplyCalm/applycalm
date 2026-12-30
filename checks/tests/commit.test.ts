import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { findCommitFaults, type Commit } from "../commit.ts";
import { gitIn, readList, withoutRepository } from "../lib.ts";

/** Each run starts Bun and git, which pass Bun's 5 seconds on a busy machine. */
const SLOW = { timeout: 60_000 };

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

void test("words after the Verified line are a fault, but the line may run on and trailers may follow", () => {
  const files = ["packages/core/profile.ts", "PROGRESS.md"];
  const checks = (message: string) => checksOf(commit(files, message));
  assert.deepEqual(checks(`${verified}\n\nThe form also has a new button.\n`), ["verified-line"]);
  assert.deepEqual(checks(`${verified}\n`), []);
  assert.deepEqual(checks(`${verified}\nThe two new ones failed first.`), []);
  assert.deepEqual(checks(`${verified}\n\nCo-Authored-By: Rana <rana@example.com>\n`), []);
  assert.deepEqual(checks(`${verified}\n\nFixes: #12\nSigned-off-by: Rana\n`), []);
  assert.deepEqual(checks(`${verified}\n\nFollow-up: a new button.\n`), ["verified-line"]);
});

void test("the hook and the range read a path and a message as git keeps them", SLOW, () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-commit-"));
  try {
    const place = (path: string, text: string) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    const run = (...args: string[]) =>
      spawnSync("bun", [join(import.meta.dirname, "../run-commit.ts"), ...args], {
        cwd: root,
        encoding: "utf8",
        env: withoutRepository(),
      });
    const save = (message: string) => {
      gitIn(root, ["add", "--all"]);
      const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
      gitIn(root, [...who, "commit", "--quiet", "--no-verify", "-m", message]);
    };
    gitIn(root, ["init", "--quiet"]);
    gitIn(root, ["config", "user.name", "Test"]);
    place("checks/judge-paths.txt", "checks/\n");
    save("Start");
    // Git writes a letter outside ASCII as a number and puts quotes around the path.
    place("notes/جمع.md", "Words");
    place(".git/MESSAGE", "Reword the notes\n");
    gitIn(root, ["add", "notes"]);
    const hook = run("--message", ".git/MESSAGE");
    assert.equal(hook.status, 0, hook.stderr);
    save("Reword the notes");
    const range = run("--range", "HEAD~1..HEAD");
    assert.equal(range.status, 0, range.stderr);
    place("app.ts", "");
    place("PROGRESS.md", "");
    place(".git/MESSAGE", `${verified}\n\n# A comment\nMore words.\n`);
    gitIn(root, ["add", "app.ts", "PROGRESS.md"]);
    assert.match(run("--message", ".git/MESSAGE").stderr, /\[verified-line\]/);
    // `git commit -v` puts the change under this line, and takes both away after the hook.
    const cut = "# ------------------------ >8 ------------------------";
    place(
      ".git/MESSAGE",
      `${verified}\n\n${cut}\n# Do not modify.\ndiff --git a/app.ts b/app.ts\n`,
    );
    const shown = run("--message", ".git/MESSAGE");
    assert.equal(shown.status, 0, shown.stderr);
    // Git keeps what stands after any other such line, so the check reads it too.
    place(".git/MESSAGE", `${verified}\n\n# - >8 -\nMore words.\n`);
    assert.match(run("--message", ".git/MESSAGE").stderr, /\[verified-line\]/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
