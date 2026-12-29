// The agent met a problem with ApplyCalm's own tools (ac_problem_report). Its line opens a report of
// it, which the person reads and sends themselves or leaves. Nothing waits for them.
import { Button, Icon } from "@applycalm/ui";
import { Bug } from "lucide-react";
import { use, useId } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import { agentReport } from "../report/agent-report.ts";
import { ReportContext } from "../report/report-context.ts";
import type { ToolProblemItem } from "./agent-items.ts";
import { problemWords } from "./problem-words.ts";
import { When } from "./When.tsx";

export function ToolProblemLine({ item }: { readonly item: ToolProblemItem }) {
  const { t } = useTranslation();
  const { startFrom } = use(ReportContext);
  const { at, tool, problem } = item;
  const id = useId();
  return (
    <div data-part="tool-problem" className="flex items-baseline gap-2 text-small">
      <When at={at} />
      <Icon icon={Bug} className="mt-0.5 self-start text-ink-muted" />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <div className="flex flex-col gap-1 text-pretty">
          <p id={id}>
            {t("feed.problem")} {problemWords(t, problem)}
            {tool === "other" ? null : <span className="text-ink-muted"> {isolated(tool)}</span>}
          </p>
          <p className="text-ink-muted">
            {t("feed.problemCalm")} {t("feed.problemNext")}
          </p>
        </div>
        <Button
          size="small"
          aria-describedby={id}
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
