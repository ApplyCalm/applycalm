// The page the pane offers to open while its tab has none (DESIGN.md, the browser pane).

/** What an application has to open. */
export interface JobPages {
  /** The job's link, once the application has one. */
  readonly job: string | undefined;
  /** Whether its form is the next step, on a site the person said yes to. */
  readonly form: boolean;
  /** Whether a turn works or waits to, which opens a page in the first tab by itself. */
  readonly busy: boolean;
}

export type NextPage = "form" | { readonly job: string };

/** What the empty tab offers. The `first` one is the agent's, so nothing opens under its work there. */
export function nextPage(pages: JobPages | undefined, first: boolean): NextPage | undefined {
  if (pages === undefined || (pages.busy && first)) return undefined;
  if (pages.form && !pages.busy) return "form";
  return pages.job === undefined ? undefined : { job: pages.job };
}
