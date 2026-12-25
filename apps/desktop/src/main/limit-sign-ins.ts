// A sign-in, a sign-out or a new key puts another account behind the same provider. Its limits are
// others then, and no yes the person gave for the account before is for it (T3_FEATURES §2).
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { AgentUsed } from "@applycalm/core/run-events";
import type { CodexAccountRef, Settings } from "../shared/settings.ts";
import { onSameSignIn } from "./codex-sessions.ts";
import type { HeardLimits } from "./heard-limits.ts";
import type { LimitWatch } from "./limit-watch.ts";

/** Tells that someone signed in to or out of `provider`, with a Codex `account` where it is one. */
export type SignInChanged = (
  provider: "codex" | CliProvider,
  account?: CodexAccountRef,
) => Promise<void>;

const providerOf = ({ cli, pi, openCode }: AgentUsed) =>
  cli ?? (pi || openCode ? undefined : "codex");

export interface SignInAccounts extends Pick<HeardLimits, "forgetsLimits"> {
  readonly settings: () => Settings;
  readonly providers: {
    readonly data: string;
    readonly codexEnv: Readonly<Record<string, string>>;
  };
}

/** Forgets the limits of the account that was there, and ends each yes given for it. */
export const signInChanged =
  (
    { settings, providers, forgetsLimits }: SignInAccounts,
    watch: Pick<LimitWatch, "signInChanged">,
  ): SignInChanged =>
  async (provider, account = null) => {
    const accounts =
      provider === "codex" ? await onSameSignIn({ ...providers, settings }, account) : [null];
    forgetsLimits(provider, accounts);
    await watch.signInChanged(
      (used) => providerOf(used) === provider && accounts.includes(used.account),
    );
  };
