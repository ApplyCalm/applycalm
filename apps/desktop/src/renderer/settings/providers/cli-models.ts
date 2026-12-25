import {
  type CliProvider,
  cliProviders,
  isCliProvider,
} from "@applycalm/harness-bridge/cli/provider";
import { useEffect, useMemo, useRef, useState } from "react";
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

/**
 * The tools the last checks found, for the menu to list until it has looked for them itself. A menu
 * that asked for the models knows of its tools without a check in Settings.
 */
export function lastFound(known: KnownProviders): readonly CliProvider[] {
  const checked = new Set(
    knownTools(known).flatMap(({ overview }) => (overview.binaryPath === null ? [] : overview.id)),
  );
  return cliProviders.filter((id) => {
    const models = knownCli(known, id);
    return checked.has(id) || (models !== undefined && models.state !== "missing");
  });
}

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
  /** How many sign-ins had ended when it was asked for, and which check of every tool it is of. */
  readonly signIns: number;
  readonly generation: number;
}

interface CliModelsOptions {
  /** Counts the checks of every tool. After a new one each tool is asked anew. */
  readonly generation?: number | undefined;
  /** Shows only what the tools say now, for a place that acts on the answer by itself. */
  readonly live?: boolean;
}

/**
 * The models each of `providers` offers while `open`, asked again on each visit. The main process
 * keeps an answer a few minutes, and a list already shown stays until the new one is there.
 */
export function useCliModels(
  providers: readonly CliProvider[],
  open: boolean,
  { generation = 0, live = false }: CliModelsOptions = {},
) {
  const visit = useWindowReturn(open);
  const signIns = useSignInsEnded();
  const ids = open ? providers.join("\n") : "";
  const request = useMemo(
    () => ({ ids, visit, signIns, generation }),
    [ids, visit, signIns, generation],
  );
  // The check of every tool each provider was last asked in.
  const checked = useRef(new Map<CliProvider, number>());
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
    const { ids: asked, visit: _visit, ...of } = request;
    for (const provider of asked.split("\n").filter(isCliProvider)) {
      const fresh = of.generation > (checked.current.get(provider) ?? 0);
      checked.current.set(provider, of.generation);
      void readerOf(provider).read(async () => ({ view: await ask(provider, fresh), ...of }));
    }
  }, [request, readerOf]);
  /** Whether `provider` has yet to answer the newest check, or since the last sign-in. */
  const waiting = (provider: CliProvider) => {
    const answer = answers[provider];
    return answer?.signIns !== signIns || answer.generation !== generation;
  };
  return {
    waiting,
    viewOf: (provider: CliProvider): CliView => {
      const answer = answers[provider];
      if (live && waiting(provider)) return "loading";
      if (!answer) return knownCli(known, provider) ?? "loading";
      const { view } = answer;
      // An answer from before the last sign-in must not say "signed out" or "failed" once more.
      const old = answer.signIns !== signIns && view !== "loading" && view.state !== "models";
      return old ? "loading" : view;
    },
    retry: (provider: CliProvider) => {
      const { ids: _ids, visit: _visit, ...of } = request;
      keep((all) => ({ ...all, [provider]: { view: "loading", ...of } }));
      void readerOf(provider).read(async () => ({ view: await ask(provider, true), ...of }));
    },
  };
}
