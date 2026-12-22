import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Appearance, Digits, Language } from "../../shared/settings.ts";
import { ChoiceGroup } from "@applycalm/ui";
import { offersDigits } from "../format.ts";
import { screenLanguages } from "../language-names.ts";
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

/** 0123 or ٠١٢٣ for the app's numbers and dates, where the language is written with both. */
function DigitsRow({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { settings, choose } = state;
  if (!offersDigits(settings.language)) return null;
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.digits.label")}
      description={t("settings.digits.description")}
      control={
        <ChoiceGroup<Digits>
          hideLabel
          label={t("settings.digits.label")}
          value={settings.digits ?? "latn"}
          choices={[
            { value: "latn", label: t("settings.digits.latn") },
            { value: "arab", label: t("settings.digits.arab") },
          ]}
          onChange={(digits) => choose({ digits })}
        />
      }
    />
  );
}

/** Settings' General: the language of the app's screens, their appearance (rule 24) and their digits. */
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
            choices={screenLanguages()}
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
      <DigitsRow state={state} />
    </SettingsSection>
  );
}
