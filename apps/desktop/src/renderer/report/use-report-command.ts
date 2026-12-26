import { Bug } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import type { Command } from "../frame/Commands.tsx";
import { ReportContext } from "./report-context.ts";

/** Report a problem in the command palette, where T3 Code has "Triage an issue". */
export function useReportCommand(): Command {
  const { t } = useTranslation();
  const { start } = use(ReportContext);
  return { label: t("settings.data.report"), icon: Bug, terms: t("report.terms"), run: start };
}
