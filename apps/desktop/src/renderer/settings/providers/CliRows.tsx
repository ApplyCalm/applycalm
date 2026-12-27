import { type CliProvider, cliSearches } from "@applycalm/harness-bridge/cli/provider";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { CliCatalog } from "../../../shared/settings.ts";
import { CliStatusLine } from "../../workspace/ModelsStatus.tsx";
import { CliAccount } from "./CliAccount.tsx";
import { useCliModels } from "./cli-models.ts";
import { type PickerAccess, PickerRow } from "./PickerRow.tsx";
import { asksSignIn, useProviderSignIn } from "./provider-sign-in.ts";
import { cliWords } from "./provider-words.ts";
import { MenuModels } from "./MenuModels.tsx";
import type { RunsOf } from "./RunsRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

interface CliRowsProps extends PickerAccess {
  readonly provider: CliProvider;
  /** The setup the person added, whose page this is. */
  readonly account?: string | undefined;
  readonly installed: boolean;
  readonly runs: RunsOf;
  readonly generation?: number | undefined;
}

/** The account and the models of a provider with its own command line tool. */
export function CliRows(props: CliRowsProps) {
  const { provider, account, installed, pickerState, generation } = props;
  const key = account ?? provider;
  const { viewOf, waiting, retry } = useCliModels([key], installed, { generation });
  const view = viewOf(key);
  if (!installed) return null;
  const ready = view === "loading" ? undefined : view.state === "models" && view.models.length > 0;
  const signsIn = view !== "loading" && view.state === "signedOut";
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
        <LoadedCli provider={provider} models={view.models} />
      )}
      {props.runs(ready, signsIn ? "cli-account" : "no-models")}
      {/* It comes after the row that adds it, so nothing moves under a press there. */}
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
      part="no-models"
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

/** What a tool that lists models has: which of them the menu shows, and whether it can search. */
function LoadedCli({
  provider,
  models,
}: Pick<NoModelsProps, "provider"> & Pick<CliCatalog, "models">) {
  const { t } = useTranslation();
  const words = cliWords(t, provider);
  return (
    <>
      <MenuModels source={provider} models={models} />
      <SettingsRow
        title={t("settings.providers.openCode.searchTitle")}
        description={
          cliSearches(provider)
            ? t("settings.providers.cli.search", words)
            : t("settings.providers.cli.link", words)
        }
      />
    </>
  );
}
