import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import type { CvTold } from "../../../src/jobs/open-cv.ts";
import { fileCard, filled, howFar, whyNoFile } from "../../../src/screens/cv/file-words.ts";
import { wordsIn } from "../../../src/words.ts";

const { t } = wordsIn("en");

void test("each reason a CV did not get the file says what to do, and no other end does", () => {
  const reasons = [
    "fileTooBig",
    "fileNotCv",
    "fileUnopened",
    "fileUnread",
    "fileCut",
    "fileNotKept",
  ] as const;
  for (const told of reasons) ok(whyNoFile(t, told)?.match(/choose it/i), told);
  ok(whyNoFile(t, "fileTooBig")?.includes("10 MB"));
  equal(whyNoFile(t, "fileStopped"), "You stopped it, so no file was added.");
  const others: readonly (CvTold | undefined)[] = [
    "fileAdded",
    "fileHeld",
    "fileChanged",
    "lost",
    undefined,
  ];
  for (const told of others) equal(whyNoFile(t, told), undefined);
});

void test("a file on its way says how far it is, and never that all of it is sent", () => {
  const file = { name: "Rana.pdf" };
  equal(howFar(t, { ...file, step: "waits", share: 0 }, true), "Waiting for your computer.");
  ok(howFar(t, { ...file, step: "goes", share: 0.4 }, true).startsWith("Sent 40%."));
  ok(howFar(t, { ...file, step: "goes", share: 0.999 }, true).startsWith("Sent 99%."));
  const last = { ...file, step: "last", share: 0 } as const;
  ok(howFar(t, last, true).includes("is checking the file"));
  equal(howFar(t, { ...file, step: "reads", share: 0 }, false), "Reading the file.");
  // The computer can't be asked now, so nothing is said of what it does.
  for (const step of ["last", "looks"] as const)
    ok(howFar(t, { ...last, step }, false).includes("Once your computer is back"));
  // A file that goes in one part has nothing of it there before.
  deepEqual([filled(last), filled({ ...last, step: "goes", share: 0.4 })], [1, 0.4]);
});

void test("a computer too old for a file stays named as such, whatever else is under way", () => {
  const file = { name: "Rana.pdf", step: "goes", share: 0 } as const;
  for (const sending of [undefined, "send", "remove"] as const) {
    equal(fileCard({ sending, file: undefined }, false), "tooOld");
    equal(fileCard({ sending, file }, true), "pick");
  }
  equal(fileCard({ sending: "file", file }, true), "sending");
});
