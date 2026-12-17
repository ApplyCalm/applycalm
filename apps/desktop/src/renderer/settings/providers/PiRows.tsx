import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { OpenCodeModels } from "../../../shared/settings.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

export interface PiProps {
  readonly piModel?: string | undefined;
  readonly onPi?: ((model: string) => void) | undefined;
}

function usePiModels() {
  const [models, setModels] = useState<OpenCodeModels | "checking" | "failed">("checking");
  const [request, refresh] = useState(() => () => window.applycalm.getPiModels());
  useEffect(() => {
    let current = true;
    void request().then(
      (list) => {
        if (current) setModels(list);
        return undefined;
      },
      () => {
        if (current) setModels("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [request]);
  return {
    models,
    retry: () => {
      setModels("checking");
      refresh(() => () => window.applycalm.getPiModels());
    },
  };
}

export function PiRows({ piModel, onPi }: PiProps) {
  const { t } = useTranslation();
  const { models, retry } = usePiModels();
  const [draft, setDraft] = useState<{ saved: string | undefined; choice: string }>();
  const choice = draft && draft.saved === piModel ? draft.choice : piModel;
  const title = t("settings.providers.modelRow");
  if (models === "checking")
    return <SettingsRow title={title} description={t("settings.providers.checking")} />;
  if (models === "failed" || !models.length) {
    const why =
      models === "failed" ? t("settings.providers.pi.failed") : t("settings.providers.pi.signIn");
    const control = (
      <Button size="small" onClick={retry}>
        {t("settings.providers.openCode.retry")}
      </Button>
    );
    return <SettingsRow title={title} description={why} control={control} />;
  }
  const model = models.find((m) => m.id === choice)?.id;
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
  const use = active ? undefined : <UsePi model={model} onPi={onPi} />;
  return (
    <>
      <SettingsRow title={title} control={picker} description={modelId} />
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

function UsePi({ model, onPi }: Pick<PiProps, "onPi"> & { model: string | undefined }) {
  const { t } = useTranslation();
  return (
    <Button
      size="small"
      kind="main"
      disabled={!model}
      onClick={() => {
        if (model) onPi?.(model);
      }}
    >
      {t("settings.providers.useForApplications")}
    </Button>
  );
}
