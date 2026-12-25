// What the agent menu lists a provider's setups under, beside the key Settings keeps each by. The two
// differ for OpenCode's own alone, which the menu always saved as "openCode".
import { type CliProvider, cliProviders } from "@applycalm/harness-bridge/cli/provider";
import {
  accountOfKey,
  type ProviderId,
  providerOfKey,
  type ToolKey,
} from "../../shared/providers.ts";
import type { MenuSource } from "../../shared/menu-models.ts";
import type { CodexAccount, Settings } from "../../shared/settings.ts";
import { type NamedSetup, setupsOf } from "../../shared/setups.ts";

export const keyOf = (source: string): ToolKey => (source === "openCode" ? "opencode" : source);

/** The setup the person added that `source` is, or null for the provider's own. */
export const setupOf = (source: string): string | null => accountOfKey(keyOf(source));

/** The provider of `source`, as the menu names it. */
export function entrySource(source: string): MenuSource {
  const provider = providerOfKey(keyOf(source)) ?? "codex";
  return provider === "opencode" ? "openCode" : provider;
}

/** The provider of `source` whose own command line tool ApplyCalm runs, if it is one of those. */
export const cliOfSource = (source: string): CliProvider | undefined =>
  cliProviders.find((id) => id === providerOfKey(source));

/** The part of a pick that names the setup of `source`. A pick without one is the provider's own. */
export const onSetup = (source: string): { readonly account?: string } => {
  const account = setupOf(source);
  return account === null ? {} : { account };
};

export interface AddedSetups {
  readonly accounts: readonly CodexAccount[];
  readonly setups?: Settings["setups"] | undefined;
}

/** The setups the person added to `provider`, in the order they added them. */
export const addedTo = (
  { accounts, setups = [] }: AddedSetups,
  provider: ProviderId,
): readonly NamedSetup[] => setupsOf({ codexAccounts: accounts, setups }, provider);

/** The keys of `provider`: its own, and those of the setups added to it. */
export const keysOf = (added: AddedSetups, provider: ProviderId): readonly ToolKey[] => [
  provider,
  ...addedTo(added, provider).map(({ id }) => id),
];
