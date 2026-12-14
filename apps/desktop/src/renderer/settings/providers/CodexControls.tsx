import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, FolderOpen } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon, SearchPicker, TextField } from "@applycalm/ui";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import { pickerWords } from "../../picker-words.ts";

export const ITEM_CLASS =
  "flex h-8 items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-sunken";

/** One item of a picker. A name Codex gives, such as a model's, reads left to right. */
export interface Choice {
  readonly value: string;
  readonly label: string;
  readonly fromCodex?: boolean;
  /** Quiet words after the name, such as the model's own default. */
  readonly note?: string;
}

const ChoiceWords = ({ choice }: { readonly choice: Choice }) =>
  choice.fromCodex === true ? <bdi dir="ltr">{choice.label}</bdi> : <>{choice.label}</>;

/** A picker's items, each with its quiet note, and the mark of the one picked. */
export function ChoiceItems({
  choices,
  closeOnClick,
}: {
  readonly choices: readonly Choice[];
  readonly closeOnClick: boolean;
}) {
  return (
    <>
      {choices.map((choice) => (
        <Menu.RadioItem
          key={choice.value}
          value={choice.value}
          closeOnClick={closeOnClick}
          className={ITEM_CLASS}
        >
          <span className="flex-1 truncate">
            <ChoiceWords choice={choice} />
          </span>
          {choice.note === undefined ? null : (
            <span className="text-small text-ink-muted">{choice.note}</span>
          )}
          <Menu.RadioItemIndicator>
            <Icon icon={Check} />
          </Menu.RadioItemIndicator>
        </Menu.RadioItem>
      ))}
    </>
  );
}

interface ChoicePickerProps {
  readonly part: string;
  /** The name of the row it sits in. */
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly selected: string | null;
  /** The trigger's words when they are not the selected item's name. */
  readonly shown?: Choice;
  readonly onPick: (value: string) => void;
  /** Off while a sign-in or an install runs, which a new choice would start over. */
  readonly disabled: boolean;
}

/**
 * One of Codex's settings for ApplyCalm's runs, as a picker with a search box, named as its row
 * is. One width in both languages keeps the pickers of the rows on one line, mirrored.
 */
export function ChoicePicker({
  part,
  label,
  choices,
  selected,
  shown,
  onPick,
  disabled,
}: ChoicePickerProps) {
  const { t } = useTranslation();
  const current = shown ?? choices.find((choice) => choice.value === selected);
  const listed = choices.map((choice) => ({
    value: choice.value,
    label: choice.label,
    ltr: choice.fromCodex,
    note: choice.note,
  }));
  return (
    <SearchPicker
      part={part}
      label={label}
      triggerClass="inline-flex h-9 w-64 max-w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-sunken disabled:bg-sunken disabled:text-ink-muted"
      trigger={
        <>
          <span className="truncate">
            {current === undefined ? null : <ChoiceWords choice={current} />}
          </span>
          <Icon icon={ChevronDown} className="text-ink-muted" />
        </>
      }
      disabled={disabled}
      groups={[{ choices: listed, selected, onPick }]}
      words={pickerWords(t)}
      side="bottom"
      align="end"
      popupClass="mt-1 min-w-56"
    />
  );
}

interface ModelPickerProps {
  readonly overview: CodexOverview;
  readonly selected: string;
  readonly onPick: (model: string) => void;
  readonly disabled: boolean;
}

/** The model ApplyCalm's runs use: Codex's own default, or one Codex lists. */
export function ModelPicker({ overview, selected, onPick, disabled }: ModelPickerProps) {
  const { t } = useTranslation();
  const models = overview.models.map((item): Choice => ({
    value: item.id,
    label: item.displayName,
    fromCodex: true,
  }));
  const named = overview.activeModel;
  // A saved model Codex no longer lists still shows, by its id.
  const shown: Choice | undefined =
    selected === ""
      ? {
          value: "",
          label:
            named === null
              ? t("settings.providers.modelDefault")
              : t("settings.providers.modelDefaultNamed", { model: named }),
        }
      : models.some((model) => model.value === selected)
        ? undefined
        : { value: selected, label: selected, fromCodex: true };
  return (
    <ChoicePicker
      part="codex-model-picker"
      label={t("settings.providers.modelRow")}
      choices={[{ value: "", label: t("settings.providers.modelDefault") }, ...models]}
      selected={selected}
      {...(shown === undefined ? {} : { shown })}
      onPick={onPick}
      disabled={disabled}
    />
  );
}

// A quiet button that is off looks sunken, so it does not read as one the person can press.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

interface PathFieldProps {
  readonly savedPath: string;
  readonly onSave: (next: string) => void;
  readonly onBrowse: () => void;
  /** Off while a sign-in or an install runs, which a new path would start over. */
  readonly disabled: boolean;
}

/** The path of the Codex the person picked, which ApplyCalm then uses over the one it finds. */
export function PathField({ savedPath, onSave, onBrowse, disabled }: PathFieldProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(savedPath);
  const dirty = draft.trim() !== savedPath;
  return (
    <div className="flex flex-col gap-3">
      <TextField
        key={savedPath}
        label={t("settings.providers.pathLabel")}
        description={t("settings.providers.pathHelp")}
        defaultValue={savedPath}
        name="codex-binary-path"
        onChange={setDraft}
        disabled={disabled}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="small"
          disabled={!dirty || disabled}
          className={OFF}
          onClick={() => onSave(draft.trim())}
        >
          {t("settings.providers.savePath")}
        </Button>
        <Button
          size="small"
          icon={FolderOpen}
          disabled={disabled}
          className={OFF}
          onClick={onBrowse}
        >
          {t("settings.providers.browsePath")}
        </Button>
        {savedPath === "" ? null : (
          <Button size="small" disabled={disabled} className={OFF} onClick={() => onSave("")}>
            {t("settings.providers.resetPath")}
          </Button>
        )}
      </div>
    </div>
  );
}
