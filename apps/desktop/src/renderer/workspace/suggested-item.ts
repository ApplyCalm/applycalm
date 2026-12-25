// What the feed holds of a job an agent suggested (ARCHITECTURE §3.6 and §3.7).

/** The person added this application, which an agent suggested. */
export interface SuggestedItem {
  readonly kind: "suggested";
  readonly at: Date;
  /** The job's link, where the agent gave one. */
  readonly link?: string;
  /** The agent was one outside ApplyCalm, and not the agent of another application. */
  readonly outside?: true;
}
