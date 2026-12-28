// In a file of its own, which a page can load: applications.ts writes to the disk.
import { Schema } from "effect";

/** Where an application stands, as the PRD's Applications screen names the statuses. */
export const ApplicationStatus = Schema.Literals([
  "inbox",
  "in_progress",
  "needs_you",
  "ready",
  "applied",
  "interview",
  "offer",
  "archived",
]);
export type ApplicationStatus = typeof ApplicationStatus.Type;
