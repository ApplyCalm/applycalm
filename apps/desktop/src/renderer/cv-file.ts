// Whose file of a CV goes to an employer, as the ready card, the approved CV and the record name it.
import { cvFileShown, isOwnCv, MADE_DOCX } from "@applycalm/core/approved-files";
import type { TFunction } from "i18next";
import type { NamedCvFile } from "./preview/cv-model.ts";

/** The approved or attached `file`, by the name the employer sees and by who made it. */
export function namedCvFile(file: string): NamedCvFile {
  const name = cvFileShown(file);
  if (isOwnCv(file)) return { name, whose: "own" };
  return { name, whose: file === MADE_DOCX ? "madeWord" : "madePdf" };
}

/** Who made the file, in the words of the choice between them. */
export function whoseWord(t: TFunction, whose: NamedCvFile["whose"]): string {
  if (whose === "own") return t("sentFile.own");
  return whose === "madeWord" ? t("sentFile.madeWord") : t("sentFile.made");
}
