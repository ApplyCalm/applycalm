// What the phone says of a new CV from a file: who gets its text, why the AI brought nothing, and what
// became of a press. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import type { NewCvTold } from "../../../src/jobs/new-cv.ts";
import {
  endedWords,
  goesToWords,
  toldWords,
  whyNoNewFile,
} from "../../../src/screens/new-cv/new-cv-words.ts";
import { wordsIn } from "../../../src/words.ts";

const { t }: { readonly t: TFunction } = wordsIn("en");
const NOW = { now: new Date(2026, 11, 28, 9).getTime(), language: "en" } as const;
const recipient = "a".repeat(64);
const plain = (text: string) => text.replaceAll(/[\u2066-\u2069\u200e\u200f]/g, "");

void test("who gets the text is named by the company of the AI, or by where that is set", () => {
  const codex = goesToWords(t, { provider: "codex", model: null, recipient });
  assert.match(plain(codex), /AI provider your Codex account uses, such as OpenAI/u);
  const claude = goesToWords(t, { provider: "claude", model: "claude/opus", recipient });
  assert.match(plain(claude), /goes to Anthropic, through Claude/u);
  assert.doesNotMatch(claude, /charges/u);
  // One the person set up themselves may cost them by use.
  const opencode = goesToWords(t, { provider: "opencode", model: null, recipient });
  assert.match(opencode, /API charges may apply/u);
});

void test("no company is named where the person typed settings of their own for the AI's tool", () => {
  const typed = { recipient, own: true } as const;
  for (const [agent, name] of [
    [{ provider: "pi", model: "openai/gpt-5.2" }, "Pi"],
    [{ provider: "claude", model: "claude/opus" }, "Claude Code"],
    [{ provider: "codex", model: null }, "Codex"],
  ] as const) {
    const words = plain(goesToWords(t, { ...agent, ...typed }));
    assert.ok(words.includes(`goes to the AI provider you set in ${name}.`), words);
    assert.doesNotMatch(words, /OpenAI|Anthropic/u);
  }
});

void test("a word from a later computer still says that the AI stopped", () => {
  assert.deepEqual(endedWords(t, { why: "somethingNew" }, NOW), {
    title: t("finds.end.stopped"),
    help: t("newCv.stoppedHelp"),
  });
});

void test("a limit says when it is over, and what the person does then", () => {
  const resetsAt = new Date(2026, 11, 28, 14, 30).toISOString();
  const { title, help } = endedWords(t, { why: "usageLimit", resetsAt }, NOW);
  assert.equal(title, t("finds.limitTitle"));
  assert.match(help, /2:30/u);
  assert.match(help, /press Read my CV again/u);
});

void test("what became of a press is told in one place, beside the button or over the page", () => {
  const button: readonly NewCvTold[] = [
    "fileBusy",
    "fileTooBig",
    "fileNotCv",
    "fileUnopened",
    "filePictures",
    "fileUnread",
    "fileStopped",
    "fileCut",
    "fileNotKept",
  ];
  const page: readonly NewCvTold[] = [
    "lost",
    "notArrived",
    "notTaken",
    "changedSince",
    "agentChanged",
    "runStopped",
  ];
  for (const told of [...button, ...page]) {
    const said = [whyNoNewFile(t, told), toldWords(t, told)].map((words) => words !== undefined);
    assert.deepEqual(said, [button.includes(told), page.includes(told)], told);
  }
});
