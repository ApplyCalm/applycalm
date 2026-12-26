// The words of the report's dialog that depend on what the app found or did.
import type { TFunction } from "i18next";
import type { PrivateKind } from "../../shared/problem-report.ts";
import type { Outcome } from "./use-report.ts";

export function privateWords(t: TFunction, kind: PrivateKind): string {
  const words: Record<PrivateKind, string> = {
    name: t("report.kinds.name"),
    email: t("report.kinds.email"),
    phone: t("report.kinds.phone"),
    key: t("report.kinds.key"),
    link: t("report.kinds.link"),
    path: t("report.kinds.path"),
    company: t("report.kinds.company"),
  };
  return words[kind];
}

interface Said {
  readonly words: string;
  /** Something the person has to do again or another way. */
  readonly trouble: boolean;
}

/** What to say after a press. A missing title is said under its own field. */
export function outcomeWords(t: TFunction, outcome: Exclude<Outcome, "untitled">): Said {
  const words: Record<typeof outcome, Said> = {
    whole: { words: t("report.opened"), trouble: false },
    pasting: { words: t("report.openedPasting"), trouble: false },
    copied: { words: t("report.copied"), trouble: false },
    readFirst: { words: t("report.readFirst"), trouble: true },
    noBrowser: { words: t("report.noBrowser"), trouble: true },
    noCopy: { words: t("report.noCopy"), trouble: true },
    notCopied: { words: t("report.notCopied"), trouble: true },
    failed: { words: t("report.failed"), trouble: true },
  };
  return words[outcome];
}
