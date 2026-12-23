// Which rows of Working on each job search's folder holds, as T3 Code's sidebar groups its threads
// by project (T3_FEATURES §1).
import type { SavedSearch } from "../../shared/searches.ts";
import type { ThreadState } from "../../shared/threads.ts";

/** The folder of the applications in no job search. */
export const NO_SEARCH = "none";

interface Row {
  readonly id: string;
  readonly pinned: boolean;
  readonly snoozed: boolean;
}

export interface SearchFolder<R extends Row> {
  /** The search, or undefined for the applications in none. */
  readonly search: SavedSearch | undefined;
  readonly rows: readonly R[];
}

export const searchOf = (
  threads: readonly ThreadState[] | undefined,
  application: string | undefined,
): string | null => threads?.find((state) => state.applicationId === application)?.searchId ?? null;

/**
 * A folder for each search in the person's order, then one for the rows in none, if any. A pinned
 * or a snoozed row stands apart, so its search's folder leaves it out. With no search there are no
 * folders, and the list stays as it was.
 */
export function searchFolders<R extends Row>(
  rows: readonly R[],
  searches: readonly SavedSearch[] | undefined,
  threads: readonly ThreadState[] | undefined,
): SearchFolder<R>[] | undefined {
  if (searches === undefined || searches.length === 0) return undefined;
  const plain = rows.filter((row) => !row.pinned && !row.snoozed);
  const inSearch = (id: string | null) => plain.filter((row) => searchOf(threads, row.id) === id);
  const loose = inSearch(null);
  return [
    ...searches.map((search) => ({ search, rows: inSearch(search.id) })),
    ...(loose.length === 0 ? [] : [{ search: undefined, rows: loose }]),
  ];
}

/**
 * The rows Working on shows, from its top down as Sidebar.tsx draws them: pinned ones, each
 * folder's, then snoozed ones. A folded folder shows the application open now alone.
 */
export function shownOrder<R extends Row>(
  rows: readonly R[],
  folders: readonly { readonly open: boolean; readonly rows: readonly R[] }[] | undefined,
  openId: string | undefined,
): readonly R[] {
  if (folders === undefined) return rows;
  const held = new Set(folders.flatMap((folder) => folder.rows.map(({ id }) => id)));
  const loose = rows.filter(({ id }) => !held.has(id));
  return [
    ...loose.filter((row) => !row.snoozed),
    ...folders.flatMap((folder) =>
      folder.open ? folder.rows : folder.rows.filter(({ id }) => id === openId),
    ),
    ...loose.filter((row) => row.snoozed),
  ];
}

/** What the one named `id` moves before to go one place up or down, or none at that end. */
export function movedBefore(
  searches: readonly Pick<SavedSearch, "id">[],
  id: string,
  way: "up" | "down",
): { readonly before: string | null } | undefined {
  const at = searches.findIndex((search) => search.id === id);
  if (at === -1) return undefined;
  const above = searches[at - 1];
  if (way === "up") return above === undefined ? undefined : { before: above.id };
  return at === searches.length - 1 ? undefined : { before: searches[at + 2]?.id ?? null };
}
