import { ChoiceGroup } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { useLocale } from "../i18n.ts";
import { daysLong } from "../format.ts";
import { FOLLOW_UP_DAYS } from "../../shared/choices.ts";
import { followUpDaysOf } from "../../shared/settings.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/** How long after an application is sent its follow-up reminder comes, or Off for none. */
export function FollowUpAfter({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { settings, choose } = state;
  return (
    <SettingsSection title={t("settings.followUp.section")}>
      <SettingsRow
        heading="h3"
        title={t("settings.followUp.label")}
        description={t("settings.followUp.description")}
        control={
          <ChoiceGroup
            hideLabel
            label={t("settings.followUp.label")}
            value={String(followUpDaysOf(settings))}
            choices={FOLLOW_UP_DAYS.map((days) => ({
              value: String(days),
              label: days === 0 ? t("settings.followUp.off") : daysLong(days, locale),
            }))}
            onChange={(chosen) => {
              const followUpAfterDays = FOLLOW_UP_DAYS.find((days) => String(days) === chosen);
              if (followUpAfterDays !== undefined) choose({ followUpAfterDays });
            }}
          />
        }
      />
    </SettingsSection>
  );
}
