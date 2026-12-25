// A status as core keeps it, and as the page names it.
import type { ApplicationStatus } from "@applycalm/core/applications";
import type { Status } from "../shared/applications.ts";

const STATUSES: Readonly<Record<ApplicationStatus, Status>> = {
  inbox: "inbox",
  in_progress: "inProgress",
  needs_you: "needsYou",
  ready: "ready",
  applied: "applied",
  interview: "interview",
  offer: "offer",
  archived: "archived",
};

const STORED: Readonly<Record<Status, ApplicationStatus>> = {
  inbox: "inbox",
  inProgress: "in_progress",
  needsYou: "needs_you",
  ready: "ready",
  applied: "applied",
  interview: "interview",
  offer: "offer",
  archived: "archived",
};

/** A status core keeps, as the page names it. */
export const listedStatus = (status: ApplicationStatus): Status => STATUSES[status];

/** A status the page sends, as core keeps it. */
export const storedStatus = (status: Status): ApplicationStatus => STORED[status];
