import { ChoiceGroup } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { useLocale } from "../i18n.ts";
import { daysLong } from "../format.ts";
import { SETTLE_DAYS, settleDaysOf } from "../../shared/settings.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/** When an application with no activity settles by itself, as T3 Code's threads do. */
export function SettleAfter({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { settings, choose } = state;
  return (
    <SettingsSection title={t("settings.settle.section")}>
      <SettingsRow
        heading="h3"
        title={t("settings.settle.label")}
        description={t("settings.settle.description")}
        control={
          <ChoiceGroup
            hideLabel
            label={t("settings.settle.label")}
            value={String(settleDaysOf(settings))}
            choices={SETTLE_DAYS.map((days) => ({
              value: String(days),
              label: days === 0 ? t("settings.settle.never") : daysLong(days, locale),
            }))}
            onChange={(chosen) => {
              const settleAfterDays = SETTLE_DAYS.find((days) => String(days) === chosen);
              if (settleAfterDays !== undefined) choose({ settleAfterDays });
            }}
          />
        }
      />
    </SettingsSection>
  );
}
