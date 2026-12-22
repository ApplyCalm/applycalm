import { type CliProvider, isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { useEffect, useMemo, useState } from "react";
import type { CliCatalog } from "../../../shared/settings.ts";
import { useWindowReturn } from "./use-installations.ts";

export type CliView = CliCatalog | "loading";

const FAILED: CliCatalog = { state: "failed", models: [] };

const ask = (provider: CliProvider, fresh = false): Promise<CliCatalog> =>
  window.applycalm.getCliModels(fresh ? { provider, fresh } : { provider }).catch(() => FAILED);

/** Which of these providers' tools are on this computer, looked for again when the person returns. */
export function useCliFound(enabled: boolean): readonly CliProvider[] {
  const visit = useWindowReturn(enabled);
  const request = useMemo(() => ({ enabled, visit }), [enabled, visit]);
  const [found, keep] = useState<readonly CliProvider[]>([]);
  useEffect(() => {
    if (!request.enabled) return undefined;
    let current = true;
    const receive = (providers: readonly CliProvider[]) => {
      if (current) keep(providers);
    };
    void window.applycalm.getCliProviders().then(receive, window.reportError);
    return () => {
      current = false;
    };
  }, [request]);
  return found;
}

/**
 * The models each of `providers` offers while `open`, asked again on each visit. The main process
 * keeps an answer a few minutes, and a list already shown stays until the new one is there.
 */
export function useCliModels(providers: readonly CliProvider[], open: boolean) {
  const visit = useWindowReturn(open);
  const ids = open ? providers.join("\n") : "";
  const request = useMemo(() => ({ ids, visit }), [ids, visit]);
  const [views, show] = useState<Partial<Record<CliProvider, CliView>>>({});
  useEffect(() => {
    for (const provider of request.ids.split("\n").filter(isCliProvider))
      void ask(provider).then((view) => show((all) => ({ ...all, [provider]: view })));
  }, [request]);
  return {
    viewOf: (provider: CliProvider): CliView => views[provider] ?? "loading",
    retry: (provider: CliProvider) => {
      show((all) => ({ ...all, [provider]: "loading" }));
      void ask(provider, true).then((view) => show((all) => ({ ...all, [provider]: view })));
    },
  };
}
