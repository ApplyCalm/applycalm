// What the feed and a screen reader say of a problem the agent met with ApplyCalm's own tools.
import type { ProblemKind } from "@applycalm/core/tool-problem";
import type { TFunction } from "i18next";

/** What went wrong, after the line that says the agent met a problem. */
export function problemWords(t: TFunction, problem: ProblemKind): string {
  const met: Record<ProblemKind, string> = {
    failed: t("feed.problemFailed"),
    wrong_answer: t("feed.problemWrong"),
    cannot: t("feed.problemCannot"),
    unclear: t("feed.problemUnclear"),
  };
  return met[problem];
}
