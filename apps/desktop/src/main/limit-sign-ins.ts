// A sign-in, a sign-out or a new key puts another account behind the same provider. Its limits are
// others then, and no yes the person gave for the account before is for it (T3_FEATURES §2).
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { AgentUsed } from "@applycalm/core/run-events";
import type { Settings } from "../shared/settings.ts";
import { onSameSignIn } from "./codex-sessions.ts";
import type { HeardLimits } from "./heard-limits.ts";
import type { PersonActs } from "./job-approvals.ts";
import { onSameTool, type Place } from "./known-stamps.ts";
import type { LimitWatch } from "./limit-watch.ts";
import type { OwnTools } from "./own-tools.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import { signInKey } from "./signed-in-since.ts";

/** Tells that someone signed in to or out of `provider`'s setup `account`, its own for null. */
export type SignInChanged = (
  provider: "codex" | CliProvider,
  account?: string | null,
) => Promise<void>;

const providerOf = ({ cli, pi, openCode }: AgentUsed) =>
  cli ?? (pi || openCode ? undefined : "codex");

export interface SignInAccounts extends Pick<HeardLimits, "forgetsLimits"> {
  readonly settings: () => Settings;
  readonly editSettings: SettingsKeeper["edit"];
  readonly runs: Pick<PersonActs, "accountChanged">;
  readonly providers: Pick<Place, "data" | "searchRoots"> & {
    readonly tools: Pick<OwnTools, "placed" | "for">;
  };
}

/**
 * Forgets the limits of the account that was there and ends each yes given for it, also in a turn
 * that took one and whose agent has no task yet. Past runs still tell of a limit after a restart,
 * so the time is kept for each of the accounts too (signed-in-since.ts).
 */
export const signInChanged =
  (
    { settings, editSettings, runs, providers, forgetsLimits }: SignInAccounts,
    watch: Pick<LimitWatch, "signInChanged">,
  ): SignInChanged =>
  async (provider, account = null) => {
    const place = { ...providers, settings };
    const accounts =
      provider === "codex"
        ? await onSameSignIn(place, account)
        : onSameTool(place, provider, account);
    forgetsLimits(provider, accounts);
    const ofAccount = (used: AgentUsed) =>
      providerOf(used) === provider && accounts.includes(used.account);
    try {
      await watch.signInChanged(ofAccount);
    } finally {
      runs.accountChanged(ofAccount);
      const at = new Date().toISOString();
      const times = Object.fromEntries(accounts.map((id) => [signInKey(provider, id), at]));
      await editSettings((now) => ({ ...now, signedIn: { ...now.signedIn, ...times } }));
    }
  };
