import { useEffect, useMemo, useState } from "react";
import { accountOfKey, type ToolKey } from "../../../shared/providers.ts";
import type { PiModels } from "../../../shared/settings.ts";
import { useAndCustom } from "../../custom-models.ts";
import { knownPi, useKnownProviders } from "../../known-providers.ts";
import { readsByKey } from "../../latest.ts";

type Read = PiModels | "failed";

async function ask(key: ToolKey): Promise<Read> {
  const account = accountOfKey(key);
  const request = account === null ? "refresh" : ({ account, refresh: true } as const);
  return window.applycalm.getPiModels(request).catch(() => "failed" as const);
}

interface Round {
  readonly paused: boolean;
}
interface Answer {
  /** The round it was asked in, or undefined once the person asks again. */
  readonly round: Round | undefined;
  readonly request: object;
  readonly models: Read;
}
interface PiModelsOptions {
  readonly model?: string | undefined;
  readonly paused?: boolean | undefined;
  readonly visit?: number | undefined;
}

/** The models Pi offers in the setup of each of `keys`, asked once for each visit. */
export function usePiModels(
  keys: readonly ToolKey[],
  { model, paused = false, visit = 0 }: PiModelsOptions = {},
) {
  // Settings can replace Pi while the workspace stays mounted behind it.
  const round = useMemo(() => ({ model, paused, visit }), [model, paused, visit]);
  const ids = keys.join("\n");
  const request = useMemo(() => ({ ids, round }), [ids, round]);
  const known = useKnownProviders();
  const andCustom = useAndCustom();
  const [answers, keep] = useState<Partial<Record<ToolKey, Answer>>>({});
  // The round in which each setup last listed models. It isn't asked again in that one.
  const [listed] = useState(() => new Map<ToolKey, Round>());
  const [readerOf] = useState(() =>
    readsByKey<Answer>((key, answer) => {
      if (answer.models !== "failed" && answer.models.length > 0 && answer.round)
        listed.set(key, answer.round);
      keep((all) => ({ ...all, [key]: answer }));
    }),
  );
  useEffect(() => {
    if (request.round.paused) return;
    for (const key of request.ids.split("\n").filter(Boolean))
      if (listed.get(key) !== request.round)
        void readerOf(key).read(async () => ({
          round: request.round,
          request,
          models: await ask(key),
        }));
  }, [request, readerOf, listed]);
  return {
    viewOf: (key: ToolKey) => {
      const answer = answers[key];
      const last = answer?.models === "failed" ? undefined : answer?.models;
      const stands = last?.length ? answer?.round === round : answer?.request === request;
      const previous = answer === undefined ? knownPi(known, key) : last;
      const models: Read | "checking" = answer !== undefined && stands ? answer.models : "checking";
      return {
        previous: previous && andCustom(key, previous),
        models: typeof models === "string" ? models : andCustom(key, models),
      };
    },
    retry: (key: ToolKey) => {
      keep((all) => ({
        ...all,
        [key]: { round: undefined, request: {}, models: all[key]?.models ?? [] },
      }));
      void readerOf(key).read(async () => ({ round, request, models: await ask(key) }));
    },
  };
}
