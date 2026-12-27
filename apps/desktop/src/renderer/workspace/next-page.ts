// The page the pane offers to open while its tab has none (DESIGN.md, the browser pane).

/** What an application has to open. */
export interface JobPages {
  /** Whether the application has a job's link. */
  readonly job: boolean;
  /** Whether its form is the next step, on a site the person said yes to. */
  readonly form: boolean;
  /** Whether a turn works or waits to, which opens a page in the first tab by itself. */
  readonly busy: boolean;
}

/**
 * What the empty tab offers. The `first` one is the agent's, so nothing opens under its work there.
 * The form opens in that one alone, so a tab of the person's own offers the job.
 */
export function nextPage(pages: JobPages | undefined, first: boolean): "form" | "job" | undefined {
  if (pages === undefined || (pages.busy && first)) return undefined;
  if (first && pages.form) return "form";
  return pages.job ? "job" : undefined;
}
