import type { TFunction } from "i18next";

/** How a CV is added, and how one gets a file from this phone where the computer `takes` one. */
export const addWords = (t: TFunction, takes: boolean): string =>
  takes ? t("cvs.addThereOrFile") : t("cvs.addThere");
