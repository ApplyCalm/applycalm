// The page a waiting site card asks about, read from what the agent proposed.
import { waitingAsk } from "@applycalm/core/runs";
import type { AskedSite } from "../shared/asked-site.ts";
import { searchAddress } from "./job-search.ts";
import type { Workspace } from "./workspace.ts";

/** The address of `card`, or undefined once it waits no more or when no tab may open it. */
export async function askedAddress(
  workspace: Workspace,
  { application, domain, asked }: AskedSite,
): Promise<URL | undefined> {
  const waiting = await workspace(waitingAsk(Number(application)));
  if (waiting === undefined) return undefined;
  const { ask } = waiting;
  // The host alone cannot tell two asks apart, as in runs.ts.
  if (ask.domain !== domain.toLowerCase() || ask.at !== asked) return undefined;
  return searchAddress(ask.address);
}
