import { type CliProvider, isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { useEffect, useMemo, useState } from "react";
import type { CliCatalog } from "../../../shared/settings.ts";
import type { KnownProviders } from "../../../shared/known-providers.ts";
import { knownCli, knownTools, useKnownProviders } from "../../known-providers.ts";
import { latestReads, type LatestReads } from "../../latest.ts";
import { useSignInsEnded } from "./provider-sign-in.ts";
import { useWindowReturn } from "./use-installations.ts";

export type CliView = CliCatalog | "loading";

const FAILED: CliCatalog = { state: "failed", models: [] };

const ask = (provider: CliProvider, fresh = false): Promise<CliCatalog> =>
  window.applycalm.getCliModels(fresh ? { provider, fresh } : { provider }).catch(() => FAILED);

/** The tools the last check found, for the menu to list until it has looked for them itself. */
const lastFound = (known: KnownProviders): readonly CliProvider[] =>
  knownTools(known)
    .filter(({ overview }) => overview.binaryPath !== null)
    .map(({ overview }) => overview.id)
    .filter(isCliProvider);

/** Which of these providers' tools are on this computer, looked for again when the person returns. */
export function useCliFound(enabled: boolean): readonly CliProvider[] {
  const visit = useWindowReturn(enabled);
  const request = useMemo(() => ({ enabled, visit }), [enabled, visit]);
  const [found, keep] = useState<readonly CliProvider[]>();
  const known = useKnownProviders();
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
  return useMemo(() => found ?? lastFound(known), [found, known]);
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
  const known = useKnownProviders();
  // An answer that comes after a newer ask of the same provider is dropped.
  const [readerOf] = useState(() => {
    const readers = new Map<CliProvider, LatestReads<Answer>>();
    return (provider: CliProvider) => {
      const reads =
        readers.get(provider) ??
        latestReads<Answer>((answer) => keep((all) => ({ ...all, [provider]: answer })));
      readers.set(provider, reads);
      return reads;
    };
  });
  useEffect(() => {
    const { signIns: asked } = request;
    for (const provider of request.ids.split("\n").filter(isCliProvider))
      void readerOf(provider).read(async () => ({ view: await ask(provider), signIns: asked }));
  }, [request, readerOf]);
  return {
    viewOf: (provider: CliProvider): CliView => {
      const answer = answers[provider];
      if (!answer) return knownCli(known, provider) ?? "loading";
      const { view } = answer;
      // An answer from before the last sign-in must not say "signed out" or "failed" once more.
      const old = answer.signIns !== signIns && view !== "loading" && view.state !== "models";
      return old ? "loading" : view;
    },
    retry: (provider: CliProvider) => {
      const { signIns: asked } = request;
      keep((all) => ({ ...all, [provider]: { view: "loading", signIns: asked } }));
      void readerOf(provider).read(async () => ({
        view: await ask(provider, true),
        signIns: asked,
      }));
    },
  };
}
