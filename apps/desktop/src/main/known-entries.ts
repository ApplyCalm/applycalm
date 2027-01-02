// What is kept of the answers of a provider's checks.
import type { KnownEntry } from "../shared/known-providers.ts";
import type { ProviderId, ProviderOverview, ToolKey } from "../shared/providers.ts";
import type { CodexAccountRef } from "../shared/settings.ts";
import type { CodexOverview, CodexSignOutResult } from "../shared/settings-info.ts";
import type { KnownStore } from "./known-providers.ts";
import type { ToolReading } from "./own-tools.ts";
import { SecretUnreadable } from "./tool-secrets.ts";

/** Takes the answer of the check of `id`'s setup `account`, its own for null, which begins now. */
export function toolTold(known: KnownStore, id: ProviderId, account: string | null = null) {
  const told = known.asking(id, account);
  return (overview: ProviderOverview) =>
    told({ kind: "tool", overview, checkedAt: new Date().toISOString() });
}

/** A tool with a saved value that can't be read starts for nobody, so the last answers of `key` go. */
export function forgetUnreadable(
  known: Pick<KnownStore, "forget">,
  tools: Pick<ToolReading, "variables">,
  id: ProviderId,
  key: ToolKey = id,
): void {
  try {
    tools.variables(id);
  } catch (error) {
    if (!(error instanceof SecretUnreadable)) throw error;
    known.forget(key);
  }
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

/** Runs a sign-out, and keeps the check that ended it as one of the Codex it began with. */
export async function signOutTold(
  known: KnownStore,
  account: CodexAccountRef,
  signOut: () => Promise<CodexSignOutResult>,
) {
  const told = known.asking("codex", account, "own");
  const ended = await signOut();
  if ("overview" in ended && ended.overview) told(codexEntry(account, ended.overview));
  return ended;
}
