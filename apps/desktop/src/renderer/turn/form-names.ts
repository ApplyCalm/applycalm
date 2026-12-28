// How Your turn names the forms of several employers in one line.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { isolated } from "../format.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { useLocale } from "../i18n.ts";

/** Names a row by its employer, and by its job too where another row has the same employer. */
export function useName(rows: readonly WaitingJob[]): (row: WaitingJob) => string {
  const { t } = useTranslation();
  return useCallback(
    ({ company, role }) => {
      if (company === "") return isolated(role);
      const twice = rows.filter((row) => row.company === company).length > 1;
      return twice
        ? t("turn.together.jobAt", { company: isolated(company), role: isolated(role) })
        : isolated(company);
    },
    [rows, t],
  );
}

/** Names the forms of `asks` in the language's own list. */
export function useNames(rows: readonly WaitingJob[]): (asks: readonly AskedQuestion[]) => string {
  const locale = useLocale();
  const name = useName(rows);
  return (asks) => {
    const own = rows.filter(({ id }) => asks.some(({ application }) => application === id));
    return new Intl.ListFormat(locale, { type: "conjunction" }).format(own.map(name));
  };
}
