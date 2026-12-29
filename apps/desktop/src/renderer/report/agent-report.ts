// The report of a problem the agent picked from fixed lists (ac_problem_report), in the app's own
// words. No word of the agent, of a page or of the person has a way in (PRIVACY.md).
import type { ProblemKind, ToolProblem } from "@applycalm/core/tool-problem";
import type { TFunction } from "i18next";
import { NO_REPORT, type ReportDraft } from "./draft.ts";

export function agentReport(t: TFunction, { tool, problem }: ToolProblem): ReportDraft {
  const about = { tool: tool === "other" ? t("report.agent.tools") : tool };
  const titles: Record<ProblemKind, string> = {
    failed: t("report.agent.failed", about),
    wrong_answer: t("report.agent.wrong", about),
    cannot: t("report.agent.cannot", about),
    unclear: t("report.agent.unclear", about),
  };
  // The names of both choices stay as the tool has them, so whoever reads the issue finds them.
  return {
    ...NO_REPORT,
    title: titles[problem],
    happened: t("report.agent.happened", { tool, problem }),
  };
}
