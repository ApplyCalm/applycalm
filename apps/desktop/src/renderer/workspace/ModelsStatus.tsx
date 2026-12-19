import { Combobox } from "@base-ui/react/combobox";
import { useTranslation } from "react-i18next";
import { modelsStatus } from "./agent-pick.ts";
import type { ModelBrowser } from "./picker-models.ts";

interface StatusProps {
  readonly browser: ModelBrowser;
  readonly searching: boolean;
}

export function ModelsStatus({ browser, searching }: StatusProps) {
  const { t } = useTranslation();
  const direct = searching ? browser.searchDirect : browser.directStatus;
  const catalog = searching ? browser.searchStatus : browser.status;
  const showPiHelp = browser.view === "pi" || (!searching && browser.view === "favorites");
  const why = direct.codex === undefined ? undefined : modelsStatus(direct.codex);
  const groups = searching ? browser.searchGroups : browser.shown;
  const unavailable = groups.some((group) => group.items.some((item) => item.unavailable));
  const words = {
    checking: t("composer.checkingModels"),
    failed: t("composer.modelsFailed"),
    homeChanged: t("composer.homeChanged"),
  };
  return (
    <Combobox.Status className="px-1 text-small text-ink-muted not-empty:py-1.5">
      {catalog === "loading" ? <p>{words.checking}</p> : null}
      {why && why !== "checking" ? <p>{words[why]}</p> : null}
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
  );
}
