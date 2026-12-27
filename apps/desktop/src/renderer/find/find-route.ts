// The addresses of Find jobs: its start, a search with its list, and one no search was saved for.
export const FIND_ROUTE = "find";
/** The browser beside the steps, before any page is read. */
export const NEW_LOOK = "new";

/** The search whose list `route` shows, `new` for none yet, or undefined for another page. */
export const lookInRoute = (route: string): string | undefined =>
  /^#?find\/(new|\d{1,9})$/.exec(route)?.[1];

/** The page that adds CVs for the jobs of `search`, or for the start of Find jobs. */
export const addCvFrom = (search?: string): string =>
  search === undefined ? "cv/import/find" : `cv/import/find/${search}`;

/** Where the page that adds CVs at `route` leads back to, or undefined for its usual end. */
export function backFromCv(route: string): string | undefined {
  const from = /^cv\/import\/find(?:\/(\d{1,9}))?$/.exec(route);
  if (from === null) return undefined;
  return from[1] === undefined ? `#${FIND_ROUTE}` : lookHash(from[1]);
}

export const lookHash = (search: string): string => `#${FIND_ROUTE}/${search}`;
