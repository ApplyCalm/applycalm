// The agent met a problem with ApplyCalm's own tools (ac_problem_report). Its line opens a report of
// it, which the person reads and sends themselves or leaves. Nothing waits for them.
import type { ProblemKind } from "@applycalm/core/tool-problem";
import { Button, Icon } from "@applycalm/ui";
import { Bug } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import { agentReport } from "../report/agent-report.ts";
import { ReportContext } from "../report/report-context.ts";
import type { ToolProblemItem } from "./agent-items.ts";
import { When } from "./When.tsx";

export function ToolProblemLine({ item }: { readonly item: ToolProblemItem }) {
  const { t } = useTranslation();
  const { startFrom } = use(ReportContext);
  const { at, tool, problem } = item;
  const met: Record<ProblemKind, string> = {
    failed: t("feed.problemFailed"),
    wrong_answer: t("feed.problemWrong"),
    cannot: t("feed.problemCannot"),
    unclear: t("feed.problemUnclear"),
  };
  return (
    <div data-part="tool-problem" className="flex items-baseline gap-2 text-small">
      <When at={at} />
      <Icon icon={Bug} className="mt-0.5 self-start text-ink-muted" />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <div className="flex flex-col gap-1 text-pretty">
          <p>
            {t("feed.problem")} {met[problem]}
          </p>
          <p className="text-ink-muted">{t("feed.problemNext")}</p>
        </div>
        <Button
          size="small"
          onClick={() =>
            startFrom(`${at.getTime()} ${tool} ${problem}`, agentReport(t, { tool, problem }))
          }
        >
          {t("feed.problemRead")}
        </Button>
      </div>
    </div>
  );
}
