import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkOnMain, checkProbe, checkTag, outsideHook } from "../../scripts/release-tag.ts";

void test("a release's tag is v and the app's version", () => {
  const manifest = '{ "version": "1.2.3" }';
  assert.doesNotThrow(() => checkTag("v1.2.3", manifest));
  for (const tag of ["1.2.3", "v1.2.4", ""])
    assert.throws(() => checkTag(tag, manifest), /1\.2\.3/, tag);
});

/** A made-up repository. Git reads none of the settings of this computer or of a running hook. */
function madeRepository() {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-tag-"));
  const settings = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const who = ["-c", "user.name=Example", "-c", "user.email=example@example.com"];
  const git = (...args: string[]) =>
    execFileSync("git", [...who, ...args], {
      cwd: folder,
      env: { ...outsideHook(), ...settings },
      encoding: "utf8",
    }).trim();
  const commit = (message: string) => {
    git("commit", "--quiet", "--allow-empty", "--message", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "--quiet", "--initial-branch", "main");
  return { folder, git, commit };
}

void test("a tag's commit has to be on main", () => {
  const { folder, git, commit } = madeRepository();
  try {
    const first = commit("First");
    const second = commit("Second");
    git("update-ref", "refs/remotes/origin/main", second);
    git("checkout", "--quiet", "-b", "elsewhere");
    const other = commit("Never merged");
    for (const merged of [first, second]) assert.doesNotThrow(() => checkOnMain(merged, folder));
    assert.throws(() => checkOnMain(other, folder), /not on main/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

void test("a check that cannot see main fails, and never passes the tag", () => {
  const { folder, commit } = madeRepository();
  try {
    const only = commit("First");
    assert.throws(() => checkOnMain(only, folder), /origin\/main/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

const GUIDE = `
| Version | Date       | AI tool        | Result |
| :------ | :--------- | :------------- | :----- |
| v1.2.3  | 2026-01-02 | Example 1.0.0  | Passed |
| v1.2.4  | 2026-01-03 | Example 1.0.0  | Passed |
| v1.2.4  | 2026-01-03 | Other 2.0.0    | Failed |
`;

void test("a release needs a lockdown probe recorded for its version, and none that failed", () => {
  assert.doesNotThrow(() => checkProbe("v1.2.3", GUIDE));
  assert.throws(() => checkProbe("v1.2.4", GUIDE), /Other 2\.0\.0/);
  // The dots of a version stand for themselves.
  for (const tag of ["v1.2.5", "v1.2", "v1a2.3", ""])
    assert.throws(() => checkProbe(tag, GUIDE), /no lockdown probe/, tag);
});

void test("the release guide keeps the table the check reads", () => {
  const guide = readFileSync(new URL("../../../../docs/RELEASING.md", import.meta.url), "utf8");
  assert.match(guide, /^\| Version +\| Date +\| AI tool +\| Result +\|$/m);
});
