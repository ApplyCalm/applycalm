// A sign-in, a sign-out or a new key puts another account behind the same provider. Its limits are
// others then, and no yes the person gave for the account before is for it (T3_FEATURES §2).
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { AgentUsed } from "@applycalm/core/run-events";
import type { AccountLimits } from "../shared/limits.ts";
import type { Settings } from "../shared/settings.ts";
import { onSameSignIn } from "./codex-sessions.ts";
import type { HeardLimits } from "./heard-limits.ts";
import type { PersonActs } from "./job-approvals.ts";
import { onSameTool, type Place } from "./known-stamps.ts";
import type { LimitWatch } from "./limit-watch.ts";
import type { OwnTools } from "./own-tools.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import { signInKey } from "./signed-in-since.ts";

/**
 * Tells that someone signed in to or out of `provider`'s setup `account`, its own for null. After
 * "signedOut" nobody is signed in to it. A sign-in whose tool still has to answer for the account
 * tells that first, and "confirmed" once it did.
 */
export type SignInChanged = (
  provider: "codex" | CliProvider,
  account?: string | null,
  to?: "signedOut" | "confirmed",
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

/** What Settings shows of the limits `heard`: those told of since the last sign-in or sign-out. */
export const shownLimits = (
  heard: readonly AccountLimits[],
  { signedIn }: Settings,
): readonly AccountLimits[] =>
  heard.flatMap(({ paidAt, ...one }) => {
    const since = signedIn?.[signInKey(one.provider, one.account)] ?? "";
    const windows = one.windows.filter(({ heardAt }) => heardAt > since);
    const paid = paidAt !== undefined && paidAt > since ? { paidAt } : {};
    return windows.length === 0 && !("paidAt" in paid) ? [] : [{ ...one, windows, ...paid }];
  });

/**
 * Forgets the limits of the account that was there once someone signs in, and ends each yes given for it, also in a turn
 * that took one and whose agent has no task yet. Past runs still tell of a limit after a restart,
 * so the time is kept for each of the accounts too (signed-in-since.ts).
 */
export const signInChanged =
  (
    { settings, editSettings, runs, providers, forgetsLimits }: SignInAccounts,
    watch: Pick<LimitWatch, "signInChanged">,
  ): SignInChanged =>
  async (provider, account = null, to) => {
    const place = { ...providers, settings };
    const accounts =
      provider === "codex"
        ? await onSameSignIn(place, account)
        : onSameTool(place, provider, account);
    // The line still waits for them once nobody is signed in (line-rests.ts).
    if (to !== "signedOut") forgetsLimits(provider, accounts);
    const ofAccount = (used: AgentUsed) =>
      providerOf(used) === provider && accounts.includes(used.account);
    const keep = async () => {
      const at = new Date().toISOString();
      const keys = accounts.map((id) => signInKey(provider, id));
      const times = Object.fromEntries(keys.map((key) => [key, at]));
      await editSettings((now) => ({
        ...now,
        signedIn: { ...now.signedIn, ...times },
        signedOut: [
          ...(now.signedOut ?? []).filter((key) => !keys.includes(key)),
          ...(to === "signedOut" ? keys : []),
        ],
      }));
    };
    // Each yes for the account before ended as the sign-in began to count.
    if (to === "confirmed") return keep();
    try {
      await watch.signInChanged(ofAccount);
    } finally {
      runs.accountChanged(ofAccount);
      await keep();
    }
  };
