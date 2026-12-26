// The models of the agents on show, each by its name (two-agents.ts).
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { knownCodex, useKnownProviders } from "../known-providers.ts";
import { readCatalog } from "../settings/providers/use-codex-accounts.ts";
import { accountOf } from "./codex-catalogs.ts";
import { isTool, modelNamed, modelRan, type Runs, sameModel } from "./two-agents.ts";

/**
 * Names the model an agent runs, or a past run of it ran on, and reads the list of a Codex account
 * no check has told of yet.
 */
export function useModelNames(agents: readonly Runs[]) {
  const { t } = useTranslation();
  const known = useKnownProviders();
  const asked = useRef(new Set<string>());
  const unread = agents
    .filter((agent) => !isTool(agent) && !knownCodex(known, agent.account)?.models.length)
    .map(({ account }) => account ?? "codex")
    .join("\n");
  useEffect(() => {
    if (!unread) return;
    for (const source of unread.split("\n")) {
      if (asked.current.has(source)) continue;
      asked.current.add(source);
      // The answer comes with the other known ones, and one that fails leaves "Default model".
      void readCatalog(accountOf(source));
    }
  }, [unread]);
  return {
    nameOf: (agent: Runs) => modelNamed(known, agent).name ?? t("twoModels.defaultModel"),
    ranOn: (agent: Runs) => modelRan(known, agent) ?? t("twoModels.defaultModel"),
    same: (one: Runs, two: Runs) => sameModel(known, one, two),
  };
}
