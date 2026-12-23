import { type CliProvider, isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { useEffect, useMemo, useState } from "react";
import type { CliCatalog } from "../../../shared/settings.ts";
import { useSignInsEnded } from "./provider-sign-in.ts";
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

interface Answer {
  readonly view: CliView;
  /** How many sign-ins had ended when it was asked for. */
  readonly signIns: number;
}

/**
 * The models each of `providers` offers while `open`, asked again on each visit. The main process
 * keeps an answer a few minutes, and a list already shown stays until the new one is there.
 */
export function useCliModels(providers: readonly CliProvider[], open: boolean) {
  const visit = useWindowReturn(open);
  const signIns = useSignInsEnded();
  const ids = open ? providers.join("\n") : "";
  const request = useMemo(() => ({ ids, visit, signIns }), [ids, visit, signIns]);
  const [answers, keep] = useState<Partial<Record<CliProvider, Answer>>>({});
  useEffect(() => {
    for (const provider of request.ids.split("\n").filter(isCliProvider))
      void ask(provider).then((view) =>
        keep((all) => ({ ...all, [provider]: { view, signIns: request.signIns } })),
      );
  }, [request]);
  return {
    viewOf: (provider: CliProvider): CliView => {
      const answer = answers[provider];
      if (!answer) return "loading";
      const { view } = answer;
      // An answer from before the last sign-in must not say "signed out" once more.
      const old = answer.signIns !== signIns && view !== "loading" && view.state === "signedOut";
      return old ? "loading" : view;
    },
    retry: (provider: CliProvider) => {
      const show = (view: CliView) =>
        keep((all) => ({ ...all, [provider]: { view, signIns: request.signIns } }));
      show("loading");
      void ask(provider, true).then(show);
    },
  };
}
