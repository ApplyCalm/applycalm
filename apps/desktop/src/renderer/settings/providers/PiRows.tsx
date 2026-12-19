import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { usePiModels, piEffortRow } from "./pi-models.ts";
import { useEffortChoices, useEffortWords } from "./TraitPickers.tsx";
import type { PiEffort, PiModels } from "../../../shared/settings.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { PickerRow, type PickerAccess } from "./PickerRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

export interface PiProps extends PickerAccess {
  readonly piModel?: string | undefined;
  readonly piEffort?: PiEffort | undefined;
  readonly onPi?: ((model: string, effort?: PiEffort) => void) | undefined;
}

export function PiRows(props: PiProps) {
  const { t } = useTranslation();
  const { models, retry } = usePiModels(true);
  const title = t("settings.providers.modelRow");
  const available = typeof models !== "string" && models.length > 0;
  const why =
    models === "failed" ? t("settings.providers.pi.failed") : t("settings.providers.pi.signIn");
  return (
    <>
      {available ? (
        <LoadedPi {...props} models={models} />
      ) : models === "checking" ? (
        <SettingsRow title={title} description={t("settings.providers.checking")} />
      ) : (
        <SettingsRow
          title={title}
          description={why}
          control={
            <Button size="small" onClick={retry}>
              {t("settings.providers.openCode.retry")}
            </Button>
          }
        />
      )}
      <PickerRow pickerState={props.pickerState} provider="pi" available={available} />
    </>
  );
}

interface PiDraft {
  readonly saved: string | undefined;
  readonly choice: string;
  readonly effort?: PiEffort | undefined;
}

function LoadedPi(props: PiProps & { models: PiModels }) {
  const { piModel, piEffort, onPi, models } = props;
  const { t } = useTranslation();
  const [draft, setDraft] = useState<PiDraft>();
  const pending = draft?.saved === piModel ? draft : undefined;
  const choice = pending?.choice ?? piModel;
  const title = t("settings.providers.modelRow");
  const selected = models.find((m) => m.id === choice);
  const model = selected?.id;
  const modelId = model ? (
    <bdi dir="ltr" className="wrap-anywhere">
      {model}
    </bdi>
  ) : piModel ? (
    t("settings.providers.pi.unavailable", { model: piModel })
  ) : undefined;
  const active = model && model === piModel;
  const picker = (
    <ChoicePicker
      label={title}
      part="pi-model"
      disabled={!onPi}
      selected={model ?? null}
      onPick={(value) => setDraft({ saved: piModel, choice: value })}
      choices={models.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
      {...(model
        ? {}
        : { shown: { value: "", label: t("settings.providers.openCode.chooseModel") } })}
    />
  );
  const effort = active ? piEffort : pending?.effort;
  const use = active ? undefined : <UsePi model={model} piEffort={effort} onPi={onPi} />;
  return (
    <>
      <SettingsRow title={title} control={picker} description={modelId} />
      {selected && (selected.reasoningEfforts.length || effort) ? (
        <PiReasoning
          model={selected}
          piEffort={effort}
          onPi={
            active
              ? onPi
              : (value, level) => setDraft({ saved: piModel, choice: value, effort: level })
          }
        />
      ) : null}
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={t("settings.providers.pi.link")}
      />
      <SettingsRow
        title={t("settings.providers.runsRow")}
        part="pi-use"
        description={active ? t("settings.providers.pi.active") : t("settings.providers.pi.use")}
        control={use}
      />
    </>
  );
}

function PiReasoning({ model, piEffort, onPi }: PiProps & { model: PiModels[number] }) {
  const { t } = useTranslation();
  const row = piEffortRow(model, piEffort);
  const choices = useEffortChoices(row);
  const words = useEffortWords();
  const retired =
    piEffort && !model.reasoningEfforts.includes(piEffort)
      ? { value: piEffort, label: words[piEffort] ?? piEffort }
      : undefined;
  const title = t("settings.providers.reasoningRow");
  return (
    <SettingsRow
      title={title}
      description={
        retired ? t("settings.providers.pi.retired") : t("settings.providers.reasoningHelp")
      }
      control={
        <ChoicePicker
          part="pi-effort"
          label={title}
          choices={choices}
          selected={row.selected}
          {...(retired ? { shown: retired } : {})}
          onPick={(value) =>
            onPi?.(
              model.id,
              model.reasoningEfforts.find((level) => level === value),
            )
          }
          disabled={!onPi}
        />
      }
    />
  );
}

function UsePi({
  model,
  piEffort,
  onPi,
}: Pick<PiProps, "onPi" | "piEffort"> & { model: string | undefined }) {
  const { t } = useTranslation();
  return (
    <Button
      size="small"
      kind="main"
      disabled={!model}
      onClick={() => {
        if (model) onPi?.(model, piEffort);
      }}
    >
      {t("settings.providers.useForApplications")}
    </Button>
  );
}
