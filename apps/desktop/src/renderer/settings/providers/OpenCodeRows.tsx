import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ModelSource, OpenCodeChoice, OpenCodeModels } from "../../../shared/settings.ts";
import { useOpenCodeModels } from "./opencode-models.ts";
import type { ToolKey } from "../../../shared/providers.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { offersLevel } from "./codex-traits.ts";
import { PickerRow, type PickerAccess } from "./PickerRow.tsx";
import { MenuModels } from "./MenuModels.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import { ToolReasoning } from "./ToolReasoning.tsx";

export interface OpenCodeProps extends PickerAccess {
  readonly generation?: number | undefined;
  readonly openCode?: OpenCodeChoice | undefined;
  readonly onOpenCode?: ((choice: OpenCodeChoice) => void) | undefined;
}

const directChoice = (model: string, effort: string | undefined): OpenCodeChoice => ({
  source: "direct",
  model,
  ...(effort ? { effort } : {}),
});

type ModelProps = OpenCodeProps & {
  readonly toolKey: ToolKey;
  readonly refreshing: boolean;
  readonly source: ModelSource;
  readonly selected: string | undefined;
  readonly select: (id: string) => void;
};

function UseModel({
  openCode,
  model,
  effort,
  checking,
  onOpenCode,
}: OpenCodeProps & {
  readonly model: OpenCodeModels[number] | undefined;
  readonly effort: string | undefined;
  readonly checking: boolean;
}) {
  const { t } = useTranslation();
  const active = openCode?.source === "direct" && openCode.model === model?.id;
  const usable = model && offersLevel(model.reasoningEfforts, effort) ? model.id : undefined;
  const control = active ? undefined : (
    <Button
      size="small"
      kind="main"
      disabled={!usable}
      aria-disabled={checking || !usable}
      className="aria-disabled:bg-sunken aria-disabled:text-ink-muted aria-disabled:hover:bg-lit"
      onClick={() => {
        if (!checking && usable) onOpenCode?.(directChoice(usable, effort));
      }}
    >
      {t("settings.providers.useForApplications")}
    </Button>
  );
  return (
    <>
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={t("settings.providers.openCode.search")}
      />
      <SettingsRow
        title={t("settings.providers.openCode.storageTitle")}
        description={t("settings.providers.openCode.storage")}
      />
      <SettingsRow
        part="opencode-use"
        title={t("settings.providers.runsRow")}
        description={
          active ? t("settings.providers.openCode.active") : t("settings.providers.openCode.use")
        }
        control={control}
      />
    </>
  );
}

function Models(props: ModelProps) {
  const { t } = useTranslation();
  const { source, toolKey } = props;
  const { viewOf, retry } = useOpenCodeModels(source, [toolKey], props.generation);
  const { catalog, direct } = viewOf(toolKey);
  const checking = props.refreshing || catalog === "checking";
  const list = catalog === "checking" ? direct : catalog === "failed" ? undefined : catalog;
  const available = source === "direct" && !!list?.length;
  const title = t("settings.providers.modelRow");
  const empty =
    source === "free"
      ? t("settings.providers.openCode.empty")
      : t("settings.providers.openCode.signIn");
  const why = catalog === "failed" ? t("settings.providers.openCode.failed") : empty;
  return (
    <>
      {list?.length ? (
        <ListedModels {...props} catalog={list} checking={checking} />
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
        provider="opencode"
        available={available}
        checking={checking}
      />
    </>
  );
}

function ListedModels(
  props: ModelProps & { readonly catalog: OpenCodeModels; readonly checking: boolean },
) {
  const { source, selected, select, catalog, checking, openCode, onOpenCode } = props;
  const { t } = useTranslation();
  const title = t("settings.providers.modelRow");
  const listed = catalog.find(({ id }) => id === selected);
  const model = listed?.id;
  const active = openCode?.source === source && openCode.model === model;
  const [draft, setDraft] = useState<{ model: string; effort: string | undefined }>();
  const effort = active ? openCode.effort : draft?.model === model ? draft?.effort : undefined;
  const modelId = !model ? undefined : checking ? (
    t("settings.providers.checking")
  ) : (
    <bdi dir="ltr" className="wrap-anywhere">
      {model}
    </bdi>
  );
  const picker = (
    <ChoicePicker
      part="opencode-model"
      label={title}
      choices={catalog.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
      selected={model ?? null}
      onPick={select}
      disabled={checking}
      keepFocus
      {...(model
        ? {}
        : checking
          ? { shown: { value: "", label: t("settings.providers.checking") } }
          : { shown: { value: "", label: t("settings.providers.openCode.chooseModel") } })}
    />
  );
  return (
    <>
      <SettingsRow title={title} description={modelId} control={picker} />
      {source === "direct" && listed ? (
        <ToolReasoning
          part="opencode-effort"
          efforts={listed.reasoningEfforts}
          effort={effort}
          onPick={
            checking
              ? undefined
              : active
                ? onOpenCode && ((level) => onOpenCode(directChoice(listed.id, level)))
                : (level) => setDraft({ model: listed.id, effort: level })
          }
        />
      ) : null}
      {source === "direct" ? <UseModel {...props} model={listed} effort={effort} /> : null}
      {source === "direct" ? <MenuModels source="openCode" models={catalog} ids /> : null}
    </>
  );
}

export function OpenCodeRows(
  props: OpenCodeProps & {
    /** The setup of OpenCode the page is of. */
    readonly toolKey: ToolKey;
    readonly available: boolean;
    readonly refreshing: boolean;
  },
) {
  const { t } = useTranslation();
  const [source, setSource] = useState(props.openCode?.source);
  const [selected, select] = useState(props.openCode?.model);
  const remove = (
    <PickerRow pickerState={props.pickerState} provider="opencode" available={false} />
  );
  if (!props.available) return remove;
  const title = t("settings.providers.openCode.source");
  const description =
    source === undefined
      ? t("settings.providers.openCode.intro")
      : source === "free"
        ? t("settings.providers.openCode.hold")
        : t("settings.providers.openCode.cost");
  const control = (
    <ChoicePicker
      part="opencode-source"
      label={title}
      choices={[
        { value: "free", label: t("settings.providers.openCode.free") },
        { value: "direct", label: t("settings.providers.openCode.direct") },
      ]}
      disabled={props.refreshing || !props.onOpenCode}
      keepFocus
      selected={source ?? null}
      {...(source ? {} : { shown: { value: "", label: t("settings.providers.openCode.choose") } })}
      onPick={(value) => {
        if ((value === "free" || value === "direct") && value !== source) {
          setSource(value);
          select(props.openCode?.source === value ? props.openCode.model : undefined);
        }
      }}
    />
  );
  return (
    <>
      <SettingsRow title={title} description={description} control={control} />
      {source ? (
        <Models key={source} {...props} source={source} selected={selected} select={select} />
      ) : (
        remove
      )}
    </>
  );
}
