// The last answer of each provider's check, kept in the data folder, and the lists of models that
// start from it. main.ts makes them once, for the page and for the runs.
import { join } from "node:path";
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { cliCatalog } from "./cli-catalog.ts";
import type { ProviderId } from "../shared/providers.ts";
import { knownProviders } from "./known-providers.ts";
import { onSameHome, type Place, stampIn } from "./known-stamps.ts";
import type { ServedLimits } from "./limits-ipc.ts";
import { piCatalog } from "./pi-catalog.ts";

interface Hooks {
  readonly failed: (error: unknown) => void;
  readonly quitting: AbortSignal;
  readonly signInChanged: (...of: Parameters<ServedLimits["signInChanged"]>) => Promise<unknown>;
}

export function providerAnswers(place: Place, { failed, quitting, signInChanged }: Hooks) {
  const file = join(place.data, "provider-status.json");
  /** Settings follow a run or a check that found someone signed in since a sign-out in the app. */
  const answered = async (provider: ProviderId, account: string | null): Promise<void> => {
    if (provider !== "codex" && !isCliProvider(provider)) return;
    if ((place.settings().signedOut ?? []).length === 0) return;
    await signInChanged(provider, account, "answered").catch(failed);
  };
  const known = knownProviders({
    file,
    stampOf: stampIn(place),
    failed,
    quitting,
    signedInTo: (...of) => void answered(...of),
  });
  const catalog = cliCatalog(Date.now, known);
  return {
    known,
    answered,
    piCatalog: piCatalog(known),
    cliCatalog: catalog,
    signInChanged: async (...of: Parameters<ServedLimits["signInChanged"]>) => {
      const [provider, account = null, to] = of;
      const forget = () => {
        if (to === "answered") return;
        known.signInChanged(provider, account, to);
        // A list still on its way is of the account that was there. A confirmed one is the newest.
        if (to === "confirmed" || !isCliProvider(provider)) return;
        for (const id of onSameHome(place, provider, account)) catalog.forget(id ?? provider);
      };
      // Settings say first that nobody is signed in, so what was known is never gone with nothing
      // in its place, and stays when they could not be written.
      if (to !== "signedOut") forget();
      await signInChanged(...of);
      if (to === "signedOut") forget();
    },
  };
}
