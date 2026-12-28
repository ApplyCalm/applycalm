// When the person last saw each application of the sidebar, kept in the page's storage as T3 Code
// keeps threadLastVisitedAtById, so a row can say that something waits there since.
import { use, useEffect, useSyncExternalStore } from "react";
import { Option, Schema } from "effect";
import type { Look } from "../../shared/find-jobs.ts";
import type { LookNow, SavedSearch } from "../../shared/searches.ts";
import { usePageShown } from "../page-shown.ts";
import type { Listed } from "../preview/model.ts";
import { CoveredContext } from "./covered.ts";

const VISITS = "applycalm.visits";

/** The change of each application the person last saw, by its id, or UNREAD. */
type Visits = Readonly<Record<string, string>>;

/** What the person's own Mark as unread keeps in place of a time. */
const UNREAD = "";

type Row = Pick<Listed, "id" | "changed" | "askedAt" | "status">;

/** When `row` last changed for the person. A helper can come to wait while its agent works on. */
const lastOf = ({ changed, askedAt }: Pick<Row, "changed" | "askedAt">): number =>
  Math.max(changed.getTime(), askedAt?.getTime() ?? 0);

const visitsIn = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);

/** The visits kept as `text`. Marks are no data of the person's, so a broken text reads as none. */
export const readVisits = (text: string | null): Visits =>
  Option.getOrElse(visitsIn(text), () => ({}));

/** Whether `row` waits on the person since they last saw it, or they marked it as unread. */
export function isUnread(visits: Visits, row: Row): boolean {
  const { id, status, askedAt } = row;
  const seen = visits[id];
  if (seen === undefined) return false;
  const waits = status === "needsYou" || status === "ready" || askedAt !== undefined;
  return seen === UNREAD || (waits && lastOf(row) > Date.parse(seen));
}

const withVisit = (visits: Visits, id: string, seen: string): Visits =>
  Object.fromEntries(new Map(Object.entries(visits)).set(id, seen));

/** `visits` once the person sees `row`. */
export const seenNow = (visits: Visits, row: Omit<Row, "status">): Visits =>
  withVisit(visits, row.id, new Date(lastOf(row)).toISOString());

export const withUnread = (visits: Visits, id: string): Visits => withVisit(visits, id, UNREAD);

const listeners = new Set<() => void>();
const watch = (heard: () => void) => {
  listeners.add(heard);
  return () => listeners.delete(heard);
};
const kept = () => localStorage.getItem(VISITS);
const visitsNow = () => readVisits(kept());

function keep(visits: Visits): void {
  localStorage.setItem(VISITS, JSON.stringify(visits));
  for (const heard of listeners) heard();
}

export const markUnread = (id: string): void => keep(withUnread(visitsNow(), id));

const lookKey = (search: string): string => `look-${search}`;

/** Whether pages are searched for a list now, one is read, or its jobs are compared. */
export const looksNow = ({ now }: { readonly now: LookNow }): boolean =>
  now === "searching" || now === "reading" || now === "comparing";

/** Whether a look of this search ended, and the person has not opened its list since. */
export function lookUnseen(
  visits: Visits,
  { id, look }: Pick<SavedSearch, "id" | "look">,
): boolean {
  if (look === null || looksNow(look) || look.endedAt === null) return false;
  return visits[lookKey(id)] !== look.endedAt;
}

export const useSeen = (): Visits => readVisits(useSyncExternalStore(watch, kept));

/** Counts the list of a look that ended as seen, once the person has it in view and not Settings. */
export function useSeesLook({ id, endedAt }: Pick<Look, "id" | "endedAt">, sees: boolean): void {
  const covered = use(CoveredContext);
  const shown = usePageShown() && !covered;
  useEffect(() => {
    if (!shown || !sees || endedAt === null) return;
    keep(withVisit(visitsNow(), lookKey(id), endedAt));
    window.applycalm
      .seeLook({ search: id, ended: endedAt })
      .catch((error: unknown) => window.reportError(error));
  }, [shown, sees, id, endedAt]);
}

/**
 * The visits, which the open application's row joins at each change the person has it in view for.
 * One they mark as unread while it is open stays so until it changes or they open it again.
 */
export function useVisits(rows: readonly Listed[], openId: string | undefined): Visits {
  const text = useSyncExternalStore(watch, kept);
  const shown = usePageShown();
  const open = rows.find(({ id }) => id === openId);
  const changed = open && lastOf(open);
  useEffect(() => {
    if (!shown || openId === undefined || changed === undefined) return;
    keep(seenNow(visitsNow(), { id: openId, changed: new Date(changed) }));
  }, [shown, openId, changed]);
  return readVisits(text);
}
