// The computer's one import as a row of a list: in Needs you and over the CVs.
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import type { TFunction } from "i18next";
import { isolated } from "../../isolated.ts";

export type ImportTold = NonNullable<NeedsYou["cvImport"]>;

/** The phone's file is there for the person to go on with, or what the AI found in it. */
export const waitsForPerson = (told: ImportTold | undefined): boolean =>
  told?.kind === "file" || told?.kind === "review";

interface ImportRow {
  readonly label: string;
  /** How far the import is, where there is one. */
  readonly note: string | undefined;
}

export function importRow(t: TFunction, told: ImportTold | undefined): ImportRow {
  const label = told?.kind === "review" ? t("newCv.review.title") : t("newCv.open");
  if (told?.kind === "other") return { label, note: t("newCv.other") };
  if (told?.file === undefined) return { label, note: undefined };
  const file = { file: isolated(told.file) };
  if (told.kind === "reading") return { label, note: t("newCv.now.reading", file) };
  return {
    label,
    note: told.kind === "review" ? t("newCv.now.review", file) : t("newCv.now.file", file),
  };
}
