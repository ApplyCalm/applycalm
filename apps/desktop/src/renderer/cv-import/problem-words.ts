// What Save cannot take in a field of the import's review, in the person's language.
import { useTranslation } from "react-i18next";
import { count, year } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { FieldProblem } from "@applycalm/core/import-read";

/** Gives the words of a problem, or undefined for a field with none. */
export function useProblemWords(): (problem: FieldProblem | undefined) => string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  return (problem) => {
    if (problem === undefined) return undefined;
    if (problem === "required") return t("form.required");
    if (problem === "year") return t("form.year", { example: year(2022, locale) });
    if (problem === "toBeforeFrom") return t("import.given.endBeforeStart");
    const max = count(problem.max, locale);
    // Each limit's words by its whole key, so every message is found where it is used.
    const words: Record<typeof problem.over, string> = {
      text: t("form.tooLong", { max }),
      line: t("import.lineTooLong", { max }),
      lines: t("import.tooManyLines", { max }),
      skill: t("import.skillTooLong", { max }),
      skills: t("import.tooManySkills", { max }),
    };
    return words[problem.over];
  };
}
