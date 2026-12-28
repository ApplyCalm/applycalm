import { equal, ok } from "node:assert/strict";
import { test } from "node:test";
import type { CvTold } from "../../../src/jobs/open-cv.ts";
import { howFar, whyNoFile } from "../../../src/screens/cv/file-words.ts";
import { wordsIn } from "../../../src/words.ts";

const { t } = wordsIn("en");

void test("each reason a CV did not get the file says what to do, and no other end does", () => {
  const reasons = ["fileTooBig", "fileNotCv", "fileUnopened", "fileUnread", "fileCut"] as const;
  for (const told of reasons) ok(whyNoFile(t, told)?.match(/choose it/i), told);
  ok(whyNoFile(t, "fileTooBig")?.includes("10 MB"));
  equal(whyNoFile(t, "fileStopped"), "You stopped it, so no file was added.");
  const others: readonly (CvTold | undefined)[] = ["fileAdded", "fileChanged", "lost", undefined];
  for (const told of others) equal(whyNoFile(t, told), undefined);
});

void test("a file on its way says how far it is, and never that all of it is sent", () => {
  const file = { name: "Rana.pdf" };
  equal(howFar(t, { ...file, step: "waits", share: 0 }), "Waiting for your computer.");
  ok(howFar(t, { ...file, step: "goes", share: 0.4 }).startsWith("Sent 40%."));
  ok(howFar(t, { ...file, step: "goes", share: 0.999 }).startsWith("Sent 99%."));
  ok(howFar(t, { ...file, step: "last", share: 0.9 }).includes("checks the file"));
});
