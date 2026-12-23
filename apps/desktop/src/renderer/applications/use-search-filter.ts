// Which job search the Applications page shows, from its address.
import { use, useMemo, useState } from "react";
import type { ThreadState } from "../../shared/threads.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { applicationsAt, searchHref } from "./search-route.ts";
import type { SearchFilterState } from "./SearchFilter.tsx";

/** The applications of `search`, by their ids. */
const heldBy = (states: readonly ThreadState[], search: string): ReadonlySet<string> =>
  new Set(states.filter(({ searchId }) => searchId === search).map((state) => state.applicationId));

/**
 * The page's job search. An application opened from it keeps it, so the list beside the record
 * stays the same, unless that application is in another. A job search that is gone shows them all.
 */
export function useSearchFilter(
  route: string,
  states: readonly ThreadState[] | undefined,
): { readonly filter: SearchFilterState | undefined; readonly waits: boolean } {
  const { searches } = useFrameData();
  const address = use(PageAddressContext);
  const { application, search } = applicationsAt(route);
  const [asked, setAsked] = useState(search);
  if (application === undefined && asked !== search) setAsked(search);
  const holds = useMemo(
    () => (asked === undefined || states === undefined ? new Set<string>() : heldBy(states, asked)),
    [asked, states],
  );
  if (searches === undefined) return { filter: undefined, waits: asked !== undefined };
  if (searches.length === 0) return { filter: undefined, waits: false };
  const found = searches.find(({ id }) => id === asked);
  const shown = application === undefined || holds.has(application) ? found : undefined;
  const onPick = (picked: string | undefined) =>
    address.go(picked === undefined ? "#applications" : searchHref(picked));
  return { filter: { searches, shown, holds, onPick }, waits: false };
}
