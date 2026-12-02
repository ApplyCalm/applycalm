// The person's applications as the Applications page lists them (PRD, Screens).
import {
  type ApplicationStatus,
  listApplications,
  type StoredApplication,
} from "@applycalm/core/applications";
import { Effect } from "effect";
import type { ListedApplication } from "../shared/applications.ts";

const STATUSES: Readonly<Record<ApplicationStatus, ListedApplication["status"]>> = {
  inbox: "inbox",
  in_progress: "inProgress",
  needs_you: "needsYou",
  ready: "ready",
  applied: "applied",
  interview: "interview",
  offer: "offer",
  archived: "archived",
};

const ROUTES = { employer_site: "site", board_only: "board", email: "email" } as const;

/** One application as a row of the list shows it. */
export const listedOf = (application: StoredApplication): ListedApplication => ({
  id: String(application.id),
  company: application.company,
  role: application.roleTitle,
  location: application.location,
  sourceUrl: application.sourceUrl,
  route: application.route === null ? null : ROUTES[application.route],
  status: STATUSES[application.status],
  changedAt: application.updatedAt,
  postingClosedAt: application.postingClosedAt,
});

/** Every application, the one changed last first. */
export const listListedApplications = Effect.map(listApplications, (applications) =>
  applications.map(listedOf),
);
