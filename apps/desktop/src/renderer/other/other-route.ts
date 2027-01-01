// The addresses of the other computer's pages: `other`, and `other/7` for one application there.
export const OTHER_ROUTE = "other";

export const otherJobRoute = (application: string): string => `${OTHER_ROUTE}/${application}`;

export const isOther = (route: string): boolean =>
  route === OTHER_ROUTE || route.startsWith(`${OTHER_ROUTE}/`);

/** The application a page's address opens, or undefined for the list of all of them. */
export const otherJobIn = (route: string): string | undefined =>
  /^other\/(\d{1,9})$/.exec(route)?.[1];
