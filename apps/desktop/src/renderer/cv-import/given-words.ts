// The import's words where a CV is built with the agent, from the person's page or their answers in
// the place of files (cv-build/).
import { useTranslation } from "react-i18next";
import type { Settings } from "../../shared/settings.ts";
import { recipientOf } from "../find/recipient.ts";
import type { GivenKind, ImportView } from "./view.ts";

/** What the CV is built from, or undefined for files. */
export function givenIn(view: ImportView | undefined): GivenKind | undefined {
  if (view === undefined) return undefined;
  if (view.step === "review") return view.given;
  return "files" in view ? view.files.find(({ given }) => given !== undefined)?.given : undefined;
}

/** What a refused run says of the text it was given. */
export function useGivenRefusal() {
  const { t } = useTranslation();
  return {
    again: t("import.given.findAgain"),
    usageLimit: t("import.given.usageLimit"),
    usageLimitAt: (when: string) => t("import.given.usageLimitAt", { when }),
    stopped: t("import.given.stoppedEarly"),
    kept: t("import.given.kept"),
  };
}

/** Who gets the text at the press. */
export function useGivenNote(settings: Settings): string {
  const { t } = useTranslation();
  const { name, vendor } = recipientOf(t, settings);
  return vendor === undefined
    ? t("import.given.noteAccount", { name })
    : t("import.given.note", { vendor, name });
}
