// What the phone says of a file on its way to a CV, and of one that did not get there.
import { CV_FILE_BYTES_MAX } from "@applycalm/core/phone-link/cvs";
import type { TFunction } from "i18next";
import type { FileSent } from "../../jobs/cv-file.ts";
import type { CvShown, CvTold } from "../../jobs/open-cv.ts";

/** The largest file, as the words name it. */
export const MOST_MB = CV_FILE_BYTES_MAX / 1024 / 1024;

/** What stands in the card for the person's own file: the file on its way, that the computer is from
 * before it could take one, or the button that picks one. `carries` is what the last computer the phone
 * reached can do, so a lost connection or another press changes nothing about it. */
export function fileCard(
  { sending, file }: Pick<CvShown, "sending" | "file">,
  carries: boolean,
): "sending" | "tooOld" | "pick" {
  if (sending === "file" && file !== undefined) return "sending";
  return carries ? "pick" : "tooOld";
}

/** Why the CV did not get the file, where the person can pick one again. The button stands under it. */
export function whyNoFile(t: TFunction, told: CvTold | undefined): string | undefined {
  if (told === "fileTooBig") return t("cvs.file.tooBig", { size: MOST_MB });
  if (told === "fileNotCv") return t("cvs.file.notCv");
  if (told === "fileUnopened") return t("cvs.file.unopened");
  if (told === "fileUnread") return t("cvs.file.unread");
  if (told === "fileStopped") return t("cvs.file.stopped");
  if (told === "fileNotKept") return t("cvs.file.notKept");
  return told === "fileCut" ? t("cvs.file.cut") : undefined;
}

/** How far a file on its way is. `connected` says whether the phone reaches the computer. */
export function howFar(t: TFunction, { step, share }: FileSent, connected: boolean): string {
  if (step === "reads") return t("cvs.file.reads");
  if (step === "waits") return t("cvs.file.waits");
  if (step === "goes") return t("cvs.file.goes", { percent: Math.floor(share * 100) });
  // Only the CV tells what became of it now, and the phone reads that from the computer.
  if (!connected) return t("cvs.file.later");
  return step === "last" ? t("cvs.file.last") : t("cvs.file.looks");
}

/** How much of the line is full. The last part has no share of its own, as nothing tells how far the
 * check is. */
export const filled = ({ step, share }: FileSent): number => (step === "last" ? 1 : share);
