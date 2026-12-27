// The page a waiting site card asks about, read from what the agent proposed.
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import { canWait } from "@applycalm/core/attention";
import { waitingAsk } from "@applycalm/core/runs";
import type { AskedSite } from "../shared/asked-site.ts";
import { searchAddress } from "./job-search.ts";
import type { Workspace } from "./workspace.ts";

/** How long the lookup of the site's host may take. */
const LOOKUP_MS = 10_000;

/**
 * The address of `card`, or undefined once it waits no more or when no tab may open it. The agent
 * wrote it, so it opens on the public web alone, as the agent's own moves do (ARCHITECTURE §4.4).
 */
export async function askedAddress(
  workspace: Workspace,
  { application, domain, asked }: AskedSite,
  resolve: Resolve,
): Promise<URL | undefined> {
  const waiting = await workspace(waitingAsk(Number(application)));
  if (waiting === undefined || !(await workspace(canWait(Number(application))))) return undefined;
  const { ask } = waiting;
  // The host alone cannot tell two asks apart, as in runs.ts.
  if (ask.domain !== domain.toLowerCase() || ask.at !== asked) return undefined;
  const address = searchAddress(ask.address);
  if (address === undefined) return undefined;
  return (await publicOrFailed(address.href, resolve, LOOKUP_MS)) === true ? address : undefined;
}
