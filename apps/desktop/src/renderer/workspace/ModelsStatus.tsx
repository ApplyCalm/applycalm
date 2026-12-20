import { Combobox } from "@base-ui/react/combobox";
import { Button } from "@applycalm/ui";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { ItemGroup, ModelBrowser } from "./picker-models.ts";

interface StatusProps {
  readonly browser: ModelBrowser;
  readonly searching: boolean;
  readonly groups: readonly ItemGroup[];
  readonly searchRef: RefObject<HTMLInputElement | null>;
}

export function ModelsStatus({ browser, searching, groups, searchRef }: StatusProps) {
  const { t } = useTranslation();
  const direct = searching ? browser.searchDirect : browser.directStatus;
  const catalog = searching ? browser.searchStatus : browser.status;
  const showPiHelp = browser.view === "pi" || (!searching && browser.view === "favorites");
  const unavailable = groups.some(
    (group) => group.id === "openCode" && group.items.some((item) => item.unavailable),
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
      <Combobox.Status className="min-h-0 overflow-y-auto px-1 text-small text-ink-muted not-empty:my-1.5 has-[>p:only-child]:shrink-0">
        {catalog === "loading" ? <p>{words.checking}</p> : null}
        {direct.homeChanged ? <p>{words.homeChanged}</p> : null}
        {direct.accountFolderChanged ? <p>{words.accountFolderChanged}</p> : null}
        {direct.folderUnusable ? <p>{words.folderUnusable}</p> : null}
        {direct.codexFailed ? <p>{words.failed}</p> : null}
        {direct.pi ? <p>{t("settings.providers.pi.failed")}</p> : null}
        {direct.piSignIn && showPiHelp ? (
          <p className="wrap-anywhere">{t("settings.providers.pi.signIn")}</p>
        ) : null}
        {direct.openCode ? <p>{t("settings.providers.openCode.failed")}</p> : null}
        {direct.signIn ? (
          <p>{t("settings.providers.openCode.signIn")}</p>
        ) : unavailable && !direct.openCode && !direct.checkingOpenCode ? (
          <p>{t("settings.providers.openCode.unavailable")}</p>
        ) : null}
      </Combobox.Status>
      {direct.retry ? (
        <Button
          size="small"
          className="mx-1 h-auto! min-h-8 self-start text-start not-last:mb-1"
          onClick={() => {
            searchRef.current?.focus();
            direct.retry?.();
          }}
        >
          {t("settings.providers.openCode.retry")}
        </Button>
      ) : null}
    </>
  );
}
