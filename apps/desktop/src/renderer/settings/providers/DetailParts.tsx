// What the page of Codex and the pages of the other providers are both made of.
import type { TFunction } from "i18next";
import { Download, ExternalLink } from "lucide-react";
import type { MouseEvent, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderId, ProviderOverview } from "../../../shared/providers.ts";
import type { AccountColour } from "../../../shared/account-look.ts";
import { ColourDot } from "../../account-colour.tsx";
import { StatusLine, Version } from "./ProvidersPanel.tsx";
import { foundInWords, type ProviderStatus, providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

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
  /** The name of an account the person added, which stands after the provider's. */
  readonly account?: string | undefined;
  readonly colour?: AccountColour | undefined;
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
  const { id, account, colour, version, status, slow, action, headingRef } = props;
  const { t } = useTranslation();
  const provider = providerName(t, id);
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3">
      <h3
        ref={headingRef}
        tabIndex={headingRef === undefined ? undefined : -1}
        className="wrap-anywhere text-heading font-medium text-ink outline-none"
      >
        {account === undefined
          ? provider
          : t("settings.providers.accountTitle", { provider, name: account })}
      </h3>
      <ColourDot colour={colour} />
      <Version version={version} />
      <span className="ms-auto flex items-center gap-2">
        <StatusLine status={status} slow={slow} />
        {action}
      </span>
    </div>
  );
}

interface LocationRowProps {
  readonly provider: ProviderOverview;
  /** Whether the path set is the provider's own, which an added setup with none of its own runs. */
  readonly follows?: boolean;
  readonly children?: ReactNode;
}

/** Where ApplyCalm found the provider's tool, and how. A path the person set stands in its field. */
export function LocationRow({ provider, follows = false, children }: LocationRowProps) {
  const { t } = useTranslation();
  const name = providerName(t, provider.id);
  const { foundIn, binaryPath, state } = provider;
  const where =
    state === "missing" || foundIn === null || (foundIn === "configured" && !follows)
      ? undefined
      : foundIn === "configured"
        ? t("settings.providers.foundAtSet", { name })
        : foundInWords(t, foundIn, name);
  const found =
    binaryPath === null || where === undefined ? undefined : (
      <span className="flex flex-col gap-0.5">
        <span>{where}</span>
        {/* An inline bdi, so the line starts where the page's language starts, as its neighbours do. */}
        <span className="break-all text-ink">
          <bdi dir="ltr">{binaryPath}</bdi>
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

/** What the status row says of a tool that is here, by its sign-in or its key. */
function hereWords(t: TFunction, id: ProviderId, status: ProviderStatus) {
  const name = providerName(t, id);
  if (status === "checking") return t("settings.providers.checking");
  if (status === "ready") return t("settings.providers.state.ready", { name });
  if (id === "pi" || id === "opencode") {
    if (status === "found") return t("settings.providers.state.keyUnread", { name });
    return id === "pi"
      ? t("settings.providers.pi.needsKey")
      : t("settings.providers.openCode.needsKey");
  }
  return status === "signedOut"
    ? t("settings.providers.state.signedOut", { name })
    : t("settings.providers.state.signInUnread", { name });
}

/** What the status row says about a provider other than Codex. */
export function foundWords(t: TFunction, provider: ProviderOverview, status: ProviderStatus) {
  if (provider.state === "found") return hereWords(t, provider.id, status);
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
