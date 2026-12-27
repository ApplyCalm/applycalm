import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { providerOf } from "../../shared/providers.ts";
import type { SavedSearch } from "../../shared/searches.ts";
import type { Settings } from "../../shared/settings.ts";
import { isolated } from "../format.ts";
import { SearchAgentDialog } from "../frame/SearchAgentDialog.tsx";
import { providerName } from "../settings/providers/provider-words.ts";
import { useModelNames } from "./use-model-names.ts";

interface SearchAgentLineProps {
  /** A job search with an agent of its own. */
  readonly search: SavedSearch;
  /** Whether the person picked another agent for this application. */
  readonly picked: boolean;
  readonly settings: Settings;
}

/**
 * Over the message box of a new application in a job search with its own agent: that the agent comes
 * from the search, or that a pick is for this application alone, with the dialog that changes it.
 */
export function SearchAgentLine({ search, picked, settings }: SearchAgentLineProps) {
  const { t } = useTranslation();
  // The button that opened the dialog, which takes the focus after it.
  const [anchor, open] = useState<HTMLElement>();
  const { agent } = search;
  const provider = providerName(t, providerOf(agent));
  const { nameOf } = useModelNames([agent]);
  const model = agent.model === null ? null : nameOf(agent);
  const names = {
    search: isolated(search.name),
    agent: model ? t("limits.withModel", { name: provider, model }) : provider,
  };
  return (
    <div
      data-part="search-agent"
      className="mx-4 mb-2 flex items-baseline gap-2 text-small text-ink-muted"
    >
      <p className="min-w-0 flex-1 wrap-anywhere">
        {picked ? t("start.forThisOne", names) : t("start.fromSearch", names)}
      </p>
      <Button size="small" onClick={(event) => open(event.currentTarget)}>
        {t("start.changeAgent")}
      </Button>
      {anchor === undefined ? null : (
        <SearchAgentDialog
          search={search}
          settings={settings}
          anchor={anchor}
          onClose={() => open(undefined)}
        />
      )}
    </div>
  );
}
