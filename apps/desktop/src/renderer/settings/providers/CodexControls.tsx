import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, FolderOpen } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon, TextField } from "@applycalm/ui";
import type { CodexOverview } from "../../../shared/settings-info.ts";

const ITEM_CLASS =
  "flex h-8 cursor-default items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-sunken";

function ModelMenuItems({ overview }: { readonly overview: CodexOverview }) {
  const { t } = useTranslation();
  return (
    <>
      <Menu.RadioItem value="" closeOnClick className={ITEM_CLASS}>
        <span className="flex-1">{t("settings.providers.modelDefault")}</span>
        <Menu.RadioItemIndicator>
          <Icon icon={Check} />
        </Menu.RadioItemIndicator>
      </Menu.RadioItem>
      {overview.models.map((item) => (
        <Menu.RadioItem key={item.id} value={item.id} closeOnClick className={ITEM_CLASS}>
          <span className="flex-1 truncate">
            <bdi dir="ltr">{item.displayName}</bdi>
          </span>
          <Menu.RadioItemIndicator>
            <Icon icon={Check} />
          </Menu.RadioItemIndicator>
        </Menu.RadioItem>
      ))}
    </>
  );
}

interface ModelPickerProps {
  readonly overview: CodexOverview;
  readonly selected: string;
  readonly onPick: (model: string) => void;
  /** Off while a sign-in or an install runs, which a new model would start over. */
  readonly disabled: boolean;
}

/** The model ApplyCalm's runs use: Codex's own default, or one Codex lists. */
export function ModelPicker({ overview, selected, onPick, disabled }: ModelPickerProps) {
  const { t } = useTranslation();
  const chosen = overview.models.find((item) => item.id === selected);
  const triggerText =
    selected !== ""
      ? (chosen?.displayName ?? selected)
      : overview.activeModel === null
        ? t("settings.providers.modelDefault")
        : t("settings.providers.modelDefaultNamed", { model: overview.activeModel });
  // The row's group names the picker, so the picker's own name is the words it shows. One width in
  // both languages keeps it where the other language's picker is, mirrored.
  return (
    <Menu.Root>
      <Menu.Trigger
        data-part="codex-model-picker"
        disabled={disabled}
        className={`inline-flex h-9 w-64 max-w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-sunken disabled:bg-sunken disabled:text-ink-muted ${FOCUS}`}
      >
        <span className="truncate">
          {selected !== "" ? <bdi dir="ltr">{triggerText}</bdi> : triggerText}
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
              <ModelMenuItems overview={overview} />
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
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
