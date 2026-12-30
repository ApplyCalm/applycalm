import { ChoiceGroup } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { AGENTS_AT_ONCE, choicesOf } from "../../shared/choices.ts";
import { keepsAwake, type NoticeMode, noticesOf } from "../../shared/settings.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { StepModePicker } from "../StepModePicker.tsx";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/** A row whose control is On or Off. */
export function OnOffRow(props: {
  readonly title: string;
  readonly description: string;
  readonly on: string;
  readonly off: string;
  readonly value: boolean;
  readonly onChange: (on: boolean) => void;
  readonly disabled?: boolean;
}) {
  const { title, description, on, off, value, onChange, disabled = false } = props;
  return (
    <SettingsRow
      heading="h3"
      title={title}
      description={description}
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={title}
          disabled={disabled}
          value={value ? "on" : "off"}
          choices={[
            { value: "on", label: on },
            { value: "off", label: off },
          ]}
          onChange={(choice) => onChange(choice === "on")}
        />
      }
    />
  );
}

/** How many applications the agent works on side by side. */
function AtOnceRow({ settings, choose }: Pick<SettingsState, "settings" | "choose">) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.atOnce.label")}
      description={t("settings.atOnce.description")}
      control={
        <ChoiceGroup
          hideLabel
          label={t("settings.atOnce.label")}
          value={String(choicesOf(settings).agentsAtOnce)}
          choices={AGENTS_AT_ONCE.map((agents) => ({
            value: String(agents),
            label: count(agents, locale),
          }))}
          onChange={(chosen) => {
            const agentsAtOnce = AGENTS_AT_ONCE.find((agents) => String(agents) === chosen);
            if (agentsAtOnce !== undefined) choose({ agentsAtOnce });
          }}
        />
      }
    />
  );
}

/** What the app does while the agent works: how it tells of what waits, and the computer's sleep. */
export function WhileWorking({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { settings, choose } = state;
  return (
    <SettingsSection title={t("settings.working.section")} after={<SaveFailed state={state} />}>
      <SettingsRow
        heading="h3"
        title={t("stepMode.title")}
        description={t("stepMode.defaultNote")}
        control={
          <StepModePicker
            place="settings"
            mode={choicesOf(settings).stepMode}
            onPick={(stepMode) => choose({ stepMode })}
          />
        }
      />
      <AtOnceRow settings={settings} choose={choose} />
      <OnOffRow
        title={t("settings.others.label")}
        description={t("settings.others.description")}
        on={t("settings.others.on")}
        off={t("settings.others.off")}
        value={choicesOf(settings).looksAtOthers}
        onChange={(looksAtOthers) => choose({ looksAtOthers })}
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
      <OnOffRow
        title={t("settings.keepAwake.label")}
        description={t("settings.keepAwake.description")}
        on={t("settings.keepAwake.on")}
        off={t("settings.keepAwake.off")}
        value={keepsAwake(settings)}
        onChange={(keepAwake) => choose({ keepAwake })}
      />
    </SettingsSection>
  );
}
