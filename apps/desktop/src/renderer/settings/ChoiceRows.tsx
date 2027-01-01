// General's rows for how the app reads, moves, writes the time, sends and asks: T3 Code's
// Appearance and General settings of the same names (AppearanceSettingsPanel.tsx,
// SettingsPanels.tsx), each with all its choices in view.
import { type Choice, ChoiceGroup } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { type Choices, choicesOf, THEMES } from "../../shared/choices.ts";
import { isolated } from "../format.ts";
import { onMac } from "../shortcuts.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";

interface RowsProps {
  readonly state: SettingsState;
}

interface ChoiceRowProps<V extends string> {
  readonly label: string;
  readonly description: string;
  readonly choices: readonly Choice<V>[];
  readonly value: V;
  readonly onChange: (value: V) => void;
}

export function ChoiceRow<V extends string>({ label, description, ...choice }: ChoiceRowProps<V>) {
  return (
    <SettingsRow
      heading="h3"
      title={label}
      description={description}
      control={<ChoiceGroup<V> hideLabel label={label} {...choice} />}
    />
  );
}

/** A theme's name after a spot of its button's colour, which the theme's own tokens colour. */
function ThemeName({ theme, name }: { readonly theme: Choices["theme"]; readonly name: string }) {
  return (
    <span className="flex items-center gap-2">
      <span data-theme={theme} className="size-3 rounded-full bg-action" />
      {name}
    </span>
  );
}

/** The colours of the app's own screens, in light and in dark. */
export function ThemeRow({ state }: RowsProps) {
  const { t } = useTranslation();
  const names = {
    paper: t("settings.theme.paper"),
    slate: t("settings.theme.slate"),
    pine: t("settings.theme.pine"),
    plum: t("settings.theme.plum"),
  };
  return (
    <ChoiceRow<Choices["theme"]>
      label={t("settings.theme.label")}
      description={t("settings.theme.description")}
      value={choicesOf(state.settings).theme}
      choices={THEMES.map((theme) => ({
        value: theme,
        label: <ThemeName theme={theme} name={names[theme]} />,
      }))}
      onChange={(theme) => state.choose({ theme })}
    />
  );
}

/** Text size, contrast and motion. */
export function ReadingRows({ state }: RowsProps) {
  const { t } = useTranslation();
  const { textSize, contrast, motion } = choicesOf(state.settings);
  return (
    <>
      <ChoiceRow<Choices["textSize"]>
        label={t("settings.textSize.label")}
        description={t("settings.textSize.description")}
        value={textSize}
        choices={[
          { value: "standard", label: t("settings.textSize.standard") },
          { value: "large", label: t("settings.textSize.large") },
          { value: "larger", label: t("settings.textSize.larger") },
        ]}
        onChange={(next) => state.choose({ textSize: next })}
      />
      <ChoiceRow<Choices["contrast"]>
        label={t("settings.contrast.label")}
        description={t("settings.contrast.description")}
        value={contrast}
        choices={[
          { value: "standard", label: t("settings.contrast.standard") },
          { value: "more", label: t("settings.contrast.more") },
        ]}
        onChange={(next) => state.choose({ contrast: next })}
      />
      <ChoiceRow<Choices["motion"]>
        label={t("settings.motion.label")}
        description={t("settings.motion.description")}
        value={motion}
        choices={[
          { value: "system", label: t("settings.motion.system") },
          { value: "less", label: t("settings.motion.less") },
        ]}
        onChange={(next) => state.choose({ motion: next })}
      />
    </>
  );
}

export function TimeFormatRow({ state }: RowsProps) {
  const { t } = useTranslation();
  return (
    <ChoiceRow<Choices["timeFormat"]>
      label={t("settings.timeFormat.label")}
      description={t("settings.timeFormat.description")}
      value={choicesOf(state.settings).timeFormat}
      choices={[
        { value: "language", label: t("settings.timeFormat.language") },
        { value: "12", label: t("settings.timeFormat.h12") },
        { value: "24", label: t("settings.timeFormat.h24") },
      ]}
      onChange={(timeFormat) => state.choose({ timeFormat })}
    />
  );
}

/** The key that sends a message, which T3 Code offers in the same three forms. */
export function MessageRows({ state }: RowsProps) {
  const { t } = useTranslation();
  const mod = onMac() ? "⌘" : t("frame.keyCtrl");
  const keys = isolated(t("settings.sendKey.mod", { mod }));
  return (
    <ChoiceRow<Choices["sendKey"]>
      label={t("settings.sendKey.label")}
      description={t("settings.sendKey.description")}
      value={choicesOf(state.settings).sendKey}
      choices={[
        { value: "enter", label: t("settings.sendKey.enter") },
        { value: "modEnterForLines", label: t("settings.sendKey.forLines", { keys }) },
        { value: "modEnter", label: keys },
      ]}
      onChange={(sendKey) => state.choose({ sendKey })}
    />
  );
}

/** What a message does while the agent works, with the keys that do the other for one message. */
export function WhileWorkingRow({ state }: RowsProps) {
  const { t } = useTranslation();
  const { sendKey, whileWorking } = choicesOf(state.settings);
  const mod = onMac() ? "⌘" : t("frame.keyCtrl");
  const keys = isolated(t("settings.sendKey.mod", { mod }));
  const shifted = isolated(t("settings.sendKey.modShift", { mod }));
  const says = {
    enter: t("settings.whileWorking.description", { keys }),
    modEnterForLines: t("settings.whileWorking.byLines", { one: keys, other: shifted }),
    modEnter: t("settings.whileWorking.description", { keys: shifted }),
  };
  return (
    <ChoiceRow<Choices["whileWorking"]>
      label={t("settings.whileWorking.label")}
      description={says[sendKey]}
      value={whileWorking}
      choices={[
        { value: "now", label: t("settings.whileWorking.now") },
        { value: "queue", label: t("settings.whileWorking.queue") },
      ]}
      onChange={(next) => state.choose({ whileWorking: next })}
    />
  );
}

/** What a screen reader hears of the open application by itself. */
export function AnnouncementsRow({ state }: RowsProps) {
  const { t } = useTranslation();
  return (
    <ChoiceRow<Choices["announcements"]>
      label={t("settings.announcements.label")}
      description={t("settings.announcements.description")}
      value={choicesOf(state.settings).announcements}
      choices={[
        { value: "status", label: t("settings.announcements.status") },
        { value: "messages", label: t("settings.announcements.messages") },
        { value: "everything", label: t("settings.announcements.everything") },
      ]}
      onChange={(announcements) => state.choose({ announcements })}
    />
  );
}

/** What asks first. A question that guards a person's details or profile is not among them. */
export function AskRows({ state }: RowsProps) {
  const { t } = useTranslation();
  const { askBeforeArchive, askBeforeForget } = choicesOf(state.settings);
  const choices = [
    { value: "ask", label: t("settings.askBefore.ask") },
    { value: "dont", label: t("settings.askBefore.dont") },
  ] as const;
  return (
    <>
      <ChoiceRow<"ask" | "dont">
        label={t("settings.askBefore.archive")}
        description={t("settings.askBefore.archiveNote")}
        value={askBeforeArchive ? "ask" : "dont"}
        choices={choices}
        onChange={(next) => state.choose({ askBeforeArchive: next === "ask" })}
      />
      <ChoiceRow<"ask" | "dont">
        label={t("settings.askBefore.forget")}
        description={t("settings.askBefore.forgetNote")}
        value={askBeforeForget ? "ask" : "dont"}
        choices={choices}
        onChange={(next) => state.choose({ askBeforeForget: next === "ask" })}
      />
    </>
  );
}
