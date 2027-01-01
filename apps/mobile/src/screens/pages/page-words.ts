// What a screen reader says of a page of a CV's file: its words, or where they can be read.
import type { PagePicture } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";

export function pageWords(
  t: TFunction,
  { text, onFirst }: Pick<PagePicture, "text" | "onFirst">,
  place: { readonly at: number; readonly of: number },
): string {
  if (onFirst !== true)
    return text === "" ? t("job.pages.silent", place) : `${t("pdf.page", place)}. ${text}`;
  return text === "" ? t("job.pages.onFirst", place) : `${t("job.pages.whole", place)} ${text}`;
}
