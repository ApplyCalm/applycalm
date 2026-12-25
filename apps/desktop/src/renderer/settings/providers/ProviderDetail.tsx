import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { TFunction } from "i18next";
import { Download, ExternalLink } from "lucide-react";
import { useState, type MouseEvent, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderId, ProviderOverview } from "../../../shared/providers.ts";
import { cliOf } from "../../../shared/settings.ts";
import { StatusLine, Version } from "./ProvidersPanel.tsx";
import type { CheckPhase } from "./provider-status.ts";
import { foundInWords, type ProviderStatus, providerName } from "./provider-words.ts";
import { CliRows, type CliProps } from "./CliRows.tsx";
import { LimitRow } from "./LimitRow.tsx";
import { PiRows, type PiProps } from "./PiRows.tsx";
import { OpenCodeRows, type OpenCodeProps } from "./OpenCodeRows.tsx";
import { SettingsRow } from "./SettingsRow.tsx";
import { FolderRow, PathField, ToolSetupRows } from "./ToolSetupRows.tsx";
import { type ToolSetups, useUnreadable } from "./use-tool-setup.ts";
import { useRowsFocus } from "./use-kept-focus.ts";

/** What the last install or sign-in said, under the status row. */
export type ProviderNotice =
  | "installingHint"
  | "installed"
  | "installFailed"
  | "installCancelled"
  | "signingInHint"
  | "signInChecking"
  | "signInCancelling"
  | "signingInKeyHint"
  | "keyUnconfirmed"
  | "keyMayBill"
  | "signedInDone"
  | "signInCancelled"
  | "signingOut"
  | "signOutBusy"
  | "signOutFailed"
  | "signInFailed"
  | "signInHomeChanged"
  | "signInPageNotOpened"
  | "signInLinkCopied"
  | "signInLinkNotCopied";

const FAILURES: ReadonlySet<ProviderNotice> = new Set([
  "installFailed",
  "signOutBusy",
  "signOutFailed",
  "signInFailed",
  "keyUnconfirmed",
  "keyMayBill",
  "signInHomeChanged",
  "signInPageNotOpened",
  "signInLinkNotCopied",
]);

export function NoticeLine({
  notice,
  name,
}: {
  readonly notice: ProviderNotice;
  readonly name: string;
}) {
  const { t } = useTranslation();
  const words: Record<ProviderNotice, string> = {
    installingHint: t("settings.providers.installingHint", { name }),
    installed: t("settings.providers.installed", { name }),
    installFailed: t("settings.providers.installFailed"),
    installCancelled: t("settings.providers.installCancelled"),
    signingInHint: t("settings.providers.signingInHint"),
    signInChecking: t("settings.providers.signInChecking"),
    signInCancelling: t("settings.providers.signInCancelling"),
    signingInKeyHint: t("settings.providers.signingInKeyHint"),
    keyUnconfirmed: t("settings.providers.keyUnconfirmed"),
    keyMayBill: t("settings.providers.keyMayBill"),
    signedInDone: t("settings.providers.signedInDone"),
    signInCancelled: t("settings.providers.signInCancelled"),
    signingOut: t("settings.providers.signingOut"),
    signOutBusy: t("settings.providers.signOutBusy"),
    signOutFailed: t("settings.providers.signOutFailed"),
    signInFailed: t("settings.providers.signInFailed"),
    signInHomeChanged: t("settings.providers.signInHomeChanged"),
    signInPageNotOpened: t("settings.providers.signInPageNotOpened"),
    signInLinkCopied: t("settings.providers.signInLinkCopied"),
    signInLinkNotCopied: t("settings.providers.signInLinkNotCopied"),
  };
  const failed = FAILURES.has(notice);
  return (
    <p role={failed ? "alert" : "status"} className={failed ? "text-danger" : "text-ink-muted"}>
      {words[notice]}
    </p>
  );
}

interface DetailHeaderProps {
  readonly id: ProviderId;
  /** A name of the person's own, as a Codex account's, in place of the provider's. */
  readonly title?: string | undefined;
  readonly version: string;
  readonly status: ProviderStatus;
  /** Whether the status is an old one, with a new check over a second on its way. */
  readonly slow?: boolean | undefined;
  /** A control for the whole provider, at the header's end. */
  readonly action?: ReactNode;
  /** Given, the heading can take the focus, as after a reset that took its control away. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}

/** The selected provider's name, version and status, over its rows. */
export function DetailHeader(props: DetailHeaderProps) {
  const { id, title, version, status, slow, action, headingRef } = props;
  const { t } = useTranslation();
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3">
      <h3
        ref={headingRef}
        tabIndex={headingRef === undefined ? undefined : -1}
        className="wrap-anywhere text-heading font-medium text-ink outline-none"
      >
        {title ?? providerName(t, id)}
      </h3>
      <Version version={version} />
      <span className="ms-auto flex items-center gap-2">
        <StatusLine status={status} slow={slow} />
        {action}
      </span>
    </div>
  );
}

/** Where ApplyCalm found the provider's tool, and how. A path the person set stands in its field. */
export function LocationRow({
  provider,
  children,
}: {
  readonly provider: ProviderOverview;
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation();
  const name = providerName(t, provider.id);
  const found =
    provider.binaryPath === null ||
    provider.foundIn === null ||
    provider.foundIn === "configured" ? undefined : (
      <span className="flex flex-col gap-0.5">
        <span>{foundInWords(t, provider.foundIn, name)}</span>
        {/* An inline bdi, so the line starts where the page's language starts, as its neighbours do. */}
        <span className="break-all text-ink">
          <bdi dir="ltr">{provider.binaryPath}</bdi>
        </span>
      </span>
    );
  if (found === undefined && children === undefined) return null;
  return (
    <SettingsRow title={t("settings.providers.locationRow")} description={found} part="location">
      {children}
    </SettingsRow>
  );
}

/** Codex runs applications with no model to choose first. */
export function RunsRow() {
  const { t } = useTranslation();
  return (
    <SettingsRow
      title={t("settings.providers.runsRow")}
      description={t("settings.providers.runsYes")}
    />
  );
}

/** What the status row says about a provider ApplyCalm only finds. */
export function foundWords(t: TFunction, provider: ProviderOverview) {
  if (provider.state === "found")
    return provider.id === "pi"
      ? t("settings.providers.pi.available")
      : provider.id === "opencode"
        ? t("settings.providers.openCode.available")
        : t("settings.providers.cli.available", { name: providerName(t, provider.id) });
  if (provider.state === "error") return t("settings.providers.state.error");
  return provider.desktopApp
    ? t("settings.providers.state.missingDesktop")
    : t("settings.providers.state.missing");
}

interface InstallButtonsProps {
  readonly installable: boolean;
  readonly installing: boolean;
  readonly checking?: boolean;
  readonly onInstall: () => void;
  readonly onCancel: () => void;
  readonly onGuide: () => void;
}

/**
 * Install through the vendor's own script, or the vendor's guide when there is no script. A running
 * install offers its Cancel in Install's place, as T3 Code's "Cancel installation".
 */
export function InstallButtons(props: InstallButtonsProps) {
  const { t } = useTranslation();
  // Cancel takes Install's place, so the second click of a double click on Install lands on it.
  const cancel = (event: MouseEvent) => {
    if (event.detail < 2) props.onCancel();
  };
  const install = props.installing ? (
    <Button size="small" onClick={cancel}>
      {t("settings.providers.cancelInstall")}
    </Button>
  ) : (
    <Button
      kind="main"
      size="small"
      icon={Download}
      aria-disabled={props.checking}
      className="aria-disabled:bg-sunken aria-disabled:text-ink-muted aria-disabled:hover:bg-lit"
      onClick={() => {
        if (!props.checking) props.onInstall();
      }}
    >
      {t("settings.providers.install")}
    </Button>
  );
  return (
    <>
      {props.installable ? install : null}
      <Button size="small" icon={ExternalLink} onClick={props.onGuide}>
        {t("settings.providers.openGuide")}
      </Button>
    </>
  );
}

interface ProviderDetailProps extends OpenCodeProps, PiProps, CliProps {
  readonly provider: ProviderOverview;
  /** What the person set for the tool itself, such as its path. */
  readonly setups: ToolSetups;
  readonly phase: CheckPhase;
  readonly status: ProviderStatus;
  readonly slow?: boolean | undefined;
  /** Counts the checks of every tool, each of which asks this one for its models again. */
  readonly generation?: number | undefined;
  readonly refreshing?: boolean;
  /** Whether a scan runs that any tool has yet to answer. No install starts meanwhile. */
  readonly scanning?: boolean;
  readonly installing: boolean;
  readonly notice: ProviderNotice | undefined;
  readonly onInstall: () => void;
  readonly onCancelInstall: () => void;
  readonly onGuide: () => void;
}

function statusWords(
  t: TFunction,
  { provider, setups, phase, piModel, openCode, cliModel, refreshing }: ProviderDetailProps,
) {
  // A tool that was missing may be there now, as people come back from installing one.
  if (phase === "checking" || (refreshing && provider.state === "missing"))
    return t("settings.providers.checking");
  if (provider.id === "pi" && piModel && provider.state === "found")
    return t("settings.providers.pi.saved", { model: piModel });
  const model =
    provider.id === "opencode"
      ? openCode?.model
      : cliOf(cliModel) === provider.id
        ? cliModel?.slice(provider.id.length + 1)
        : undefined;
  if (model && provider.state === "found")
    return t("settings.providers.openCode.current", { model });
  if (phase === "failed") return t("settings.providers.checkFailed");
  if (provider.state === "missing" && setups.of(provider.id).path !== undefined)
    return t("settings.providers.state.pathMissing", { name: providerName(t, provider.id) });
  return foundWords(t, provider);
}

function StatusDescription(props: ProviderDetailProps) {
  const { provider, notice, setups } = props;
  const { t } = useTranslation();
  const unreadable = useUnreadable(setups, provider.id);
  const name = providerName(t, provider.id);
  const words =
    unreadable && props.phase === "answered" && provider.state === "error"
      ? t("settings.providers.state.valueUnreadable", { name })
      : statusWords(t, props);
  return (
    <div className="flex flex-col gap-1">
      <p className="wrap-anywhere">{words}</p>
      {notice === undefined ? null : <NoticeLine notice={notice} name={name} />}
    </div>
  );
}

// Keep a draft while the same installation is being checked. A new path or version
// can offer different models, even if no check saw the tool disappear.
function useOpenCodeKey(provider: ProviderOverview, phase: CheckPhase) {
  const [last, remember] = useState<string>();
  if (provider.id !== "opencode" || phase !== "answered" || provider.state === "error") return last;
  const key = JSON.stringify([provider.binaryPath, provider.version]);
  if (last !== key) remember(key);
  return key;
}

/** The models of the selected provider, and the one new applications start with. */
function ModelRows(props: ProviderDetailProps & { readonly openCodeKey: string | undefined }) {
  const { provider, phase, refreshing, openCodeKey } = props;
  return provider.id === "pi" ? (
    <PiRows
      key={phase === "answered" && provider.state === "missing" ? "missing" : "pi"}
      {...props}
      installed={provider.state === "found"}
      checking={refreshing || phase === "checking"}
    />
  ) : provider.id === "opencode" ? (
    <OpenCodeRows
      key={openCodeKey}
      refreshing={!!refreshing}
      generation={props.generation}
      pickerState={props.pickerState}
      available={provider.state === "found"}
      openCode={props.openCode}
      onOpenCode={props.onOpenCode}
    />
  ) : isCliProvider(provider.id) ? (
    <CliRows
      key={provider.id}
      provider={provider.id}
      generation={props.generation}
      installed={provider.state === "found"}
      pickerState={props.pickerState}
      cliModel={props.cliModel}
      cliEffort={props.cliEffort}
      onCli={props.onCli}
    />
  ) : null;
}

/** The selected provider’s status, installation and model settings. */
export function ProviderDetail(props: ProviderDetailProps) {
  const { provider, phase, refreshing } = props;
  const openCodeKey = useOpenCodeKey(provider, phase);
  const { t } = useTranslation();
  const rows = useRowsFocus(props.pickerState?.headingRef);
  // A tool that is there but does not answer keeps the guide, which says how to set it up again.
  // A running install keeps its Cancel through a check, whatever the check finds.
  const missing = provider.state === "missing";
  // No install and no guide would change the saved path, which ApplyCalm keeps using.
  const astray = missing && props.setups.of(provider.id).path !== undefined;
  const own = { id: provider.id, setups: props.setups, disabled: props.installing };
  const control =
    props.installing ||
    (phase === "answered" && !astray && (missing || provider.state === "error")) ? (
      <InstallButtons
        installable={props.installing || (missing && provider.installable)}
        checking={!!refreshing || !!props.scanning}
        installing={props.installing}
        onInstall={props.onInstall}
        onCancel={props.onCancelInstall}
        onGuide={props.onGuide}
      />
    ) : undefined;
  return (
    <>
      <DetailHeader
        id={provider.id}
        version={provider.version}
        status={props.status}
        slow={props.slow}
        headingRef={props.pickerState?.headingRef}
      />
      <div {...rows} className="flex flex-col divide-y divide-line">
        <SettingsRow
          title={t("settings.providers.statusRow")}
          description={<StatusDescription {...props} />}
          control={control}
          part="status"
        />
        <LocationRow provider={provider}>
          <PathField key={provider.id} {...own} />
        </LocationRow>
        <FolderRow key={`${provider.id} folder`} {...own} />
        <ModelRows {...props} openCodeKey={openCodeKey} />
        {missing ? null : <LimitRow provider={provider.id} />}
        <ToolSetupRows key={provider.id} {...own} />
      </div>
    </>
  );
}
