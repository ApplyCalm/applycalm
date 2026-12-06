import type { TFunction } from "i18next";
import { LogIn } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderOverview } from "../../../shared/providers.ts";
import { ModelPicker, PathField } from "./CodexControls.tsx";
import {
  DetailHeader,
  InstallButtons,
  LocationRow,
  NoticeLine,
  type ProviderNotice,
  RunsRow,
} from "./ProviderDetail.tsx";
import { codexStatus, type CodexView } from "./provider-status.ts";
import { SettingsRow } from "./SettingsRow.tsx";

export type CodexBusy = "none" | "signingIn" | "installing";

function useCodexWords(provider: ProviderOverview, codex: CodexView, savedPath: string): string {
  const { t } = useTranslation();
  if (codex === "loading") return t("settings.providers.checking");
  if (codex === "failed") return t("settings.providers.checkFailed");
  if (codex.state === "signedOut") return t("settings.providers.state.codexSignedOut");
  if (codex.state === "error") return t("settings.providers.state.codexError");
  if (codex.state === "missing") {
    if (savedPath !== "") return t("settings.providers.state.pathMissing");
    return provider.desktopApp
      ? t("settings.providers.state.missingDesktop")
      : t("settings.providers.state.missing");
  }
  if (codex.accountKind === "chatgpt") return t("settings.providers.state.codexReadyChatGpt");
  if (codex.accountKind === "apiKey") return t("settings.providers.state.codexReadyApiKey");
  return t("settings.providers.state.codexReady");
}

export interface CodexActions {
  readonly onSignIn: () => void;
  readonly onCancelSignIn: () => void;
  readonly onInstall: () => void;
  readonly onGuide: () => void;
  readonly onPickModel: (model: string) => void;
  readonly onSavePath: (path: string) => void;
  readonly onBrowse: () => void;
}

interface CodexDetailProps {
  readonly provider: ProviderOverview;
  readonly codex: CodexView;
  readonly savedPath: string;
  readonly savedModel: string;
  readonly busy: CodexBusy;
  readonly notice: ProviderNotice | undefined;
  readonly actions: CodexActions;
}

function statusControl(t: TFunction, props: CodexDetailProps): ReactNode {
  const { provider, codex, busy, actions } = props;
  if (busy === "signingIn") {
    return (
      <Button size="small" onClick={actions.onCancelSignIn}>
        {t("settings.providers.cancelSignIn")}
      </Button>
    );
  }
  if (codexStatus(codex) === "missing") {
    // An install would not change the saved path, which ApplyCalm keeps using; Reset is below.
    if (props.savedPath !== "") return undefined;
    return (
      <InstallButtons
        installable={provider.installable}
        installing={busy === "installing"}
        onInstall={actions.onInstall}
        onGuide={actions.onGuide}
      />
    );
  }
  if (codex === "loading" || codex === "failed" || codex.state !== "signedOut") return undefined;
  return (
    <Button kind="main" size="small" icon={LogIn} pointing onClick={actions.onSignIn}>
      {t("settings.providers.signIn")}
    </Button>
  );
}

/** Codex, the provider ApplyCalm runs applications with: sign-in, model and path. */
export function CodexDetail(props: CodexDetailProps) {
  const { t } = useTranslation();
  const { provider, codex, notice, actions } = props;
  const words = useCodexWords(provider, codex, props.savedPath);
  const busy = props.busy !== "none";
  const loaded = codex === "loading" || codex === "failed" ? undefined : codex;
  const control = statusControl(t, props);
  const description = (
    <div className="flex flex-col gap-1">
      <p>{words}</p>
      {notice === undefined ? null : (
        <NoticeLine notice={notice} name={t("settings.providers.names.codex")} />
      )}
    </div>
  );
  return (
    <>
      <DetailHeader
        id="codex"
        version={loaded?.version ?? provider.version}
        status={codexStatus(codex)}
      />
      <div className="flex flex-col divide-y divide-line">
        <SettingsRow
          title={t("settings.providers.statusRow")}
          description={description}
          control={control}
          part="status"
        />
        {loaded === undefined || loaded.models.length === 0 ? null : (
          <SettingsRow
            title={t("settings.providers.modelRow")}
            description={t("settings.providers.modelHelp")}
            control={
              <ModelPicker
                overview={loaded}
                selected={props.savedModel}
                onPick={actions.onPickModel}
                disabled={busy}
              />
            }
          />
        )}
        <LocationRow provider={provider}>
          <PathField
            savedPath={props.savedPath}
            onSave={actions.onSavePath}
            onBrowse={actions.onBrowse}
            disabled={busy}
          />
        </LocationRow>
        <RunsRow id="codex" />
      </div>
    </>
  );
}
