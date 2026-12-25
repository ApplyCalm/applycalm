// The last answer of each provider's check, kept in the data folder, and the lists of models that
// start from it. main.ts makes them once, for the page and for the runs.
import { join } from "node:path";
import { cliCatalog } from "./cli-catalog.ts";
import { knownProviders } from "./known-providers.ts";
import { type Place, stampIn } from "./known-stamps.ts";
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
  return {
    known,
    piCatalog: piCatalog(known),
    cliCatalog: cliCatalog(Date.now, known),
    signInChanged: async (...of: Parameters<ServedLimits["signInChanged"]>) => {
      known.signInChanged(...of);
      await signInChanged(...of);
    },
  };
}
