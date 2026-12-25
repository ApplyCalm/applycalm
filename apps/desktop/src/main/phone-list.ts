// The Applications page's list as a phone gets it: short rows, in parts (ARCHITECTURE §8).
import {
  type ListAsked,
  LISTED_AT_ONCE,
  type PhoneApplications,
} from "@applycalm/core/phone-link/applications";
import type { ListedApplication, Status } from "../shared/applications.ts";

/** Once the person applied, a closed posting stops nothing. */
const BEFORE_APPLYING: ReadonlySet<Status> = new Set(["inbox", "inProgress", "needsYou", "ready"]);

/** Whether `one` comes after the row `last` in the list, which `listApplications` puts in order. */
const comesAfter =
  (last: NonNullable<ListAsked["after"]>) =>
  ({ id, changedAt }: ListedApplication): boolean =>
    changedAt === last.changedAt
      ? Number(id) < Number(last.application)
      : changedAt < last.changedAt;

/** The names that tell the copies of an application apart, by the id of each (`listKin`). */
type Names = ReadonlyMap<number, { readonly name: string | null }>;

/** The part of `listed` that comes after the row the phone names, or the first one. */
export function phoneList(
  listed: readonly ListedApplication[],
  names: Names,
  { after }: ListAsked,
): PhoneApplications {
  const left = after === null ? listed : listed.filter(comesAfter(after));
  return {
    applications: left
      .slice(0, LISTED_AT_ONCE)
      .map(({ id, company, role, status, changedAt, postingClosedAt }) => ({
        application: id,
        company,
        role: names.get(Number(id))?.name ?? role,
        status,
        changedAt,
        ...(postingClosedAt !== null && BEFORE_APPLYING.has(status) ? { closed: true } : {}),
      })),
    total: listed.length,
    more: left.length > LISTED_AT_ONCE,
  };
}
