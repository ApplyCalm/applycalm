// The addresses of the other computer's pages: `other`, `other/7` for one application there, and
// `other/7/page` for the page its browser has open.
export const OTHER_ROUTE = "other";
const WITHIN = /^other\/(\d{1,9})(\/page)?$/;

export const otherJobRoute = (application: string): string => `${OTHER_ROUTE}/${application}`;

export const otherPageRoute = (application: string): string => `${otherJobRoute(application)}/page`;

export const isOther = (route: string): boolean =>
  route === OTHER_ROUTE || route.startsWith(`${OTHER_ROUTE}/`);

/** The application a page's address opens, or undefined for the list of all of them. */
export const otherJobIn = (route: string): string | undefined => WITHIN.exec(route)?.[1];

/** Whether it opens the live page of that application. */
export const isOtherPage = (route: string): boolean => WITHIN.exec(route)?.[2] !== undefined;
