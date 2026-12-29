// The lists of the Applications page and the CVs page as a phone gets them: short rows, and the
// applications in parts (ARCHITECTURE §8).
import {
  type ListAsked,
  LISTED_AT_ONCE,
  type PhoneApplications,
} from "@applycalm/core/phone-link/applications";
import type { PhoneCvs } from "@applycalm/core/phone-link/cvs";
import type { ListedApplication, Status } from "../shared/applications.ts";
import type { CvRow } from "../shared/cvs.ts";

/** Once the person applied, a closed posting stops nothing. */
export const BEFORE_APPLYING: ReadonlySet<Status> = new Set([
  "inbox",
  "inProgress",
  "needsYou",
  "ready",
]);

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

/** Every CV by its name alone. The page's rows hold all that each one prints. */
export const phoneCvList = (rows: readonly CvRow[]): PhoneCvs => ({
  cvs: rows.map(({ id, name, language, title, lastUsedAt, original }) => ({
    id,
    name,
    language,
    title,
    lastUsedAt,
    ...(original?.goes ? { sendsOwn: true } : {}),
  })),
});
