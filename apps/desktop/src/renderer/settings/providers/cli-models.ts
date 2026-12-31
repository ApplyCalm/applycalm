import { type CliProvider, cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CliCatalog } from "../../../shared/settings.ts";
import type { KnownProviders } from "../../../shared/known-providers.ts";
import { accountOfKey, providerOfKey, type ToolKey } from "../../../shared/providers.ts";
import { knownCli, knownTools, useKnownProviders } from "../../known-providers.ts";
import { useAndCustom } from "../../custom-models.ts";
import { readsByKey } from "../../latest.ts";
import { signInsEndedOf, useSignInsEnded } from "./provider-sign-in.ts";
import type { SignInRead } from "./provider-status.ts";
import { useWindowReturn } from "./use-installations.ts";

export type CliView = CliCatalog | "loading";

/** What a tool's answer about its models says of its sign-in. */
export function signInOf(view: CliView): SignInRead {
  if (view === "loading") return { asking: true };
  if (view.state === "models" && view.models.length > 0) return { said: "ready", asking: false };
  return view.state === "signedOut" ? { said: view.state, asking: false } : { asking: false };
}

const FAILED: CliCatalog = { state: "failed", models: [] };

async function readModels(key: ToolKey, fresh: boolean): Promise<CliCatalog> {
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
    knownTools(known).flatMap(({ overview }) => (overview.state === "missing" ? [] : overview.id)),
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

/** What each setup is asked anew after. */
interface Round {
  readonly open: boolean;
  readonly visit: number;
  /** How many sign-ins had ended when it began, and which check of every tool it is of. */
  readonly signIns: number;
  readonly generation: number;
}
interface Answer {
  readonly view: CliView;
  readonly round: Round;
  /** How many of the setup's own sign-ins had ended when it was asked. */
  readonly ended: number;
}

interface CliModelsOptions {
  /** Counts the checks of every tool. After a new one each tool is asked anew. */
  readonly generation?: number | undefined;
  /** Shows only what the tools say now, for a place that acts on the answer by itself. */
  readonly live?: boolean;
}

interface Asked {
  /** The setups to ask, one on each line. */
  readonly ids: string;
  readonly round: Round;
}
type ReaderOf = ReturnType<typeof readsByKey<Answer>>;

/** Asks each setup of a request once in its round. */
function useAskedOnce(request: Asked, readerOf: ReaderOf) {
  // The round each setup was last asked in. One that comes later has the others asked no more.
  const begun = useRef(new Map<ToolKey, Round>());
  // The newest check of every tool each setup answered, in the last ask of it. Until it did, an
  // answer kept from before that ask must not take its place.
  const checked = useRef(new Map<ToolKey, number>());
  useEffect(() => {
    const wanted = request.ids.split("\n").filter(Boolean);
    for (const key of begun.current.keys())
      if (!wanted.includes(key)) {
        begun.current.delete(key);
        checked.current.delete(key);
      }
    for (const key of wanted) {
      const { round: now } = request;
      if (begun.current.get(key) === now) continue;
      begun.current.set(key, now);
      const fresh = now.generation > (checked.current.get(key) ?? 0);
      const ended = signInsEndedOf(key);
      void readerOf(key).read(async () => {
        const view = await readModels(key, fresh);
        if (fresh && begun.current.get(key) === now) checked.current.set(key, now.generation);
        return { view, round: now, ended };
      });
    }
  }, [request, readerOf]);
}

/**
 * The models the setup of each of `keys` offers while `open`, asked once in each visit. The main process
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
  // Each opening begins a round too, as the person may have been at another program meanwhile.
  const round = useMemo(
    () => ({ open, visit, signIns, generation }),
    [open, visit, signIns, generation],
  );
  const request = useMemo(() => ({ ids, round }), [ids, round]);
  const [answers, keep] = useState<Partial<Record<ToolKey, Answer>>>({});
  const known = useKnownProviders();
  const andCustom = useAndCustom();
  // An answer that comes after a newer ask of the same setup is dropped.
  const [readerOf] = useState(() =>
    readsByKey<Answer>((key, answer) => keep((all) => ({ ...all, [key]: answer }))),
  );
  useAskedOnce(request, readerOf);
  /** Whether the setup of `key` has yet to answer the newest check, or since its last sign-in. */
  const waiting = (key: ToolKey) => {
    const answer = answers[key];
    return answer?.ended !== signInsEndedOf(key) || answer.round.generation !== generation;
  };
  const listOf = (key: ToolKey): CliView => {
    const answer = answers[key];
    if (live && waiting(key)) return "loading";
    if (!answer) return knownCli(known, key) ?? "loading";
    const { view } = answer;
    // An answer from before its last sign-in must not say "signed out" or "failed" once more.
    const old =
      answer.ended !== signInsEndedOf(key) && view !== "loading" && view.state !== "models";
    return old ? "loading" : view;
  };
  return {
    waiting,
    /** Whether the setup of `key` has yet to answer this visit. */
    asking: (key: ToolKey) => answers[key]?.round !== round,
    viewOf: (key: ToolKey): CliView => {
      const view = listOf(key);
      return view === "loading" ? view : { ...view, models: andCustom(key, view.models) };
    },
    retry: (key: ToolKey) => {
      const ended = signInsEndedOf(key);
      keep((all) => ({ ...all, [key]: { view: "loading", round, ended } }));
      void readerOf(key).read(async () => ({ view: await readModels(key, true), round, ended }));
    },
  };
}
