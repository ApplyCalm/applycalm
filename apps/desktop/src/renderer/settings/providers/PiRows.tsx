import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { usePiModels } from "./pi-models.ts";
import type { ToolKey } from "../../../shared/providers.ts";
import type { PiEffort, PiModels } from "../../../shared/settings.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { PickerRow, type PickerAccess } from "./PickerRow.tsx";
import { offersLevel } from "./codex-traits.ts";
import { MenuModels } from "./MenuModels.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import { ToolReasoning } from "./ToolReasoning.tsx";

export interface PiProps extends PickerAccess {
  readonly piModel?: string | undefined;
  readonly piEffort?: PiEffort | undefined;
  readonly onPi?: ((model: string, effort?: PiEffort) => void) | undefined;
}

interface PiRowsProps extends PiProps {
  /** The setup of Pi the page is of. */
  readonly toolKey: ToolKey;
  readonly installed: boolean;
  readonly checking: boolean;
  readonly generation?: number | undefined;
}

export function PiRows(props: PiRowsProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<PiDraft>();
  const ready = props.installed && !props.checking;
  const { toolKey, generation: visit } = props;
  const { viewOf, retry } = usePiModels(ready ? [toolKey] : [], { paused: !ready, visit });
  const { models, previous } = viewOf(toolKey);
  const checking = models === "checking";
  const listed = checking ? previous : models === "failed" ? undefined : models;
  const title = t("settings.providers.modelRow");
  const available = props.installed && !!listed?.length;
  const why =
    models === "failed" ? t("settings.providers.pi.failed") : t("settings.providers.pi.signIn");
  return (
    <>
      {!props.installed ? null : listed?.length ? (
        <LoadedPi
          {...props}
          models={listed}
          draft={draft}
          setDraft={setDraft}
          onPi={checking ? undefined : props.onPi}
          checking={checking}
        />
      ) : checking ? (
        <SettingsRow title={title} description={t("settings.providers.checking")} />
      ) : (
        <SettingsRow
          title={title}
          description={why}
          control={
            <Button size="small" onClick={() => retry(toolKey)}>
              {t("settings.providers.openCode.retry")}
            </Button>
          }
        />
      )}
      <PickerRow
        pickerState={props.pickerState}
        provider="pi"
        available={available}
        checking={checking}
      />
    </>
  );
}

interface PiDraft {
  readonly saved: string | undefined;
  readonly choice: string;
  readonly effort?: PiEffort | undefined;
}

interface LoadedProps extends PiProps {
  readonly checking: boolean;
  readonly models: PiModels;
  readonly draft: PiDraft | undefined;
  readonly setDraft: (draft: PiDraft) => void;
}

function LoadedPi(props: LoadedProps) {
  const { piModel, piEffort, onPi, models, draft, setDraft } = props;
  const { t } = useTranslation();
  const pending = draft?.saved === piModel ? draft : undefined;
  const choice = pending?.choice ?? piModel;
  const title = t("settings.providers.modelRow");
  const selected = models.find((m) => m.id === choice);
  const model = selected?.id;
  const modelId = !model ? (
    choice && t("settings.providers.pi.unavailable", { model: choice })
  ) : props.checking ? (
    t("settings.providers.checking")
  ) : (
    <bdi dir="ltr" className="wrap-anywhere">
      {model}
    </bdi>
  );
  const active = model && model === piModel;
  const none = props.checking
    ? t("settings.providers.checking")
    : t("settings.providers.openCode.chooseModel");
  const picker = (
    <ChoicePicker
      label={title}
      part="pi-model"
      disabled={!onPi}
      keepFocus
      selected={model ?? null}
      onPick={(value) => setDraft({ saved: piModel, choice: value })}
      choices={models.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
      {...(model ? {} : { shown: { value: "", label: none } })}
    />
  );
  const effort = active ? piEffort : pending?.effort;
  const pickLevel = ({ id, reasoningEfforts }: PiModels[number], value: string | undefined) => {
    const level = reasoningEfforts.find((one) => one === value);
    if (active) onPi?.(id, level);
    else setDraft({ saved: piModel, choice: id, effort: level });
  };
  return (
    <>
      <SettingsRow title={title} control={picker} description={modelId} />
      {selected ? (
        <ToolReasoning
          part="pi-effort"
          efforts={selected.reasoningEfforts}
          effort={effort}
          onPick={onPi && ((value) => pickLevel(selected, value))}
        />
      ) : null}
      <PiMenu models={models} />
      <SettingsRow
        title={t("settings.providers.runsRow")}
        part="pi-use"
        description={active ? t("settings.providers.pi.active") : t("settings.providers.pi.use")}
        control={active ? undefined : <UsePi model={selected} piEffort={effort} onPi={onPi} />}
      />
    </>
  );
}

/** The models the menu lists, and that a search by company and role needs another agent. */
function PiMenu({ models }: { readonly models: PiModels }) {
  const { t } = useTranslation();
  return (
    <>
      <MenuModels source="pi" models={models} ids />
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={t("settings.providers.pi.link")}
      />
    </>
  );
}

function UsePi({
  model,
  piEffort,
  onPi,
}: Pick<PiProps, "onPi" | "piEffort"> & { model: PiModels[number] | undefined }) {
  const { t } = useTranslation();
  const available = model && offersLevel(model.reasoningEfforts, piEffort);
  return (
    <Button
      size="small"
      kind="main"
      disabled={!available}
      aria-disabled={!onPi || !available}
      className="aria-disabled:bg-sunken aria-disabled:text-line-strong aria-disabled:hover:bg-lit"
      onClick={() => {
        if (available) onPi?.(model.id, piEffort);
      }}
    >
      {t("settings.providers.useForApplications")}
    </Button>
  );
}
