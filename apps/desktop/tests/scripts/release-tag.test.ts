import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import {
  checkCheckout,
  checkOnMain,
  checkProbe,
  checkTag,
  outsideHook,
} from "../../scripts/release-tag.ts";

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

const row = (version: string, commit: string, tool = "Example 1.0.0", result = "Passed") =>
  `| ${version} | 2026-01-02 | ${commit} | ${tool} | ${result} |\n`;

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

void test("a release is built from the tag's own commit, with no file changed or added", () => {
  const { folder, git, commit } = madeRepository();
  try {
    commit("First");
    git("tag", "v1.2.3");
    assert.doesNotThrow(() => checkCheckout("v1.2.3", folder));
    assert.throws(() => checkCheckout("v1.2.4", folder), /no tag v1\.2\.4/);
    writeFileSync(join(folder, "added.ts"), "");
    assert.throws(() => checkCheckout("v1.2.3", folder), /added\.ts/);
    rmSync(join(folder, "added.ts"));
    commit("Second");
    assert.throws(() => checkCheckout("v1.2.3", folder), /not the commit of v1\.2\.3/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

void test("a check that Git could not answer says what Git said", () => {
  const { folder, commit } = madeRepository();
  try {
    const probed = commit("First");
    const guide = row("v1.2.3", probed);
    // A folder that holds no repository, as when its files were copied without it.
    rmSync(join(folder, ".git"), { recursive: true });
    writeFileSync(join(folder, ".git"), "gitdir: gone\n");
    // Git versions describe a broken gitfile differently. Compare with this Git's full reply.
    const failure = (ref: string, cwd = folder) => {
      const revision = `${ref}^{commit}`;
      const run = spawnSync("git", ["rev-parse", "--verify", "--quiet", revision], {
        cwd,
        env: { ...outsideHook(), LC_ALL: "C" },
        encoding: "utf8",
      });
      // For a missing working directory Bun can report ENOENT or a child exit of 127.
      if (cwd !== folder && run.error !== undefined) {
        assert.ok("code" in run.error);
        assert.equal(run.error.code, "ENOENT");
        return { code: "ENOENT", message: run.error.message };
      }
      assert.equal(run.status, cwd === folder ? 128 : 127);
      if (cwd === folder) assert.match(run.stderr, /\S/);
      return {
        message: `git rev-parse --verify --quiet ${revision} ended with ${String(run.status)}: ${run.stderr}`,
      };
    };
    assert.throws(() => checkCheckout("v1.2.3", folder), failure("refs/tags/v1.2.3"));
    assert.throws(() => checkProbe("v1.2.3", guide, folder), failure(probed));
    const missing = join(folder, "gone");
    assert.throws(() => checkCheckout("v1.2.3", missing), failure("refs/tags/v1.2.3", missing));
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

void test("a release needs a lockdown probe recorded for its version, and none that failed", () => {
  const { folder, commit } = madeRepository();
  try {
    const probed = commit("First");
    const guide =
      row("v1.2.3", probed) +
      row("v1.2.4", probed) +
      row("v1.2.4", probed, "Other 2.0.0", "Failed");
    assert.doesNotThrow(() => checkProbe("v1.2.3", guide, folder));
    assert.throws(() => checkProbe("v1.2.4", guide, folder), /Other 2\.0\.0/);
    // The dots of a version stand for themselves.
    for (const tag of ["v1.2.5", "v1.2", "v1a2.3", ""])
      assert.throws(() => checkProbe(tag, guide, folder), /no lockdown probe/, tag);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

void test("a probe counts only while the code that locks the AI tools is what it probed", () => {
  const { folder, git, commit } = madeRepository();
  const save = (file: string, message: string) => {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), message);
    git("add", file);
    return commit(message);
  };
  try {
    const probed = save("packages/harness-bridge/src/lockdown.ts", "First");
    const guide = row("v1.2.3", probed.slice(0, 9));
    save("docs/RELEASING.md", "The version and the probe's row");
    assert.doesNotThrow(() => checkProbe("v1.2.3", guide, folder));
    save("packages/harness-bridge/src/lockdown.ts", "Another lockdown");
    assert.throws(() => checkProbe("v1.2.3", guide, folder), /changed since/);
    git("checkout", "--quiet", "-b", "elsewhere", probed);
    const elsewhere = save("packages/harness-bridge/src/lockdown.ts", "Never merged");
    git("checkout", "--quiet", "main");
    for (const unknown of [elsewhere, "0123456789", "main", "--help", ""])
      assert.throws(() => checkProbe("v1.2.3", row("v1.2.3", unknown), folder), /commit/, unknown);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

void test("the release guide keeps the table the check reads", () => {
  const guide = readFileSync(new URL("../../../../docs/RELEASING.md", import.meta.url), "utf8");
  assert.match(guide, /^\| Version +\| Date +\| Commit +\| AI tool +\| Result +\|$/m);
});
