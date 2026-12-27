// Who gets what an agent is told, for the card of a site and the yes to several applications.
import type { TFunction } from "i18next";
import { shownAgentOf, type StartsWith } from "../../shared/shown-agent.ts";
import { cliWords, providerName } from "../settings/providers/provider-words.ts";

interface Recipient {
  readonly name: string;
  /** The company, or undefined where ApplyCalm doesn't know it. */
  readonly vendor: string | undefined;
  /** Whether the person's account with the tool decides the company, as with Codex. */
  readonly byAccount: boolean;
}

export function recipientOf(t: TFunction, agent: StartsWith): Recipient {
  const { provider, model } = shownAgentOf(agent);
  if (provider === "codex")
    return { name: providerName(t, provider), vendor: undefined, byAccount: true };
  if (provider === "pi" || provider === "opencode")
    return {
      name: providerName(t, provider),
      vendor: model?.split("/")[0],
      byAccount: false,
    };
  return { ...cliWords(t, provider), byAccount: false };
}
