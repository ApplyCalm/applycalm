import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, FolderOpen } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon, TextField } from "@applycalm/ui";
import type { CodexOverview } from "../../../shared/settings-info.ts";

export const ITEM_CLASS =
  "flex h-8 cursor-default items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-sunken";

/** One item of a picker. A name Codex gives, such as a model's, reads left to right. */
export interface Choice {
  readonly value: string;
  readonly label: string;
  readonly fromCodex?: boolean;
  /** Quiet words after the name, such as the model's own default. */
  readonly note?: string;
}

export const ChoiceWords = ({ choice }: { readonly choice: Choice }) =>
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
  readonly choices: readonly Choice[];
  readonly selected: string | null;
  /** The trigger's words when they are not the selected item's name. */
  readonly shown?: Choice;
  readonly onPick: (value: string) => void;
  /** Off while a sign-in or an install runs, which a new choice would start over. */
  readonly disabled: boolean;
}

/**
 * One of Codex's settings for ApplyCalm's runs, as a menu. The row's group names the picker, so the
 * picker's own name is the words it shows. One width in both languages keeps the pickers of the
 * rows on one line, mirrored.
 */
export function ChoicePicker({
  part,
  choices,
  selected,
  shown,
  onPick,
  disabled,
}: ChoicePickerProps) {
  const current = shown ?? choices.find((choice) => choice.value === selected);
  return (
    <Menu.Root>
      <Menu.Trigger
        data-part={part}
        disabled={disabled}
        className={`inline-flex h-9 w-64 max-w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-sunken disabled:bg-sunken disabled:text-ink-muted ${FOCUS}`}
      >
        <span className="truncate">
          {current === undefined ? null : <ChoiceWords choice={current} />}
        </span>
        <Icon icon={ChevronDown} className="text-ink-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" className="z-30">
          <Menu.Popup className="mt-1 max-h-64 min-w-56 overflow-y-auto rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none">
            <Menu.RadioGroup
              value={selected}
              onValueChange={(value: unknown) => {
                if (typeof value === "string") onPick(value);
              }}
            >
              <ChoiceItems choices={choices} closeOnClick />
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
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
