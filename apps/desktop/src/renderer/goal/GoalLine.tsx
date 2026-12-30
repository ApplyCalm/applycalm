// How far the person is with their goal for the week (DESIGN.md, A goal for the week).
import { Icon } from "@applycalm/ui";
import { Target } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type Settings, weeklyGoalOf } from "../../shared/settings.ts";
import { count } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { useLocale } from "../i18n.ts";
import { useNowToday } from "../use-now-until.ts";
import { sentSince, weekStart } from "./week.ts";

export function GoalLine({ settings }: { readonly settings: Settings }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { sent } = useFrameData();
  const now = useNowToday();
  const goal = weeklyGoalOf(settings);
  if (goal === 0 || sent === undefined) return null;
  const done = sentSince(sent, weekStart(now, locale));
  const reached = done >= goal;
  const n = count(done, locale);
  return (
    <p data-part="week-goal" className="flex items-start gap-2 text-body text-pretty">
      <Icon icon={Target} className={`mt-1 ${reached ? "text-success" : "text-ink-muted"}`} />
      {reached ? t("goal.reached", { n }) : t("goal.short", { n, goal: count(goal, locale) })}
    </p>
  );
}
