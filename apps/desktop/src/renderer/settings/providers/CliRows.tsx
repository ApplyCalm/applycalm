import { type CliProvider, cliSearches } from "@applycalm/harness-bridge/cli/provider";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { CliCatalog } from "../../../shared/settings.ts";
import { CliStatusLine } from "../../workspace/ModelsStatus.tsx";
import { CliAccount } from "./CliAccount.tsx";
import { useCliModels } from "./cli-models.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { offersLevel } from "./codex-traits.ts";
import { type PickerAccess, PickerRow } from "./PickerRow.tsx";
import { asksSignIn, useProviderSignIn } from "./provider-sign-in.ts";
import { cliWords, providerName } from "./provider-words.ts";
import { MenuModels } from "./MenuModels.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import { ToolReasoning } from "./ToolReasoning.tsx";

export interface CliProps {
  readonly cliModel?: string | undefined;
  readonly cliEffort?: string | undefined;
  readonly onCli?: ((model: string, effort?: string) => void) | undefined;
}

interface CliRowsProps extends CliProps, PickerAccess {
  readonly provider: CliProvider;
  /** The setup the person added, whose page this is. */
  readonly account?: string | undefined;
  readonly installed: boolean;
  readonly generation?: number | undefined;
}

/** The models of a provider with its own command line tool, and the one ApplyCalm uses by default. */
export function CliRows(props: CliRowsProps) {
  const { provider, account, installed, pickerState, generation } = props;
  const key = account ?? provider;
  const { viewOf, waiting, retry } = useCliModels([key], installed, { generation });
  const view = viewOf(key);
  if (!installed) return null;
  return (
    <>
      <CliAccount provider={provider} account={account} view={view} waiting={waiting(key)} />
      {view === "loading" || view.state === "signedOut" ? null : view.models.length === 0 ? (
        <NoModelsRow
          provider={provider}
          account={account}
          state={view.state}
          retry={() => retry(key)}
        />
      ) : (
        <LoadedCli {...props} models={view.models} />
      )}
      <PickerRow pickerState={pickerState} provider={provider} available />
    </>
  );
}

interface NoModelsProps {
  readonly provider: CliProvider;
  readonly account?: string | undefined;
  readonly state: CliCatalog["state"];
  readonly retry: () => void;
}

/** The Model row of a tool that lists none: why, unless the Account row says it, and a new check. */
export function NoModelsRow({ provider, account, state, retry }: NoModelsProps) {
  const { t } = useTranslation();
  const told = asksSignIn(useProviderSignIn(account ?? provider).state) && state === "failed";
  return (
    <SettingsRow
      title={t("settings.providers.modelRow")}
      description={told ? undefined : <CliStatusLine provider={provider} state={state} empty />}
      control={
        <Button size="small" onClick={retry}>
          {t("settings.providers.openCode.retry")}
        </Button>
      }
    />
  );
}

interface ModelRowProps {
  readonly provider: CliProvider;
  readonly models: CliCatalog["models"];
  readonly choice: string | undefined;
  readonly onPick: ((model: string) => void) | undefined;
}

function ModelRow({ provider, models, choice, onPick }: ModelRowProps) {
  const { t } = useTranslation();
  const title = t("settings.providers.modelRow");
  const model = models.find(({ id }) => id === choice);
  return (
    <SettingsRow
      title={title}
      description={
        model
          ? undefined
          : choice
            ? t("settings.providers.cli.unavailable", {
                name: providerName(t, provider),
                model: choice.slice(provider.length + 1),
              })
            : t("settings.providers.cli.chooseModel")
      }
      control={
        <ChoicePicker
          label={title}
          part="cli-model"
          disabled={!onPick}
          keepFocus
          selected={model?.id ?? null}
          onPick={(value) => onPick?.(value)}
          choices={models.map(({ id, name }) => ({ value: id, label: name, fromCodex: true }))}
          {...(model
            ? {}
            : { shown: { value: "", label: t("settings.providers.openCode.chooseModel") } })}
        />
      }
    />
  );
}

function LoadedCli({
  provider,
  models,
  cliModel,
  cliEffort,
  onCli,
}: CliProps & { readonly provider: CliProvider; readonly models: CliCatalog["models"] }) {
  const { t } = useTranslation();
  const words = cliWords(t, provider);
  const saved = cliModel?.startsWith(`${provider}/`) ? cliModel : undefined;
  const [draft, setDraft] = useState<{ model: string; effort?: string | undefined }>();
  const choice = draft?.model ?? saved;
  const model = models.find(({ id }) => id === choice);
  const active = model !== undefined && model.id === saved;
  const effort = active ? cliEffort : draft?.effort;
  return (
    <>
      <ModelRow
        provider={provider}
        models={models}
        choice={choice}
        onPick={onCli && ((value) => setDraft({ model: value }))}
      />
      {model ? (
        <ToolReasoning
          part="cli-effort"
          efforts={model.reasoningEfforts}
          effort={effort}
          onPick={
            active
              ? onCli && ((level) => onCli(model.id, level))
              : (level) => setDraft({ model: model.id, effort: level })
          }
        />
      ) : null}
      <MenuModels source={provider} models={models} />
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={
          cliSearches(provider)
            ? t("settings.providers.cli.search", words)
            : t("settings.providers.cli.link", words)
        }
      />
      <UseRow
        provider={provider}
        active={active}
        use={
          model && onCli && offersLevel(model.reasoningEfforts, effort)
            ? () => onCli(model.id, effort)
            : undefined
        }
      />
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
