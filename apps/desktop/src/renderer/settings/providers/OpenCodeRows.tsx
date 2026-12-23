import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ModelSource, OpenCodeChoice, OpenCodeModels } from "../../../shared/settings.ts";
import { useOpenCodeModels } from "./opencode-models.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { PickerRow, type PickerAccess } from "./PickerRow.tsx";
import { MenuModels } from "./MenuModels.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

export interface OpenCodeProps extends PickerAccess {
  readonly openCode?: OpenCodeChoice | undefined;
  readonly onOpenCode?: ((choice: OpenCodeChoice) => void) | undefined;
}

type ModelProps = OpenCodeProps & {
  readonly refreshing: boolean;
  readonly source: ModelSource;
  readonly selected: string | undefined;
  readonly select: (id: string) => void;
};

function UseModel({
  openCode,
  model,
  checking,
  onOpenCode,
}: OpenCodeProps & { readonly model: string | undefined; readonly checking: boolean }) {
  const { t } = useTranslation();
  const active = openCode?.source === "direct" && openCode.model === model;
  const control = active ? undefined : (
    <Button
      size="small"
      kind="main"
      disabled={!model}
      aria-disabled={checking || !model}
      className="aria-disabled:bg-sunken aria-disabled:text-ink-muted aria-disabled:hover:bg-sunken"
      onClick={() => {
        if (!checking && model) onOpenCode?.({ source: "direct", model });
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
  const { source } = props;
  const { catalog, direct, retry } = useOpenCodeModels(source);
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
  const { source, selected, select, catalog, checking } = props;
  const { t } = useTranslation();
  const title = t("settings.providers.modelRow");
  const model = catalog.find(({ id }) => id === selected)?.id;
  const modelId = model ? (
    <bdi dir="ltr" className="wrap-anywhere">
      {model}
    </bdi>
  ) : undefined;
  const picker = (
    <ChoicePicker
      part="opencode-model"
      label={title}
      choices={catalog.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
      selected={model ?? null}
      onPick={select}
      disabled={checking}
      keepFocus
      {...(checking
        ? { shown: { value: "", label: t("settings.providers.checking") } }
        : model
          ? {}
          : { shown: { value: "", label: t("settings.providers.openCode.chooseModel") } })}
    />
  );
  return (
    <>
      <SettingsRow title={title} description={modelId} control={picker} />
      {source === "direct" ? <UseModel {...props} model={model} /> : null}
      {source === "direct" ? <MenuModels source="openCode" models={catalog} ids /> : null}
    </>
  );
}

export function OpenCodeRows(
  props: OpenCodeProps & { readonly available: boolean; readonly refreshing: boolean },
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
