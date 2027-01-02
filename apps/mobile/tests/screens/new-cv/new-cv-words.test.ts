// What the phone says of a new CV from a file: who gets its text, why the AI brought nothing, and what
// became of a press. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import {
  endedWords,
  goesToWords,
  toldWords,
  whyNoNewFile,
} from "../../../src/screens/new-cv/new-cv-words.ts";
import { wordsIn } from "../../../src/words.ts";

const { t }: { readonly t: TFunction } = wordsIn("en");
const NOW = { now: new Date(2026, 11, 28, 9).getTime(), language: "en" } as const;
const plain = (text: string) => text.replaceAll(/[\u2066-\u2069\u200e\u200f]/g, "");
const ended = (why: string) => endedWords(t, { why }, NOW);

void test("who gets the text is named by the company of the AI, or by where that is set", () => {
  const codex = goesToWords(t, { provider: "codex", model: null });
  assert.match(plain(codex), /AI provider your Codex account uses, such as OpenAI/u);
  const claude = goesToWords(t, { provider: "claude", model: "claude/opus" });
  assert.match(plain(claude), /goes to Anthropic, through Claude/u);
  assert.doesNotMatch(claude, /charges/u);
  // One the person set up themselves may cost them by use.
  assert.match(goesToWords(t, { provider: "opencode", model: null }), /API charges may apply/u);
});

void test("each end of a run has its own words, and says when something is to do at the computer", () => {
  const whys = ["nothing", "failed", "agentChanged", "provider", "usageLimit", "stopped"];
  const titles = whys.map((why) => ended(why).title);
  assert.equal(new Set(titles).size, whys.length);
  assert.deepEqual(
    whys.filter((why) => ended(why).there === true),
    ["provider"],
  );
  assert.equal(ended("signedOut").there, true);
  // A word from a later computer still says that the AI stopped.
  assert.deepEqual(ended("somethingNew"), ended("stopped"));
});

void test("a limit says when it is over, and what the person does then", () => {
  const resetsAt = new Date(2026, 11, 28, 14, 30).toISOString();
  const { title, help } = endedWords(t, { why: "usageLimit", resetsAt }, NOW);
  assert.equal(title, t("finds.limitTitle"));
  assert.match(help, /2:30/u);
  assert.match(help, /press Read my CV again/u);
});

void test("a file that was not taken is told beside its button, and a press over the page", () => {
  const files = [
    "fileBusy",
    "fileTooBig",
    "fileNotCv",
    "fileUnopened",
    "filePictures",
    "fileUnread",
    "fileStopped",
    "fileCut",
    "fileNotKept",
  ] as const;
  const presses = [
    "lost",
    "notArrived",
    "notTaken",
    "changedSince",
    "agentChanged",
    "runStopped",
  ] as const;
  assert.equal(new Set(files.map((told) => whyNoNewFile(t, told))).size, files.length);
  assert.equal(new Set(presses.map((told) => toldWords(t, told))).size, presses.length);
  assert.ok(files.every((told) => toldWords(t, told) === undefined));
  assert.ok(presses.every((told) => whyNoNewFile(t, told) === undefined));
});

void test("a press whose answer was lost is said to be unknown, and neither saved nor not", () => {
  const words = toldWords(t, "lost") ?? "";
  assert.match(words, /can’t tell yet/u);
  assert.doesNotMatch(words, /saved/u);
});
