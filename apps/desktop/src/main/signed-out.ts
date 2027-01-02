// Whether nobody is signed in to the AI account of an agent, as the last check or run of it said, so
// the waiting line starts nothing that would only end there (line-rests.ts). It starts no tool.
import {
  type KnownEntry,
  type KnownProviders,
  showsSignIn,
  troubleIn,
} from "../shared/known-providers.ts";
import { type KnownStore, ofSetup } from "./known-providers.ts";
import { harnessOf, type RunAgent } from "./run-agent.ts";
import { signInKey } from "./signed-in-since.ts";
import type { StandIns } from "./stand-in.ts";

/** What is known of the accounts: the answers of the checks and runs, and what Settings kept. */
export interface KnownAccounts extends Pick<StandIns, "settings" | "signedInSince"> {
  readonly providers: { readonly known: Pick<KnownStore, "byAge"> };
}

/** The company whose key Pi or OpenCode needs for the model of `agent`. */
const vendorOf = ({ piModel, openCode }: RunAgent) => (piModel ?? openCode?.model)?.split("/")[0];

/** What `entry` says of the sign-in, or of the key of `vendor`. Most say nothing of it. */
function standIn(
  entry: KnownEntry,
  vendor: string | undefined,
): "signedOut" | "signedIn" | undefined {
  // The missing key of another company says nothing of this one's.
  if ("vendor" in entry && entry.vendor !== vendor) return undefined;
  if (troubleIn(entry) === "signedOut") return "signedOut";
  return showsSignIn(entry, vendor) ? "signedIn" : undefined;
}

/**
 * Whether nobody is signed in to the account of `agent`, which `accounts` all use, its own among
 * them. Whichever of them was asked last says so for each.
 */
export async function isSignedOut(
  { settings, signedInSince, providers }: KnownAccounts,
  agent: RunAgent,
  accounts: readonly (string | null)[],
): Promise<boolean> {
  const provider = harnessOf(agent);
  const last = providers.known
    .byAge()
    .filter((entry) => accounts.some((account) => ofSetup(entry, provider, account)))
    .flatMap((entry) => standIn(entry, vendorOf(agent)) ?? [])
    .at(-1);
  if (last !== undefined) return last === "signedOut";
  // Nothing asked since the person signed out in the app.
  const { signedIn, signedOut = [] } = settings();
  const key = accounts.map((id) => signInKey(provider, id)).find((one) => signedOut.includes(one));
  const since = key === undefined ? undefined : signedIn?.[key];
  return since !== undefined && (await signedInSince?.(agent, since)) !== true;
}

/** What each answer says of a sign-in, without what else it holds, such as the time of its check. */
const standsIn = (known: KnownProviders) =>
  JSON.stringify(
    known.flatMap((entry) => {
      const vendor = "vendor" in entry ? entry.vendor : undefined;
      const keys = "models" in entry ? entry.models.map(({ id }) => id.split("/")[0]) : [];
      const stand = standIn(entry, vendor);
      if (stand === undefined && keys.length === 0) return [];
      const whose = "provider" in entry ? entry.provider : entry.kind;
      return [
        [whose, "account" in entry ? entry.account : null, vendor, stand, [...new Set(keys)]],
      ];
    }),
  );

/** Calls `look` each time the answers say otherwise than before who is signed in. Answers how to stop. */
export function watchSignIns(known: Pick<KnownStore, "byAge" | "hear">, look: () => void) {
  let last = standsIn(known.byAge());
  return known.hear(() => {
    const now = standsIn(known.byAge());
    if (now === last) return;
    last = now;
    look();
  });
}
