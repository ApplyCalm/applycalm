// The arguments and variables a person types reach the tool as they are.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  besideTyped,
  isAnyTyped,
  names,
  NOTHING_TYPED,
  partedBy,
  splitArguments,
  withoutConnection,
  isSameName,
  withVariables,
} from "../src/typed.ts";

void test("a line of arguments splits as a shell would split it", () => {
  for (const [line, words] of [
    ["", []],
    ["  --chrome   --effort high ", ["--chrome", "--effort", "high"]],
    [
      `-c 'model_provider="local"' --name "Two words"`,
      ["-c", 'model_provider="local"', "--name", "Two words"],
    ],
    [`--empty "" '' end`, ["--empty", "", "", "end"]],
    [`a\\ b "say \\"hi\\"" C:\\Tools '\\'`, ["a b", 'say "hi"', "C:\\Tools", "\\"]],
  ] as const)
    assert.deepEqual(splitArguments(line), words, line);
  assert.equal(splitArguments(`--name "open`), null);
  assert.equal(splitArguments("it's"), null);
});

void test("the person's variable takes the place of the one there, in any spelling on Windows", () => {
  const env = { Path: "C:\\Windows", KEEP: "1" };
  assert.deepEqual(withVariables(env, { path: "C:\\Mine" }, "win32"), {
    KEEP: "1",
    PATH: "C:\\Mine",
  });
  assert.deepEqual(withVariables(env, { path: "x", KEEP: "" }, "linux"), {
    Path: "C:\\Windows",
    KEEP: "",
    path: "x",
  });
});

void test("two spellings are one name on Windows alone", () => {
  assert.ok(isSameName("grok_home", "GROK_HOME", "win32"));
  assert.ok(!isSameName("grok_home", "GROK_HOME", "darwin"));
  assert.ok(!isSameName("GROK", "GROK_HOME", "win32"));
});

void test("a flag counts alone and with its value, and not after the end of the flags", () => {
  assert.ok(names(["--model=one"], "--model", "-m"));
  assert.ok(names(["-m", "one"], "--model", "-m"));
  assert.equal(names(["--models", "--", "--model"], "--model"), false);
});

void test("ApplyCalm's own arguments give way to the ones the person typed, and no others do", () => {
  const ours = [
    [["--tools", ""], "--tools", "--yes"],
    [["--quiet"], "--loud"],
    [["--always"]],
  ] as const;
  assert.deepEqual(besideTyped([], ours), ["--tools", "", "--quiet", "--always"]);
  assert.deepEqual(besideTyped(["--tools=Bash"], ours), ["--quiet", "--always"]);
  assert.deepEqual(besideTyped(["--yes", "--loud"], ours), ["--always"]);
});

void test("the way ApplyCalm speaks to the tool stays, and the rest of the arguments with it", () => {
  const flags = { alone: ["-p"], withValue: ["--format"] };
  assert.deepEqual(
    withoutConnection(["-p", "--format", "text", "--format=text", "--more", "text"], flags),
    ["--more", "text"],
  );
  assert.deepEqual(withoutConnection(["--", "-p", "--format"], flags), ["--", "-p", "--format"]);
});

void test("the arguments part into the flags named, each with its value, and the rest in its order", () => {
  const flags = { alone: ["--loud"], withValue: ["--model", "-m"] };
  assert.deepEqual(partedBy(["--more", "-m", "one", "--loud", "word"], flags), [
    ["-m", "one", "--loud"],
    ["--more", "word"],
  ]);
  assert.deepEqual(partedBy(["--model=one", "two"], flags), [["--model=one"], ["two"]]);
  assert.deepEqual(partedBy(["--", "--loud", "-m", "one"], flags), [
    [],
    ["--", "--loud", "-m", "one"],
  ]);
});

void test("an argument or a variable alone counts as typed", () => {
  assert.equal(isAnyTyped(NOTHING_TYPED), false);
  assert.ok(isAnyTyped({ args: ["-x"], variables: {} }));
  assert.ok(isAnyTyped({ args: [], variables: { A: "" } }));
});
