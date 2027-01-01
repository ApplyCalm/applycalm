// Whether nobody is signed in to the AI account of an agent, as the last check or run of it said, so
// the waiting line starts nothing that would only end there (line-rests.ts). It starts no tool.
import { type KnownProviders, troubleIn } from "../shared/known-providers.ts";
import { type KnownStore, ofSetup } from "./known-providers.ts";
import { harnessOf, type RunAgent } from "./run-agent.ts";
import { signInKey } from "./signed-in-since.ts";
import type { StandIns } from "./stand-in.ts";

/** What is known of the accounts: the answers of the checks and runs, and what Settings kept. */
export interface KnownAccounts extends Pick<StandIns, "settings" | "signedInSince"> {
  readonly providers: { readonly known: Pick<KnownStore, "now"> };
}

/** The company whose key Pi or OpenCode needs for the model of `agent`. */
const vendorOf = ({ piModel, openCode }: RunAgent) => (piModel ?? openCode?.model)?.split("/")[0];

export async function isSignedOut(
  { settings, signedInSince, providers }: KnownAccounts,
  agent: RunAgent,
): Promise<boolean> {
  const provider = harnessOf(agent);
  const said = providers.known
    .now()
    .filter((entry) => entry.kind !== "tool" && ofSetup(entry, provider, agent.account))
    // The missing key of another company says nothing of this one's.
    .filter((entry) => !("vendor" in entry) || entry.vendor === vendorOf(agent));
  if (said.some((entry) => troubleIn(entry) === "signedOut")) return true;
  // An account answered since, whatever the person did here before.
  if (said.some((entry) => troubleIn(entry) === undefined)) return false;
  const { signedIn, signedOut } = settings();
  const key = signInKey(provider, agent.account);
  const since = signedOut?.includes(key) ? signedIn?.[key] : undefined;
  return since !== undefined && (await signedInSince?.(agent, since)) !== true;
}

/** Each answer that says so, without what else it holds, such as the time of its check. */
const signedOutIn = (known: KnownProviders) =>
  JSON.stringify(
    known
      .filter((entry) => troubleIn(entry) === "signedOut")
      .map((entry) => ({ ...entry, overview: undefined, catalog: undefined })),
  );

/** Calls `look` each time who is signed out is not as before. Answers how to stop. */
export function watchSignedOut(known: Pick<KnownStore, "now" | "hear">, look: () => void) {
  let last = signedOutIn(known.now());
  return known.hear((entries) => {
    const now = signedOutIn(entries);
    if (now === last) return;
    last = now;
    look();
  });
}
