// The words the command line tool is started with, and the message it hands over (ARCHITECTURE §9).
import assert from "node:assert/strict";
import { test } from "node:test";
import { commandIn, handoverIn, readMessage, readWords } from "../../../src/main/command/words.ts";
import { MESSAGE_MAX } from "../../../src/shared/job.ts";
import { SENT_MAX } from "../../../src/shared/sent-job.ts";

const LINK = "https://jobs.orchard-lane.example/12";

void test("only the tool's own start is a command, and no link or switch before it is", () => {
  assert.deepEqual(commandIn(["app", "--", "command", "list", "--json"]), ["list", "--json"]);
  assert.deepEqual(commandIn(["app", "--", "command"]), []);
  for (const argv of [
    ["app"],
    ["app", "command", "list"],
    ["app", `applycalm-job://new?address=${LINK}`, "--", "command", "list"],
    ["app", "--no-sandbox", "--", "command", "list"],
  ])
    assert.equal(commandIn(argv), undefined, argv.join(" "));
});

void test("each command reads its own words", () => {
  assert.deepEqual(readWords([]), { name: "help" });
  assert.deepEqual(readWords(["--help"]), { name: "help" });
  assert.deepEqual(readWords(["list"]), { name: "list", args: [], flagged: false });
  assert.deepEqual(readWords(["show", "--json", "12"]), {
    name: "show",
    args: ["12"],
    flagged: true,
  });
  assert.deepEqual(readWords(["start", LINK, "--wait"]), {
    name: "start",
    args: [LINK],
    flagged: true,
  });
  // A message may read as an option.
  assert.deepEqual(readWords(["send", "3", "--json"]), {
    name: "send",
    args: ["3", "--json"],
    flagged: false,
  });
});

void test("words no command takes are refused", () => {
  for (const words of [
    ["submit", "3"],
    ["list", "3"],
    ["list", "--wait"],
    ["list", "--json", "--json"],
    ["show"],
    ["show", "3", "4"],
    ["show", "../3"],
    ["show", "1234567890"],
    ["start"],
    ["start", "a".repeat(SENT_MAX + 1)],
    ["start", LINK, "--search", "2"],
    ["send", "3"],
    ["send", "3", "two", "words"],
    ["send", "three", "words"],
  ])
    assert.equal(readWords(words), undefined, words.join(" ").slice(0, 60));
});

const AT = 1_800_000_000_000;
const handed = "5b0c9a52-7a53-4a2c-8d6c-0f1f5d1f2a11";
const sent = (text: string) => readMessage("3", text, { at: AT, handed });

void test("a message is plain text within the box's own limit", () => {
  assert.deepEqual(sent("  Use the shop CV.\r\nThanks\t:) \n"), {
    kept: {
      command: "send",
      application: "3",
      text: "Use the shop CV.\nThanks\t:)",
      at: AT,
      handed,
    },
  });
  assert.deepEqual(sent("مرحبًا بك"), {
    kept: { command: "send", application: "3", text: "مرحبًا بك", at: AT, handed },
  });
  assert.deepEqual(sent(" \n "), { wrong: "noText" });
  assert.deepEqual(sent("a".repeat(MESSAGE_MAX + 1)), { wrong: "tooLong" });
  assert.ok("kept" in sent("a".repeat(MESSAGE_MAX)));
  for (const code of [0, 7, 27, 127, 155])
    assert.deepEqual(sent(`a${String.fromCodePoint(code)}b`), { wrong: "notPlain" }, String(code));
});

void test("the app takes a message only in the shape the tool hands over", () => {
  const given = { command: "send", application: "3", text: "Use the shop CV.", at: AT, handed };
  assert.deepEqual(handoverIn(given), given);
  for (const other of [
    undefined,
    {},
    { ...given, command: "submit" },
    { ...given, application: "3 OR 1" },
    { ...given, text: "" },
    { ...given, at: undefined },
    { ...given, at: "soon" },
    { ...given, handed: undefined },
    { ...given, handed: "the second one" },
    { ...given, text: "a".repeat(MESSAGE_MAX + 1) },
    { ...given, text: `a${String.fromCodePoint(27)}[2J` },
  ])
    assert.equal(handoverIn(other), undefined);
  // What the page alone may ask for goes no further.
  assert.deepEqual(handoverIn({ ...given, steer: true }), given);
});
