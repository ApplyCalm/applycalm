import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Appearance, Language } from "../../shared/settings.ts";
import { ChoiceGroup } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/** Says that the person's last choice was not saved. */
export function SaveFailed({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  if (!state.saveFailed) return null;
  return (
    <p role="alert" className="px-4 text-small text-danger">
      {t("settings.saveFailed")}
    </p>
  );
}

/** Settings' General: the language of the app's screens, and their appearance (rule 24). */
export function GeneralSettings({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { settings, choose } = state;
  return (
    <SettingsSection title={t("settings.general.section")} after={<SaveFailed state={state} />}>
      <SettingsRow
        heading="h3"
        title={t("settings.language.label")}
        description={t("settings.language.description")}
        control={
          <ChoiceGroup<Language>
            hideLabel
            label={t("settings.language.label")}
            value={settings.language}
            choices={[
              { value: "en", label: t("settings.language.en") },
              { value: "ar", label: t("settings.language.ar") },
            ]}
            onChange={(language) => choose({ language })}
          />
        }
      />
      <SettingsRow
        heading="h3"
        title={t("settings.appearance.label")}
        description={t("settings.appearance.description")}
        control={
          <ChoiceGroup<Appearance>
            hideLabel
            label={t("settings.appearance.label")}
            value={settings.appearance}
            choices={[
              { value: "light", label: t("settings.appearance.light"), icon: Sun },
              { value: "dark", label: t("settings.appearance.dark"), icon: Moon },
              { value: "system", label: t("settings.appearance.system"), icon: Monitor },
            ]}
            onChange={(appearance) => choose({ appearance })}
          />
        }
      />
    </SettingsSection>
  );
}
