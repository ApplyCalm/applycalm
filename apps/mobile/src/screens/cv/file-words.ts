// What the phone says of a file on its way to a CV, and of one that did not get there.
import { CV_FILE_BYTES_MAX } from "@applycalm/core/phone-link/cvs";
import type { TFunction } from "i18next";
import type { FileSent } from "../../jobs/cv-file.ts";
import type { CvTold } from "../../jobs/open-cv.ts";

/** The largest file, as the words name it. */
export const MOST_MB = CV_FILE_BYTES_MAX / 1024 / 1024;

/** Why the CV did not get the file, where the person can pick one again. The button stands under it. */
export function whyNoFile(t: TFunction, told: CvTold | undefined): string | undefined {
  if (told === "fileTooBig") return t("cvs.file.tooBig", { size: MOST_MB });
  if (told === "fileNotCv") return t("cvs.file.notCv");
  if (told === "fileUnopened") return t("cvs.file.unopened");
  if (told === "fileUnread") return t("cvs.file.unread");
  if (told === "fileStopped") return t("cvs.file.stopped");
  return told === "fileCut" ? t("cvs.file.cut") : undefined;
}

/** How far a file on its way is. */
export function howFar(t: TFunction, { step, share }: FileSent): string {
  if (step === "waits") return t("cvs.file.waits");
  if (step === "last") return t("cvs.file.last");
  return t("cvs.file.goes", { percent: Math.floor(share * 100) });
}
