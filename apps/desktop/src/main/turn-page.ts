// The page of the tab one turn works on (ARCHITECTURE §4.1).
import type { JobRunOptions } from "./job-run.ts";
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

/** The host of `address`, or undefined for a page that has none, as an empty tab. */
export const hostOf = (address: string) =>
  (URL.canParse(address) ? new URL(address).host : "") || undefined;
