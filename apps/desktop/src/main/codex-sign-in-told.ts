// Who hears of a sign-in to Codex, and when: each yes for the account before ends as Codex says that
// it took the sign-in, and the waiting line goes on once the check after it finds an account.
import type { CodexAccountRef } from "../shared/settings.ts";
import type { CodexOverview } from "../shared/settings-info.ts";
import type { SignInChanged } from "./limit-sign-ins.ts";

type Outcome = "signedIn" | "cancelled" | "failed";

export const codexSignInTold = (signInChanged: SignInChanged, account: CodexAccountRef) => ({
  /** Codex may have kept a key though the call failed, so a key counts whatever came of it. */
  ended: async (outcome: Outcome, kind: "chatgpt" | "apiKey"): Promise<Outcome> => {
    if (outcome === "signedIn" || kind === "apiKey")
      await signInChanged("codex", account, "unchecked");
    return outcome;
  },
  checked: async (overview: CodexOverview): Promise<CodexOverview> => {
    if (overview.signedIn) await signInChanged("codex", account, "confirmed");
    return overview;
  },
});
