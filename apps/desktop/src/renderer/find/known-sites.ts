// The sites a person knows from their searches, which the first step of a new one offers.
import type { ListedLook } from "../../shared/find-jobs.ts";

/** As many as stand under the step with no scrolling. */
const SITES_MAX = 6;

export interface KnownSite {
  readonly host: string;
  /** The search whose page of it opens, or null for the site's own first page. */
  readonly search: string | null;
}

/** Each site once: those with a list first, the one read last on top, then the others agreed to. */
export function knownSites(
  looks: readonly ListedLook[],
  agreed: readonly string[],
): readonly KnownSite[] {
  const read = looks.flatMap(({ id, site }) => (site === null ? [] : [{ host: site, search: id }]));
  const all: readonly KnownSite[] = [...read, ...agreed.map((host) => ({ host, search: null }))];
  return all
    .filter(({ host }, at) => all.findIndex((other) => other.host === host) === at)
    .slice(0, SITES_MAX);
}
