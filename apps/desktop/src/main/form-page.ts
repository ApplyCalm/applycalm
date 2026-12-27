// The page of a form handed over as ready that the browser holds no more, as after the app closed:
// whether it is gone, and the address the person's press opens it at (form-page-ipc.ts).
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { confirmedSite } from "@applycalm/core/runs";
import type { JobView } from "../shared/job.ts";
import { LOOKUP_MS } from "./asked-site.ts";
import type { Workspace } from "./workspace.ts";

interface Page {
  readonly id: number;
  readonly isDestroyed: () => boolean;
}

/** Whether `page`, the first one of an application's tabs, is one that a turn of it worked on. */
export const isForm = (page: Page | undefined): boolean =>
  page !== undefined && !page.isDestroyed() && tabOwners.turnOf(page.id) !== undefined;

/** What the page says of the form that `runs` handed over last, once the browser `holds` it no more. */
export function formGone(
  runs: readonly Pick<JobView["runs"][number], "events">[],
  holds: () => boolean,
): Pick<JobView, "formGone"> {
  const handoff = runs.flatMap(({ events }) => events).findLast(({ kind }) => kind === "handoff");
  if (handoff?.kind !== "handoff" || handoff.reason !== "ready_to_submit") return {};
  return holds() ? {} : { formGone: true };
}

/**
 * The form of `application` on the site the person confirmed, or undefined when no tab may open it.
 * The agent wrote the address, so it has to be on the public web, as for the agent's own moves.
 */
export async function formAddress(
  workspace: Workspace,
  application: number,
  resolve: Resolve,
): Promise<URL | undefined> {
  const { form, sites } = await workspace(confirmedSite(application));
  if (form === undefined || !onConfirmedSite(form, sites)) return undefined;
  const address = addressToOpen(form);
  if (address === undefined) return undefined;
  return (await publicOrFailed(address.href, resolve, LOOKUP_MS)) === true ? address : undefined;
}
