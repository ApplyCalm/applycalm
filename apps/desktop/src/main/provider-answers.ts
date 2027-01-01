// The last answer of each provider's check, kept in the data folder, and the lists of models that
// start from it. main.ts makes them once, for the page and for the runs.
import { join } from "node:path";
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { cliCatalog } from "./cli-catalog.ts";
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
  const known = knownProviders({ file, stampOf: stampIn(place), failed, quitting });
  const catalog = cliCatalog(Date.now, known);
  return {
    known,
    piCatalog: piCatalog(known),
    cliCatalog: catalog,
    signInChanged: async (...of: Parameters<ServedLimits["signInChanged"]>) => {
      const [provider, account = null, to] = of;
      const forget = () => {
        known.signInChanged(provider, account);
        // A list still on its way is of the account that was there.
        if (isCliProvider(provider))
          for (const id of onSameHome(place, provider, account)) catalog.forget(id ?? provider);
      };
      if (to === undefined) forget();
      try {
        await signInChanged(...of);
      } finally {
        // Settings say by now that nobody is signed in, so the waiting line never takes an account
        // with no answer for one that works. The answer that confirms a sign-in stays.
        if (to === "signedOut") forget();
      }
    },
  };
}
