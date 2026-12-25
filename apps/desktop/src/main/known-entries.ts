// What is kept of the answers of a provider's checks.
import type { KnownEntry } from "../shared/known-providers.ts";
import type { ProviderId, ProviderOverview } from "../shared/providers.ts";
import type { CodexAccountRef } from "../shared/settings.ts";
import type { CodexOverview } from "../shared/settings-info.ts";
import type { KnownStore } from "./known-providers.ts";

/** Takes the answer of `id`'s own check, which begins now. */
export function toolTold(known: KnownStore, id: ProviderId) {
  const told = known.asking(id);
  return (overview: ProviderOverview) =>
    told({ kind: "tool", overview, checkedAt: new Date().toISOString() });
}

/**
 * All the page shows of a Codex check but the email, the plan and the id its sign-in has for this
 * run of the app.
 */
export function codexEntry(
  account: CodexAccountRef,
  { details: _details, defaultId: _defaultId, ...overview }: CodexOverview,
): KnownEntry | undefined {
  // The folder changed since this visit's page was drawn, which the next visit knows nothing of.
  return overview.state === "homeChanged" ? undefined : { kind: "codex", account, overview };
}
