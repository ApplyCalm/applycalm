// Who hears of a sign-in to Codex, and when: each yes for the account before ends as Codex says that
// it took the sign-in, and the waiting line goes on once a check after it finds the account.
import type { CodexAccountRef } from "../shared/settings.ts";
import type { CodexOverview } from "../shared/settings-info.ts";
import type { SignInChanged } from "./limit-sign-ins.ts";

type Outcome = "signedIn" | "cancelled" | "failed";
type Kind = "chatgpt" | "apiKey";

export function codexSignInsTold(signInChanged: SignInChanged) {
  // What the next check has to find before the sign-in of each account counts.
  const awaited = new Map<CodexAccountRef, { readonly kind: Kind }>();
  return {
    /** Codex may have kept a key though the call failed, so a key counts once a check finds it. */
    ended: async (account: CodexAccountRef, kind: Kind, outcome: Outcome): Promise<Outcome> => {
      if (outcome !== "signedIn" && kind !== "apiKey") return outcome;
      awaited.set(account, { kind });
      await signInChanged("codex", account, "unchecked");
      return outcome;
    },
    /** A check of `account` begins. Gives what hears of its answer. */
    checking: (account: CodexAccountRef) => {
      const mine = awaited.get(account);
      return async ({ signedIn, accountKind, state }: CodexOverview): Promise<void> => {
        // Another sign-in since is not what this check looked for, and a failed one found nothing.
        if (mine === undefined || awaited.get(account) !== mine) return;
        if (!signedIn && state !== "signedOut") return;
        // Codex can say that it worked and keep the account of before.
        if (signedIn && accountKind === mine.kind)
          await signInChanged("codex", account, "confirmed");
        if (awaited.get(account) === mine) awaited.delete(account);
      };
    },
  };
}
