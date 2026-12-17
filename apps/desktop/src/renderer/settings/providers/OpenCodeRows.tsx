import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ModelSource, OpenCodeChoice, OpenCodeModels } from "../../../shared/settings.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

export interface OpenCodeProps {
  readonly openCode?: OpenCodeChoice | undefined;
  readonly onOpenCode?: ((choice: OpenCodeChoice) => void) | undefined;
}

type Catalog = OpenCodeModels | "failed" | "checking";
type ModelProps = OpenCodeProps & {
  readonly source: ModelSource;
  readonly selected: string | undefined;
  readonly select: (id: string) => void;
};

function useModels(source: ModelSource) {
  const [catalog, setCatalog] = useState<Catalog>("checking");
  const [request, setRequest] = useState({ source });

  useEffect(() => {
    let active = true;
    const show = (value: Catalog) => {
      if (active) setCatalog(value);
    };
    void window.applycalm.getOpenCodeModels(request.source).then(show, () => show("failed"));
    return () => {
      active = false;
    };
  }, [request]);
  const retry = useCallback(() => {
    setCatalog("checking");
    setRequest({ source });
  }, [source]);
  useEffect(() => {
    // OpenCode saves the API key in its own terminal, outside ApplyCalm.
    if (source !== "direct") return undefined;
    window.addEventListener("focus", retry);
    return () => window.removeEventListener("focus", retry);
  }, [source, retry]);
  return { catalog, retry };
}

function UseModel({
  openCode,
  model,
  onOpenCode,
}: OpenCodeProps & { readonly model: string | undefined }) {
  const { t } = useTranslation();
  const active = openCode?.source === "direct" && openCode.model === model;
  const control = active ? undefined : (
    <Button
      size="small"
      kind="main"
      disabled={!model}
      onClick={() => {
        if (model) onOpenCode?.({ source: "direct", model });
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
  const { source, selected, select } = props;
  const { catalog, retry } = useModels(source);
  const title = t("settings.providers.modelRow");
  if (catalog === "checking")
    return <SettingsRow title={title} description={t("settings.providers.checking")} />;
  if (catalog === "failed" || catalog.length === 0) {
    const empty =
      source === "free"
        ? t("settings.providers.openCode.empty")
        : t("settings.providers.openCode.signIn");
    const why = catalog === "failed" ? t("settings.providers.openCode.failed") : empty;
    return (
      <SettingsRow
        title={title}
        description={why}
        control={
          <Button size="small" onClick={retry}>
            {t("settings.providers.openCode.retry")}
          </Button>
        }
      />
    );
  }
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
      disabled={false}
      {...(model
        ? {}
        : { shown: { value: "", label: t("settings.providers.openCode.chooseModel") } })}
    />
  );
  return (
    <>
      <SettingsRow title={title} description={modelId} control={picker} />
      {source === "direct" ? <UseModel {...props} model={model} /> : null}
    </>
  );
}

export function OpenCodeRows(props: OpenCodeProps & { readonly available: boolean }) {
  const { t } = useTranslation();
  const [source, setSource] = useState(props.openCode?.source);
  const [selected, select] = useState(props.openCode?.model);
  if (!props.available) return null;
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
      disabled={!props.onOpenCode}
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
      ) : null}
    </>
  );
}
