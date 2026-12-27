// The addresses of Find jobs: its start, a search with its list, and one no search was saved for.
export const FIND_ROUTE = "find";
/** The browser beside the steps, before any page is read. */
export const NEW_LOOK = "new";

/** The search whose list `route` shows, `new` for none yet, or undefined for another page. */
export const lookInRoute = (route: string): string | undefined =>
  /^#?find\/(new|\d{1,9})$/.exec(route)?.[1];

/** The page that adds CVs for the jobs of `search`, or for the start (cv-import/import-route.ts). */
export const addCvFrom = (search?: string): string =>
  search === undefined ? "cv/import/find" : `cv/import/find/${search}`;

export const lookHash = (search: string): string => `#${FIND_ROUTE}/${search}`;
