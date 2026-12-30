import { ChoiceGroup } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { WEEKLY_GOALS, weeklyGoalOf } from "../../shared/settings.ts";
import { count, weekday } from "../format.ts";
import { weekStart } from "../goal/week.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { useNowToday } from "../use-now-until.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/** How many applications the person wants to send in a week, or Off for no goal. */
export function WeeklyGoal({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { settings, choose } = state;
  const day = weekday(weekStart(useNowToday(), locale), locale);
  return (
    <SettingsSection title={t("settings.goal.section")} after={<SaveFailed state={state} />}>
      <SettingsRow
        heading="h3"
        title={t("settings.goal.label")}
        description={t("settings.goal.description", { day })}
        control={
          <ChoiceGroup
            hideLabel
            label={t("settings.goal.label")}
            value={String(weeklyGoalOf(settings))}
            choices={WEEKLY_GOALS.map((goal) => ({
              value: String(goal),
              label: goal === 0 ? t("settings.goal.off") : count(goal, locale),
            }))}
            onChange={(chosen) => {
              const weeklyGoal = WEEKLY_GOALS.find((goal) => String(goal) === chosen);
              if (weeklyGoal !== undefined) choose({ weeklyGoal });
            }}
          />
        }
      />
    </SettingsSection>
  );
}
