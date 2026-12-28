import type { Preferences } from "@applycalm/core/preferences";
import { useTranslation } from "react-i18next";
import type { SettingsState } from "../use-settings.ts";
import { FormPage } from "./FormPage.tsx";
import { PreferenceFields } from "./PreferenceFields.tsx";
import { readPreferences } from "@applycalm/core/preference-form";
import { type Save, SaveRow, useSubmit } from "./use-submit.tsx";

interface PreferencesFormProps {
  readonly route: string;
  readonly preferences: Preferences | undefined;
  readonly state: SettingsState;
  readonly save: Save<Preferences>;
}

/** What the person looks for, as a form of My profile. */
export function PreferencesForm({ route, preferences, state, save }: PreferencesFormProps) {
  const { t } = useTranslation();
  const { problems, failed, onSubmit } = useSubmit(readPreferences, save);
  return (
    <FormPage
      route={route}
      current="profile"
      state={state}
      title={t("preferences.title")}
      onSubmit={onSubmit}
    >
      <PreferenceFields preferences={preferences} problems={problems} />
      <SaveRow label={t("preferences.save")} failed={failed} />
    </FormPage>
  );
}
