import type { TFunction } from "i18next";

interface Carries {
  /** The computer takes a file for a CV that it has. */
  readonly takes: boolean;
  /** It makes a new CV from a file, with a button of its own for that over the list. */
  readonly makes: boolean;
}

/** How a CV is added, and how one gets a file from this phone. */
export function addWords(t: TFunction, { takes, makes }: Carries): string {
  if (makes) return t("newCv.fileForOne");
  return takes ? t("cvs.addThereOrFile") : t("cvs.addThere");
}
