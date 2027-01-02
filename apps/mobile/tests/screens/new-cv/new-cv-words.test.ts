// What the phone says of a new CV from a file: who gets its text, why the AI brought nothing, and what
// became of a press. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import { MOST_MB } from "../../../src/screens/cv/file-words.ts";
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
  const [here, there] = [{}, { there: true }];
  const signIn = [t("finds.end.signIn"), t("newCv.then")].join(" ");
  for (const [why, title, help, where] of [
    ["nothing", t("newCv.nothing"), t("newCv.nothingHelp"), here],
    ["failed", t("newCv.failed"), t("newCv.failedHelp"), here],
    ["agentChanged", t("newCv.agentChanged"), t("newCv.agentChangedHelp"), here],
    ["provider", t("newCv.provider"), t("newCv.providerHelp"), there],
    ["signedOut", t("finds.end.signedOut"), signIn, there],
    ["cliMissing", t("finds.end.missing"), t("newCv.missingHelp"), there],
    ["signInLocked", t("finds.end.setup"), t("newCv.setupHelp"), there],
    ["piFailed", t("finds.end.failed"), t("newCv.stoppedHelp"), here],
    ["stopped", t("finds.end.stopped"), t("newCv.stoppedHelp"), here],
    // A word from a later computer still says that the AI stopped.
    ["somethingNew", t("finds.end.stopped"), t("newCv.stoppedHelp"), here],
  ] as const)
    assert.deepEqual(ended(why), { title, help, ...where }, why);
});

void test("a limit says when it is over, and what the person does then", () => {
  const resetsAt = new Date(2026, 11, 28, 14, 30).toISOString();
  const { title, help } = endedWords(t, { why: "usageLimit", resetsAt }, NOW);
  assert.equal(title, t("finds.limitTitle"));
  assert.match(help, /2:30/u);
  assert.match(help, /press Read my CV again/u);
});

void test("a file that was not taken is told beside its button, and a press over the page", () => {
  for (const [told, words] of [
    ["fileBusy", t("newCv.busy")],
    ["fileTooBig", t("cvs.file.tooBig", { size: MOST_MB })],
    ["fileNotCv", t("cvs.file.notCv")],
    ["fileUnopened", t("cvs.file.unopened")],
    ["filePictures", t("newCv.pictures")],
    ["fileUnread", t("cvs.file.unread")],
    ["fileStopped", t("cvs.file.stopped")],
    ["fileCut", t("cvs.file.cut")],
    ["fileNotKept", t("newCv.notKept")],
  ] as const)
    assert.deepEqual([whyNoNewFile(t, told), toldWords(t, told)], [words, undefined], told);
  for (const [told, words] of [
    ["lost", t("newCv.told.lost")],
    ["notArrived", t("finds.notArrived")],
    ["notTaken", t("finds.notTaken")],
    ["changedSince", t("newCv.told.changedSince")],
    ["agentChanged", t("newCv.agentChangedHelp")],
    ["runStopped", t("newCv.told.stopped")],
  ] as const)
    assert.deepEqual([toldWords(t, told), whyNoNewFile(t, told)], [words, undefined], told);
});
