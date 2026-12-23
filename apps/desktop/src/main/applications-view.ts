// The person's applications as the Applications page lists them (PRD, Screens).
import {
  ApplicationNotFound,
  type ApplicationStatus,
  listApplications,
  type StoredApplication,
} from "@applycalm/core/applications";
import { workedOn } from "@applycalm/core/helpers";
import { keptRecord } from "@applycalm/core/tracking";
import { Effect } from "effect";
import type { ListedApplication, Status } from "../shared/applications.ts";
import type { KeptRecord } from "../shared/record.ts";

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

/** A status the page sends, as core keeps it. */
export const storedStatus = (status: Status): ApplicationStatus => STORED[status];

const ROUTES = {
  employer_site: "site",
  board_form: "board",
  board_only: "board",
  email: "email",
} as const;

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

/** The record of application `id`, whose job.md is in `folder`, as the page shows it. */
export const recordOf = (folder: string, id: number) =>
  Effect.gen(function* () {
    const found = (yield* listApplications).find((application) => application.id === id);
    if (found === undefined) return yield* new ApplicationNotFound({ id });
    const { cv, moves, ...kept } = yield* keptRecord(folder, id);
    const record: KeptRecord = {
      application: listedOf(found),
      savedAt: found.createdAt,
      ...kept,
      cv: cv === null ? null : { ...cv, id: String(cv.id) },
      workers: yield* workedOn(id),
      moves: moves.map(({ status, ...move }) => ({ status: STATUSES[status], ...move })),
    };
    return record;
  });
