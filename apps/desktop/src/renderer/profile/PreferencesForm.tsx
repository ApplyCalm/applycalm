import type { Preferences } from "@applycalm/core/preferences";
import { useTranslation } from "react-i18next";
import type { Marked } from "../../shared/profile.ts";
import type { SettingsState } from "../use-settings.ts";
import { FormPage } from "./FormPage.tsx";
import { PreferenceFields } from "./PreferenceFields.tsx";
import { readPreferences } from "@applycalm/core/preference-form";
import { type Save, SaveRow } from "./use-submit.tsx";
import { type Opened, useRowForm } from "./use-row-form.tsx";

interface PreferencesFormProps {
  readonly route: string;
  readonly preferences: Preferences | undefined;
  readonly state: SettingsState;
  readonly opened: Opened;
  readonly save: Save<Marked<Preferences>>;
}

/** What the person looks for, as a form of My profile. */
export function PreferencesForm({ route, preferences, state, opened, save }: PreferencesFormProps) {
  const { t } = useTranslation();
  const { problems, failed, onSubmit, clash } = useRowForm(readPreferences, save, opened);
  return (
    <FormPage
      route={route}
      current="profile"
      state={state}
      title={t("preferences.title")}
      onSubmit={onSubmit}
    >
      <PreferenceFields preferences={preferences} problems={problems} />
      {clash}
      <SaveRow label={t("preferences.save")} failed={failed} />
    </FormPage>
  );
}
