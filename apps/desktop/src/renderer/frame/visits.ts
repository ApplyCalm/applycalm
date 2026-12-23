// When the person last saw each application of the sidebar, kept in the page's storage as T3 Code
// keeps threadLastVisitedAtById, so a row can say that something waits there since.
import { useEffect, useSyncExternalStore } from "react";
import { Option, Schema } from "effect";
import type { Listed } from "../preview/model.ts";

const VISITS = "applycalm.visits";

/** The change of each application the person last saw, by its id, or UNREAD. */
type Visits = Readonly<Record<string, string>>;

/** What the person's own Mark as unread keeps in place of a time. */
const UNREAD = "";

type Row = Pick<Listed, "id" | "changed" | "status">;

const visitsIn = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);

/** The visits kept as `text`. Marks are no data of the person's, so a broken text reads as none. */
export const readVisits = (text: string | null): Visits =>
  Option.getOrElse(visitsIn(text), () => ({}));

/** Whether `row` waits on the person since they last saw it, or they marked it as unread. */
export function isUnread(visits: Visits, { id, changed, status }: Row): boolean {
  const seen = visits[id];
  if (seen === undefined) return false;
  const waits = status === "needsYou" || status === "ready";
  return seen === UNREAD || (waits && changed.getTime() > Date.parse(seen));
}

const withVisit = (visits: Visits, id: string, seen: string): Visits =>
  Object.fromEntries(new Map(Object.entries(visits)).set(id, seen));

/** `visits` once the person sees `row`. */
export const seenNow = (visits: Visits, { id, changed }: Pick<Row, "id" | "changed">): Visits =>
  withVisit(visits, id, changed.toISOString());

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

const watchShown = (heard: () => void) => {
  document.addEventListener("visibilitychange", heard);
  return () => document.removeEventListener("visibilitychange", heard);
};

/**
 * The visits, which the open application's row joins at each change the person has it in view for.
 * One they mark as unread while it is open stays so until it changes or they open it again.
 */
export function useVisits(rows: readonly Listed[], openId: string | undefined): Visits {
  const text = useSyncExternalStore(watch, kept);
  const shown = useSyncExternalStore(watchShown, () => document.visibilityState === "visible");
  const open = rows.find(({ id }) => id === openId);
  const changed = open?.changed.getTime();
  useEffect(() => {
    if (!shown || openId === undefined || changed === undefined) return;
    keep(seenNow(visitsNow(), { id: openId, changed: new Date(changed) }));
  }, [shown, openId, changed]);
  return readVisits(text);
}
