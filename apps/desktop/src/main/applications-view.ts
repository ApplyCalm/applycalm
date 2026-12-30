// The person's applications as the Applications page lists them (PRD, Screens).
import {
  ApplicationNotFound,
  listApplications,
  type StoredApplication,
} from "@applycalm/core/applications";
import { listFollowUps } from "@applycalm/core/follow-ups";
import { listKin } from "@applycalm/core/forks";
import { sentTimes } from "@applycalm/core/sent-times";
import { keptRecord } from "@applycalm/core/tracking";
import { workedOn } from "@applycalm/core/workers";
import { Effect } from "effect";
import type { ListedApplication } from "../shared/applications.ts";
import type { KeptRecord } from "../shared/record.ts";
import { membersView } from "./family-view.ts";
import { listedStatus } from "./listed-status.ts";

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
  status: listedStatus(application.status),
  changedAt: application.updatedAt,
  postingClosedAt: application.postingClosedAt,
});

type Kin = Effect.Success<typeof listKin> extends ReadonlyMap<number, infer K> ? K : never;

/** Whether the person can fork the application, and which others are for the same job. */
const kinOf = (kin: Kin | undefined) => ({
  ...(kin?.forkable ? { forkable: true as const } : {}),
  ...(kin?.family ? { family: String(kin.family) } : {}),
  ...(kin?.cameFrom ? { cameFrom: String(kin.cameFrom) } : {}),
  ...(kin?.fork ? { fork: true as const } : {}),
});

/** Every application, the one changed last first, each with when it was sent and the day of its reminder. */
export const listListedApplications = Effect.gen(function* () {
  const applications = yield* listApplications;
  const days = new Map((yield* listFollowUps).map((kept) => [kept.application, kept.dueOn]));
  const kin = yield* listKin;
  const sent = yield* sentTimes;
  return applications.map((application): ListedApplication => {
    const followUpOn = days.get(application.id);
    const sentAt = sent.get(application.id);
    return {
      ...listedOf(application),
      ...(sentAt === undefined ? {} : { sentAt }),
      ...(followUpOn === undefined ? {} : { followUpOn }),
      ...kinOf(kin.get(application.id)),
    };
  });
});

/** The record of application `id`, whose job.md is in `folder`, as the page shows it. */
export const recordOf = (folder: string, id: number) =>
  Effect.gen(function* () {
    const found = (yield* listApplications).find((application) => application.id === id);
    if (found === undefined) return yield* new ApplicationNotFound({ id });
    const reminder = (yield* listFollowUps).find(({ application }) => application === id);
    const { cv, moves, ...kept } = yield* keptRecord(folder, id);
    const family = yield* membersView(id);
    const record: KeptRecord = {
      application: { ...listedOf(found), ...(reminder && { followUpOn: reminder.dueOn }) },
      savedAt: found.createdAt,
      ...kept,
      cv: cv === null ? null : { ...cv, id: String(cv.id) },
      workers: yield* workedOn(id),
      ...(family === undefined ? {} : { family }),
      moves: moves.map(({ status, ...move }) => ({ status: listedStatus(status), ...move })),
    };
    return record;
  });
