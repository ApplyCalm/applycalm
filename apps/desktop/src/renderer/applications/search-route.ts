// The addresses of a job search: its applications on the Applications page, and a new application
// that starts in it.

/** The application or the job search an Applications address names, if any. */
export function applicationsAt(route: string): {
  readonly application: string | undefined;
  readonly search: string | undefined;
} {
  return {
    application: /^applications\/(\d{1,9})$/.exec(route)?.[1],
    search: /^applications\/search\/(\d{1,9})$/.exec(route)?.[1],
  };
}

export const searchHref = (search: string): string => `#applications/search/${search}`;

/** The page of a new application that starts in `search`. */
export const newInSearch = (search: string): string => `#workspace/new/${search}`;

/** The job search a new application's address names, or null for none. */
export const searchOfNew = (address: string): string | null =>
  /^#?workspace\/new\/(\d{1,9})$/.exec(address)?.[1] ?? null;
