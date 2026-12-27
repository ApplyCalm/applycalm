import { cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { useTranslation } from "react-i18next";
import type { Agent } from "../../shared/job.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { useLanguage } from "../i18n.ts";
import { lostLevel } from "../settings/providers/codex-traits.ts";
import { cliWords } from "../settings/providers/provider-words.ts";
import { isCodexSource } from "./pending-picks.ts";
import type { ModelBrowser } from "./picker-models.ts";
import { cliOfSource, entrySource } from "./sources.ts";

interface NoticeProps {
  readonly browser: ModelBrowser;
  readonly agent: Agent;
  readonly search: { readonly query: string };
  /** What a pick applies to, or nothing for the next turn of an application. */
  readonly applies: string | undefined;
  /** The same for a message box with no application yet. */
  readonly starts: string | undefined;
}

/** What a pick is for, and where the application's details go. */
export function PickerNotice({ browser, agent, search, applies, starts }: NoticeProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  // Only a job search with an agent of its own goes past a pick.
  const searches = useFrameData().searches?.some(({ ownAgent }) => ownAgent) === true;
  const list = search.query.trim() ? browser.searchGroups : browser.shown;
  const names = (id: string) => {
    const models = list
      .filter((group) => entrySource(group.id) === id)
      .flatMap(({ items }) => items);
    const vendors = [...new Set(models.map((item) => item.value.split("/")[0] ?? item.value))];
    return new Intl.ListFormat(language, { type: "disjunction" }).format(vendors);
  };
  const providers = names("pi");
  const direct = names("openCode");
  // Every company whose model can be picked here, or else the one in use.
  const offered = cliProviders.filter((id) =>
    list.some(
      (group) => cliOfSource(group.id) === id && group.items.some((item) => !item.unavailable),
    ),
  );
  const [cli = agent.cli, ...others] = offered;
  const vendors = new Intl.ListFormat(language, { type: "disjunction" }).format(
    offered.map((id) => cliWords(t, id).vendor),
  );
  // A row of an account counts too, as it can stand here before any of its models.
  const codex = list.some(({ items }) => items.some(({ source }) => isCodexSource(source.id)));
  const { tool } = browser;
  const retired = lostLevel(tool?.model?.reasoningEfforts, agent.effort ?? undefined);
  return (
    <div className="px-2 py-1 text-meta text-ink-muted">
      {retired ? <p role="alert">{t("settings.providers.effortRetired")}</p> : null}
      <p>
        {applies ?? starts ?? t("composer.nextTurn")}
        {applies === undefined && searches ? ` ${t("composer.searchesKeep")}` : null}
      </p>
      {codex ? <p>{t("settings.providers.codexSharing")}</p> : null}
      {providers ? <p>{t("settings.providers.pi.sharing", { providers })}</p> : null}
      {direct ? <p>{t("settings.providers.openCode.sharing", { providers: direct })}</p> : null}
      {others.length ? (
        <p>{t("settings.providers.cli.sharingAny", { vendors })}</p>
      ) : cli ? (
        <p>{t("settings.providers.cli.sharing", cliWords(t, cli))}</p>
      ) : null}
    </div>
  );
}
