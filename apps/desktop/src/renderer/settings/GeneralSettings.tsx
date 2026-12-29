import { ListChecks, Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ActivityView, Appearance, Digits, Language } from "../../shared/settings.ts";
import { ChoiceGroup, FOCUS, Icon } from "@applycalm/ui";
import { offersDigits } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { screenLanguages } from "../language-names.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import {
  AnnouncementsRow,
  AskRows,
  MessageRows,
  ReadingRows,
  ThemeRow,
  TimeFormatRow,
  WhileWorkingRow,
} from "./ChoiceRows.tsx";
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

interface RowProps {
  readonly state: SettingsState;
}

export function LanguageRow({ state: { settings, choose } }: RowProps) {
  const { t } = useTranslation();
  return (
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
  );
}

export function AppearanceRow({ state: { settings, choose } }: RowProps) {
  const { t } = useTranslation();
  return (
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
  );
}

/** 0123 or ٠١٢٣ for the app's numbers and dates, where the language is written with both. */
function DigitsRow({ state }: RowProps) {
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

/** How much each run in an application's activity shows, as T3 Code's tool-call display. */
function ActivitySection({ state }: RowProps) {
  const { t } = useTranslation();
  const { settings, choose } = state;
  return (
    <SettingsSection title={t("settings.activity.section")}>
      <SettingsRow
        heading="h3"
        title={t("settings.activity.label")}
        description={t("settings.activity.description")}
        control={
          <ChoiceGroup<ActivityView>
            hideLabel
            label={t("settings.activity.label")}
            value={settings.activity ?? "simple"}
            choices={[
              { value: "simple", label: t("settings.activity.simple") },
              { value: "detailed", label: t("settings.activity.detailed") },
            ]}
            onChange={(activity) => choose({ activity })}
          />
        }
      />
    </SettingsSection>
  );
}

/** The way back to the steps a new data folder opens on (PRD, Journey A). */
function SetupRow() {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <SettingsRow
      heading="h3"
      part="setup"
      title={t("setup.name")}
      description={t("setup.again")}
      control={
        <a
          href={`${base}setup`}
          className={`inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong bg-raised px-2 text-small text-ink hover:bg-lit ${FOCUS}`}
        >
          <Icon icon={ListChecks} />
          {t("setup.open")}
        </a>
      }
    />
  );
}

/**
 * Settings' General: the language of the app's screens, their appearance (rule 24), how they read
 * and move, how numbers and times are written, the set-up, how much of the agent's
 * activity shows, what sends a message and what asks first.
 */
export function GeneralSettings({ state }: RowProps) {
  const { t } = useTranslation();
  return (
    <>
      <SettingsSection title={t("settings.general.section")}>
        <LanguageRow state={state} />
        <AppearanceRow state={state} />
        <ThemeRow state={state} />
        <ReadingRows state={state} />
        <DigitsRow state={state} />
        <TimeFormatRow state={state} />
        <SetupRow />
      </SettingsSection>
      <ActivitySection state={state} />
      <SettingsSection title={t("settings.general.messages")}>
        <MessageRows state={state} />
        <WhileWorkingRow state={state} />
      </SettingsSection>
      <SettingsSection title={t("settings.general.screenReader")}>
        <AnnouncementsRow state={state} />
      </SettingsSection>
      <SettingsSection
        title={t("settings.general.asks")}
        description={t("settings.general.asksNote")}
      >
        <AskRows state={state} />
      </SettingsSection>
    </>
  );
}
