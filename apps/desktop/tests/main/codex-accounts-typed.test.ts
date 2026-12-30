// The folder a person types for a Codex account, by its whole path past `~` and past any link.
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { makeAccount } from "../../src/main/codex-accounts.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-codex-typed-")));
after(() => rmSync(root, { recursive: true, force: true }));
const data = join(root, "data");
mkdirSync(data);

/** Six folder names of 100 characters each. */
const rows = (letter: string) => Array.from({ length: 6 }, () => letter.repeat(100));

void test("a short link to a folder whose own path is too long says so", async () => {
  const far = join(root, ...rows("f"));
  const [first = "", ...below] = rows("g");
  mkdirSync(far, { recursive: true });
  mkdirSync(join(root, first, ...below), { recursive: true, mode: 0o700 });
  // The system takes no path this long, so the folder goes in by a move and is reached by two links.
  renameSync(join(root, first), join(far, first));
  try {
    symlinkSync(join(first, ...below), join(far, "hop"));
    symlinkSync(join(far, "hop"), join(root, "short"));
    const home = join(root, "short");
    assert.deepEqual(await makeAccount(data, { name: "Side", home }, root), { kind: "tooLong" });
    assert.equal(existsSync(join(data, "codex-accounts")), false);
  } finally {
    renameSync(join(far, first), join(root, first));
  }
});

void test("a home typed with ~ is the folder in the person's own", async () => {
  const home = join(root, "typed-home");
  mkdirSync(home, { mode: 0o700 });
  const made = await makeAccount(data, { name: "Side", home: "~/typed-home" }, root);
  assert.equal(made.kind === "made" && made.account.home, home);
  assert.deepEqual(await makeAccount(data, { name: "Side", home: "~/not-there" }, root), {
    kind: "noFolder",
  });
});

void test("a path too long once ~ is written out says so, and a name too long is no folder", async () => {
  // No system takes a path past 4,096 characters.
  const far = `~/${Array.from({ length: 50 }, () => "p".repeat(100)).join("/")}`;
  for (const [home, kind] of [
    [far, "tooLong"],
    [join(root, "n".repeat(300)), "noFolder"],
  ] as const)
    assert.deepEqual(await makeAccount(data, { name: "Side", home }, root), { kind });
});
