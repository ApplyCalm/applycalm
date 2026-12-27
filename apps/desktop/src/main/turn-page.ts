// The page of the tab one turn works on (ARCHITECTURE §4.1).
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { noteFormGone } from "@applycalm/core/fill";
import type { WebContents } from "electron";
import type { JobRunOptions, TurnScope } from "./job-run.ts";
import type { Made } from "./job-tools.ts";

/** The page `made`'s turn of `application` works on, the same one until the turn ends. */
export function pageOfTurn(
  { kept, tab }: Pick<JobRunOptions, "kept" | "tab">,
  application: number,
  made: Pick<Made, "owner"> & Partial<Pick<Made, "page">>,
) {
  // A turn that drives the tab took it as it began to.
  if (made.page === undefined && made.owner === undefined) kept?.take(application);
  return (made.page ??= tab());
}

/**
 * Notes that a turn that fills `form` took the tab of `page`. Where that tab does not hold the form,
 * what was filled in before is gone, whichever way the fill came to start. Other turns fill none.
 */
export async function takesForm(
  { workspace, changed }: Pick<JobRunOptions, "workspace" | "changed">,
  { id }: Pick<WebContents, "id">,
  { application, form }: Pick<TurnScope, "application" | "form">,
): Promise<void> {
  if (form === undefined) return;
  const filled = { application, address: form };
  if (!tabOwners.holdsForm(id, filled)) await workspace(noteFormGone(application));
  tabOwners.markFilled(id, filled);
  changed(application);
}

/** The host of `address`, or undefined for a page that has none, as an empty tab. */
export const hostOf = (address: string) =>
  (URL.canParse(address) ? new URL(address).host : "") || undefined;
