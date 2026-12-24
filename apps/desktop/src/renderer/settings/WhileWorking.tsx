import { ChoiceGroup } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { choicesOf } from "../../shared/choices.ts";
import { keepsAwake, type NoticeMode, noticesOf } from "../../shared/settings.ts";
import { StepModePicker } from "../StepModePicker.tsx";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/** What the app does while the agent works: how it tells of what waits, and the computer's sleep. */
export function WhileWorking({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { settings, choose } = state;
  return (
    <SettingsSection title={t("settings.working.section")} after={<SaveFailed state={state} />}>
      <SettingsRow
        heading="h3"
        title={t("stepMode.default")}
        description={t("stepMode.defaultNote")}
        control={
          <StepModePicker
            place="settings"
            mode={choicesOf(settings).stepMode}
            onPick={(stepMode) => choose({ stepMode })}
          />
        }
      />
      <SettingsRow
        heading="h3"
        title={t("settings.notices.label")}
        description={t("settings.notices.description")}
        control={
          <ChoiceGroup<NoticeMode>
            hideLabel
            label={t("settings.notices.label")}
            value={noticesOf(settings)}
            choices={[
              { value: "off", label: t("settings.notices.off") },
              { value: "banner", label: t("settings.notices.banner") },
              { value: "sound", label: t("settings.notices.sound") },
              { value: "both", label: t("settings.notices.both") },
            ]}
            onChange={(notices) => choose({ notices })}
          />
        }
      />
      <SettingsRow
        heading="h3"
        title={t("settings.keepAwake.label")}
        description={t("settings.keepAwake.description")}
        control={
          <ChoiceGroup<"on" | "off">
            hideLabel
            label={t("settings.keepAwake.label")}
            value={keepsAwake(settings) ? "on" : "off"}
            choices={[
              { value: "on", label: t("settings.keepAwake.on") },
              { value: "off", label: t("settings.keepAwake.off") },
            ]}
            onChange={(choice) => choose({ keepAwake: choice === "on" })}
          />
        }
      />
    </SettingsSection>
  );
}
