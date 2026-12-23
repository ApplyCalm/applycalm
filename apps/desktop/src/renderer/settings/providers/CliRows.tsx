import { type CliProvider, cliSearches } from "@applycalm/harness-bridge/cli/provider";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { CliCatalog } from "../../../shared/settings.ts";
import { CliStatusLine } from "../../workspace/ModelsStatus.tsx";
import { CliAccount } from "./CliAccount.tsx";
import { useCliModels } from "./cli-models.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { type PickerAccess, PickerRow } from "./PickerRow.tsx";
import { cliWords } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

export interface CliProps {
  readonly cliModel?: string | undefined;
  readonly onCli?: ((model: string) => void) | undefined;
}

interface CliRowsProps extends CliProps, PickerAccess {
  readonly provider: CliProvider;
  readonly installed: boolean;
}

/** The models of a provider with its own command line tool, and the one ApplyCalm uses by default. */
export function CliRows({ provider, installed, cliModel, onCli, pickerState }: CliRowsProps) {
  const { t } = useTranslation();
  const { viewOf, retry } = useCliModels([provider], installed);
  const view = viewOf(provider);
  if (!installed) return null;
  return (
    <>
      <CliAccount provider={provider} view={view} />
      {view === "loading" || view.state === "signedOut" ? null : view.models.length === 0 ? (
        <SettingsRow
          title={t("settings.providers.modelRow")}
          description={<CliStatusLine provider={provider} state={view.state} empty />}
          control={
            <Button size="small" onClick={() => retry(provider)}>
              {t("settings.providers.openCode.retry")}
            </Button>
          }
        />
      ) : (
        <LoadedCli provider={provider} models={view.models} cliModel={cliModel} onCli={onCli} />
      )}
      <PickerRow pickerState={pickerState} provider={provider} available />
    </>
  );
}

function LoadedCli({
  provider,
  models,
  cliModel,
  onCli,
}: CliProps & { readonly provider: CliProvider; readonly models: CliCatalog["models"] }) {
  const { t } = useTranslation();
  const words = cliWords(t, provider);
  const saved = cliModel?.startsWith(`${provider}/`) ? cliModel : undefined;
  const [draft, pick] = useState<string>();
  const choice = draft ?? saved;
  const model = models.find(({ id }) => id === choice);
  const active = model !== undefined && model.id === saved;
  const title = t("settings.providers.modelRow");
  return (
    <>
      <SettingsRow
        title={title}
        description={
          choice && !model
            ? t("settings.providers.cli.unavailable", {
                name: words.name,
                model: choice.slice(provider.length + 1),
              })
            : undefined
        }
        control={
          <ChoicePicker
            label={title}
            part="cli-model"
            disabled={!onCli}
            keepFocus
            selected={model?.id ?? null}
            onPick={pick}
            choices={models.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
            {...(model
              ? {}
              : { shown: { value: "", label: t("settings.providers.openCode.chooseModel") } })}
          />
        }
      />
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={
          cliSearches(provider)
            ? t("settings.providers.cli.search", words)
            : t("settings.providers.cli.link", words)
        }
      />
      <UseRow provider={provider} active={active} use={model && onCli && (() => onCli(model.id))} />
    </>
  );
}

interface UseProps {
  readonly provider: CliProvider;
  readonly active: boolean;
  readonly use: (() => void) | undefined;
}

function UseRow({ provider, active, use }: UseProps) {
  const { t } = useTranslation();
  const words = cliWords(t, provider);
  return (
    <SettingsRow
      title={t("settings.providers.runsRow")}
      part="cli-use"
      description={
        active ? t("settings.providers.openCode.active") : t("settings.providers.cli.use", words)
      }
      control={
        active ? undefined : (
          <Button size="small" kind="main" disabled={!use} onClick={use}>
            {t("settings.providers.useForApplications")}
          </Button>
        )
      }
    />
  );
}
