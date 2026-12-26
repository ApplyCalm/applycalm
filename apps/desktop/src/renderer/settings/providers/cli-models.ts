import { type CliProvider, cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CliCatalog } from "../../../shared/settings.ts";
import type { KnownProviders } from "../../../shared/known-providers.ts";
import { accountOfKey, providerOfKey, type ToolKey } from "../../../shared/providers.ts";
import { knownCli, knownTools, useKnownProviders } from "../../known-providers.ts";
import { useAndCustom } from "../../custom-models.ts";
import { readsByKey } from "../../latest.ts";
import { useSignInsEnded } from "./provider-sign-in.ts";
import { useWindowReturn } from "./use-installations.ts";

export type CliView = CliCatalog | "loading";

const FAILED: CliCatalog = { state: "failed", models: [] };

async function ask(key: ToolKey, fresh = false): Promise<CliCatalog> {
  const provider = cliProviders.find((id) => id === providerOfKey(key));
  if (provider === undefined) return FAILED;
  const account = accountOfKey(key);
  const whose = account === null ? { provider } : { provider, account };
  return window.applycalm.getCliModels(fresh ? { ...whose, fresh } : whose).catch(() => FAILED);
}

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

/** The providers with a tool on this computer, their own or that of a setup, looked for again when the person returns. */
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
 * The models the setup of each of `keys` offers while `open`, asked again on each visit. The main process
 * keeps an answer a few minutes, and a list already shown stays until the new one is there.
 */
export function useCliModels(
  keys: readonly ToolKey[],
  open: boolean,
  { generation = 0, live = false }: CliModelsOptions = {},
) {
  const visit = useWindowReturn(open);
  const signIns = useSignInsEnded();
  const ids = open ? keys.join("\n") : "";
  const request = useMemo(
    () => ({ ids, visit, signIns, generation }),
    [ids, visit, signIns, generation],
  );
  // The check of every tool each setup was last asked in.
  const checked = useRef(new Map<ToolKey, number>());
  const [answers, keep] = useState<Partial<Record<ToolKey, Answer>>>({});
  const known = useKnownProviders();
  const andCustom = useAndCustom();
  // An answer that comes after a newer ask of the same setup is dropped.
  const [readerOf] = useState(() =>
    readsByKey<Answer>((key, answer) => keep((all) => ({ ...all, [key]: answer }))),
  );
  useEffect(() => {
    const { ids: asked, visit: _visit, ...of } = request;
    for (const key of asked.split("\n").filter(Boolean)) {
      const fresh = of.generation > (checked.current.get(key) ?? 0);
      checked.current.set(key, of.generation);
      void readerOf(key).read(async () => ({ view: await ask(key, fresh), ...of }));
    }
  }, [request, readerOf]);
  /** Whether the setup of `key` has yet to answer the newest check, or since the last sign-in. */
  const waiting = (key: ToolKey) => {
    const answer = answers[key];
    return answer?.signIns !== signIns || answer.generation !== generation;
  };
  const listOf = (key: ToolKey): CliView => {
    const answer = answers[key];
    if (live && waiting(key)) return "loading";
    if (!answer) return knownCli(known, key) ?? "loading";
    const { view } = answer;
    // An answer from before the last sign-in must not say "signed out" or "failed" once more.
    const old = answer.signIns !== signIns && view !== "loading" && view.state !== "models";
    return old ? "loading" : view;
  };
  return {
    waiting,
    viewOf: (key: ToolKey): CliView => {
      const view = listOf(key);
      return view === "loading" ? view : { ...view, models: andCustom(key, view.models) };
    },
    retry: (key: ToolKey) => {
      const { ids: _ids, visit: _visit, ...of } = request;
      keep((all) => ({ ...all, [key]: { view: "loading", ...of } }));
      void readerOf(key).read(async () => ({ view: await ask(key, true), ...of }));
    },
  };
}
