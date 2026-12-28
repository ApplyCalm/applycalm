import { Combobox } from "@base-ui/react/combobox";
import { Button } from "@applycalm/ui";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Download, Settings } from "lucide-react";
import { cliWords, providerName } from "../settings/providers/provider-words.ts";
import { asksSignIn, useProviderSignIn } from "../settings/providers/provider-sign-in.ts";
import { ToolSignIn } from "../settings/providers/ToolSignIn.tsx";
import type { ItemGroup, ModelBrowser } from "./picker-models.ts";
import { SettingsLink } from "./RunFixes.tsx";
import { entrySource } from "./sources.ts";

interface StatusProps {
  readonly browser: ModelBrowser;
  readonly searching: boolean;
  readonly groups: readonly ItemGroup[];
  readonly searchRef: RefObject<HTMLInputElement | null>;
  /** Closes the menu, as a page of Settings opens over it. */
  readonly close: () => void;
}

/** Why a provider's own tab has no models to pick, with the sign-in of its tool. */
export function CliStatusLine({
  provider,
  account,
  state,
  waiting = false,
  empty = false,
}: Pick<NonNullable<ModelBrowser["directStatus"]["cli"]>, "provider" | "state"> & {
  /** The setup the person added, or null for the provider's own. */
  readonly account?: string | null;
  /** Whether `state` is the last visit's answer, on which no sign-in starts. */
  readonly waiting?: boolean;
  readonly empty?: boolean;
}) {
  const { t } = useTranslation();
  const words = cliWords(t, provider);
  // Where the line stands under the account's own row, that row has the sign-in.
  const again = asksSignIn(useProviderSignIn(account ?? provider).state) && !empty;
  if (state === "failed" && again) return <ToolSignIn {...{ provider, account, waiting }} told />;
  if (state === "signedOut") return <ToolSignIn {...{ provider, account, waiting }} />;
  if (state === "failed") return <p>{t("settings.providers.cli.failed", words)}</p>;
  if (state === "missing") return <p>{t("settings.providers.cli.missing", words)}</p>;
  return empty ? <p>{t("settings.providers.cli.empty", words)}</p> : null;
}

/** The provider's page in Settings that the words above name, once one of them does. */
function FixInSettings({
  direct,
  close,
}: Pick<StatusProps, "close"> & { readonly direct: ModelBrowser["directStatus"] }) {
  const { t } = useTranslation();
  const { cli, homeChanged, accountFolderChanged, folderUnusable, changedAccount } = direct;
  const noCodex = direct.codexMissing ? "codex" : undefined;
  const missing = cli?.state === "missing" ? cli.provider : noCodex;
  const changed = homeChanged || accountFolderChanged;
  if (!changed && !folderUnusable && missing === undefined) return null;
  const name = providerName(t, missing ?? "codex");
  const account = changed && changedAccount !== null ? `/${changedAccount}` : "";
  return (
    <SettingsLink
      onPress={close}
      icon={missing === undefined ? Settings : Download}
      page={missing === undefined ? `/codex${account}` : `/${missing}`}
      words={missing === undefined ? t("run.fix.open", { name }) : t("run.fix.install", { name })}
    />
  );
}

/** What helps where models are missing. Side by side, as a short window has little room for it. */
function Repairs({
  direct,
  searchRef,
  close,
}: Pick<StatusProps, "searchRef" | "close"> & { readonly direct: ModelBrowser["directStatus"] }) {
  const { t } = useTranslation();
  return (
    <div className="mx-2 flex shrink-0 flex-wrap gap-1 not-last:mb-1 empty:hidden">
      <FixInSettings direct={direct} close={close} />
      {direct.retry ? (
        <Button
          size="small"
          className="h-auto! min-h-8 text-start"
          onClick={() => {
            searchRef.current?.focus();
            direct.retry?.();
          }}
        >
          {t("settings.providers.openCode.retry")}
        </Button>
      ) : null}
    </div>
  );
}

export function ModelsStatus({ browser, searching, groups, searchRef, close }: StatusProps) {
  const { t } = useTranslation();
  const direct = searching ? browser.searchDirect : browser.directStatus;
  const catalog = searching ? browser.searchStatus : browser.status;
  const showPiHelp =
    entrySource(browser.view) === "pi" || (!searching && browser.view === "favorites");
  const unavailable = groups.some(
    (group) => entrySource(group.id) === "openCode" && group.items.some((item) => item.unavailable),
  );
  const words = {
    checking: t("composer.checkingModels"),
    failed: t("composer.modelsFailed"),
    folderUnusable: t("composer.folderUnusable"),
    homeChanged: t("composer.homeChanged"),
    accountFolderChanged: t("composer.accountFolderChanged"),
  };
  return (
    <>
      <Combobox.Status className="min-h-0 overflow-y-auto px-2 text-small text-ink-muted not-empty:my-1.5 has-[>p:only-child]:shrink-0">
        {catalog === "loading" ? <p>{words.checking}</p> : null}
        {direct.homeChanged ? <p>{words.homeChanged}</p> : null}
        {direct.accountFolderChanged ? <p>{words.accountFolderChanged}</p> : null}
        {direct.folderUnusable ? <p>{words.folderUnusable}</p> : null}
        {direct.codexFailed ? <p>{words.failed}</p> : null}
        {direct.codexMissing ? <p>{t("composer.codexMissing")}</p> : null}
        {direct.pi ? <p>{t("settings.providers.pi.failed")}</p> : null}
        {direct.piSignIn && showPiHelp ? (
          <p className="wrap-anywhere">{t("settings.providers.pi.signIn")}</p>
        ) : null}
        {direct.cli ? <CliStatusLine {...direct.cli} /> : null}
        {searching || browser.view === "all"
          ? browser.sources
              .filter(({ id }) => browser.cliNotReady.includes(id))
              .map(({ id, name }) => (
                <p key={id}>{t("settings.providers.cli.notReady", { name })}</p>
              ))
          : null}
        {direct.openCode ? <p>{t("settings.providers.openCode.failed")}</p> : null}
        {direct.signIn ? (
          <p>{t("settings.providers.openCode.signIn")}</p>
        ) : unavailable && !direct.openCode && !direct.checkingOpenCode ? (
          <p>{t("settings.providers.openCode.unavailable")}</p>
        ) : null}
      </Combobox.Status>
      <Repairs direct={direct} searchRef={searchRef} close={close} />
    </>
  );
}
