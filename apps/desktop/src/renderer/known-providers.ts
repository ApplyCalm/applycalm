// What the last checks said of the providers, read before the first frame and kept up to date as each
// check ends, as T3 Code's page has its providers' last status.
import { useSyncExternalStore } from "react";
import type { KnownEntry, KnownProviders } from "../shared/known-providers.ts";
import { accountOfKey, providerOfKey, type ToolKey } from "../shared/providers.ts";

let known: KnownProviders = [];
const listeners = new Set<() => void>();

function hear(next: KnownProviders) {
  known = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Without it the page still opens, and each part waits for its own check. */
export async function readKnownProviders(): Promise<void> {
  window.applycalm.onKnownProviders(hear);
  await window.applycalm.getKnownProviders().then(hear, window.reportError);
}

export const useKnownProviders = (): KnownProviders => useSyncExternalStore(subscribe, () => known);

type Of<Kind extends KnownEntry["kind"]> = Extract<KnownEntry, { readonly kind: Kind }>;

const isKind =
  <Kind extends KnownEntry["kind"]>(kind: Kind) =>
  (entry: KnownEntry): entry is Of<Kind> =>
    entry.kind === kind;

export const knownTools = (all: KnownProviders) => all.filter(isKind("tool"));
export const knownCodex = (all: KnownProviders, account: string | null) =>
  all.filter(isKind("codex")).find((entry) => entry.account === account)?.overview;

/** Whether an answer is of the setup of `key`, or of its provider's own. */
const isOf = (key: ToolKey) => (entry: { readonly account?: string }) =>
  (entry.account ?? null) === accountOfKey(key);
export const knownCli = (all: KnownProviders, key: ToolKey) =>
  all
    .filter(isKind("cli"))
    .filter(isOf(key))
    .find((entry) => entry.provider === providerOfKey(key))?.catalog;
export const knownPi = (all: KnownProviders, key: ToolKey = "pi") =>
  all.filter(isKind("pi")).find(isOf(key))?.models;
export const knownOpenCode = (all: KnownProviders, key: ToolKey = "opencode") =>
  all.filter(isKind("openCode")).find(isOf(key))?.models;

/**
 * Why the last run with the setup of `key` could not start, until something says otherwise. The
 * missing key of another company than `vendor`, whose model is meant, does not count.
 */
export const knownRefusal = (all: KnownProviders, key: ToolKey, vendor?: string) =>
  all
    .filter(isKind("refused"))
    .filter(isOf(key))
    .filter((entry) => entry.vendor === undefined || entry.vendor === vendor)
    .find((entry) => entry.provider === providerOfKey(key))?.why;

/** The models the setup of `key` listed when it was last asked. */
export function knownModels(all: KnownProviders, key: ToolKey): readonly string[] {
  const provider = providerOfKey(key);
  const models =
    provider === "codex"
      ? knownCodex(all, accountOfKey(key))?.models
      : provider === "pi"
        ? knownPi(all, key)
        : provider === "opencode"
          ? knownOpenCode(all, key)
          : knownCli(all, key)?.models;
  return (models ?? []).map(({ id }) => id);
}
