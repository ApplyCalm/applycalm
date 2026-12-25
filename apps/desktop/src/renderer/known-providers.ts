// What the last checks said of the providers, read before the first frame and kept up to date as each
// check ends, as T3 Code's page has its providers' last status.
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { useSyncExternalStore } from "react";
import type { KnownEntry, KnownProviders } from "../shared/known-providers.ts";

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
export const knownCli = (all: KnownProviders, provider: CliProvider) =>
  all.filter(isKind("cli")).find((entry) => entry.provider === provider)?.catalog;
export const knownPi = (all: KnownProviders) => all.find(isKind("pi"))?.models;
export const knownOpenCode = (all: KnownProviders) => all.find(isKind("openCode"))?.models;
