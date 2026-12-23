import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { usePiModels, piEffortRow } from "./pi-models.ts";
import { useEffortChoices, useEffortWords } from "./TraitPickers.tsx";
import type { PiEffort, PiModels } from "../../../shared/settings.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { PickerRow, type PickerAccess } from "./PickerRow.tsx";
import { MenuModels } from "./MenuModels.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

export interface PiProps extends PickerAccess {
  readonly piModel?: string | undefined;
  readonly piEffort?: PiEffort | undefined;
  readonly onPi?: ((model: string, effort?: PiEffort) => void) | undefined;
}

export function PiRows(props: PiProps & { installed: boolean; checking: boolean }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<PiDraft>();
  const ready = props.installed && !props.checking;
  const { models, previous, retry } = usePiModels(ready, undefined, !ready);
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
            <Button size="small" onClick={retry}>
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
  const modelId = model ? (
    <bdi dir="ltr" className="wrap-anywhere">
      {model}
    </bdi>
  ) : choice ? (
    t("settings.providers.pi.unavailable", { model: choice })
  ) : undefined;
  const active = model && model === piModel;
  const picker = (
    <ChoicePicker
      label={title}
      part="pi-model"
      disabled={!onPi}
      keepFocus
      selected={model ?? null}
      onPick={(value) => setDraft({ saved: piModel, choice: value })}
      choices={models.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
      {...(props.checking
        ? { shown: { value: "", label: t("settings.providers.checking") } }
        : model
          ? {}
          : { shown: { value: "", label: t("settings.providers.openCode.chooseModel") } })}
    />
  );
  const effort = active ? piEffort : pending?.effort;
  return (
    <>
      <SettingsRow title={title} control={picker} description={modelId} />
      {selected && (selected.reasoningEfforts.length || effort) ? (
        <PiReasoning
          model={selected}
          piEffort={effort}
          onPi={
            active || !onPi
              ? onPi
              : (value, level) => setDraft({ saved: piModel, choice: value, effort: level })
          }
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
          keepFocus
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
}: Pick<PiProps, "onPi" | "piEffort"> & { model: PiModels[number] | undefined }) {
  const { t } = useTranslation();
  const available = model && (!piEffort || model.reasoningEfforts.includes(piEffort));
  return (
    <Button
      size="small"
      kind="main"
      disabled={!available}
      aria-disabled={!onPi || !available}
      className="aria-disabled:bg-sunken aria-disabled:text-line-strong aria-disabled:hover:bg-sunken"
      onClick={() => {
        if (available) onPi?.(model.id, piEffort);
      }}
    >
      {t("settings.providers.useForApplications")}
    </Button>
  );
}
