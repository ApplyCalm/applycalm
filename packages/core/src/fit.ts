// The fit card's CV (ARCHITECTURE §7, step 2): the agent proposes one of the person's CVs for the
// job, with why, and only the person's choice sets the CV the application uses. Claude chose these
// shapes on 2026-12-03 while the owner was away (PROGRESS, Questions).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { applicationFolder, AT_WORK, JobFit, JobRecord, statusOf } from "./applications.ts";
import { CvNotFound, listCvs } from "./cvs.ts";
import { closedBeforeApplying } from "./postings.ts";
import { listEntries } from "./profile.ts";
import type { RunEvent } from "./run-events.ts";
import {
  append,
  atWork,
  changeApplication,
  changeStatus,
  confirmedHosts,
  keepMove,
  noAskWaiting,
  RunNotFound,
  runsOf,
  waitingAsk,
} from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

const line = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));

/**
 * The CV the agent proposes for the job, and why, each reason one line in the person's language,
 * with how the person's profile fits the job.
 */
export const CvProposal = Schema.Struct({
  cv: Schema.Int,
  reasons: Schema.Array(line(300)).check(Schema.isMinLength(1), Schema.isMaxLength(6)),
  fit: JobFit,
});
export type CvProposal = typeof CvProposal.Type;

/** The application's job is not recorded yet, so there is no fit to show the CV with. */
export class JobNotRecorded extends Data.TaggedError("JobNotRecorded")<{ readonly id: number }> {}

/** The run has proposed no route yet, so the CV would have no way to be sent. */
export class NoRouteYet extends Data.TaggedError("NoRouteYet")<{ readonly id: number }> {}

/** The route is on the employer's site, whose host the person has not confirmed yet. */
export class SiteNotConfirmed extends Data.TaggedError("SiteNotConfirmed")<{
  readonly id: number;
}> {}

/** A fit card of the application still waits on the person. */
export class FitOpen extends Data.TaggedError("FitOpen")<{ readonly id: number }> {}

/** The person answered the application's fit card, with a CV or Skip, so no other CV is proposed. */
export class FitAnswered extends Data.TaggedError("FitAnswered")<{ readonly id: number }> {}

/** The person chose a CV when no fit card waited, as with a card left from before. */
export class NoFitProposed extends Data.TaggedError("NoFitProposed")<{ readonly id: number }> {}

/**
 * The person's CVs as the agent reads them: each one's entries the person lets CVs show, in its
 * order, so the agent never cites an entry kept out of CVs (PROGRESS, Questions 6).
 */
export const cvsForAgent = Effect.gen(function* () {
  const usable = new Set(
    (yield* listEntries).filter((entry) => entry.useInCvs).map((entry) => entry.id),
  );
  return (yield* listCvs).map(({ id, name, language, title, summary, entryIds, lastUsedAt }) => ({
    id,
    name,
    language,
    title,
    summary,
    entryIds: entryIds.filter((entry) => usable.has(entry)),
    lastUsedAt,
  }));
});

const cvExists = (cv: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`SELECT id FROM cvs WHERE id = ${cv}`;
    if (rows.length === 0) yield* new CvNotFound({ id: cv });
  });

const Recorded = Schema.Struct({ application: Schema.Int, dir: Schema.NullOr(Schema.String) });

/** The application of run `id`, once its job is recorded, which is when its folder is made. */
const recordedApplication = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Recorded,
      execute: (key) => sql`
        SELECT a.id AS application, a.workspace_dir AS dir
        FROM agent_runs r JOIN applications a ON a.id = r.application_id WHERE r.id = ${key}
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new RunNotFound({ id });
    const { application, dir } = found.value;
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    return application;
  });

const Routed = Schema.Struct({
  route: Schema.NullOr(Schema.String),
  address: Schema.NullOr(Schema.String),
});

/** Fails unless the person confirmed the host of the employer's page at `address`. */
const siteConfirmed = (application: number, address: string | null) =>
  Effect.gen(function* () {
    const host = address === null ? undefined : URL.parse(address)?.hostname;
    const confirmed = yield* confirmedHosts(application);
    if (host === undefined || !confirmed.includes(host))
      yield* new SiteNotConfirmed({ id: application });
  });

/**
 * Fails until `application` has a route, and on the employer's site until the person confirmed the
 * host of its address, so the card comes after the site question (PRD, Journey B steps 3 and 4).
 */
const routeReady = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Routed,
      execute: (key) => sql`SELECT route, apply_url AS address FROM applications WHERE id = ${key}`,
    });
    const { route, address } = yield* find(application);
    if (route === null) yield* new NoRouteYet({ id: application });
    else if (route === "employer_site") yield* siteConfirmed(application, address);
  });

/** The last event of `application`'s fit card, a proposal or the person's answer, with its run. */
const lastOfCard = (application: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const cards = runs.flatMap((run) =>
      run.events.flatMap((event) =>
        event.kind === "fit" || event.kind === "cvChoice" || event.kind === "skip"
          ? [{ run: run.id, kind: event.kind }]
          : [],
      ),
    );
    return cards.at(-1);
  });

/**
 * The fit card of `application` that waits on the person, in whichever run proposed it. A posting
 * that closed before applying settles the card (§6.3). Skip archives the application, so a skipped
 * card whose application is at work was moved back by the person, and it waits again (Next 13).
 */
const waitingFit = (application: number) =>
  Effect.gen(function* () {
    if (yield* closedBeforeApplying(application)) return undefined;
    const last = yield* lastOfCard(application);
    if (last?.kind === "fit") return last.run;
    if (last?.kind !== "skip" || !AT_WORK.includes(yield* statusOf(application))) return undefined;
    return last.run;
  });

/** Fails once `application` has a fit card, waiting or answered: a job gets one CV proposal. */
const noCardYet = (application: number) =>
  Effect.gen(function* () {
    const last = yield* lastOfCard(application);
    if (last?.kind === "fit") yield* new FitOpen({ id: application });
    else if (last !== undefined) yield* new FitAnswered({ id: application });
  });

/** The run whose fit card of `application` waits on the person, or the failure that none does. */
const cardShown = (application: number) =>
  Effect.gen(function* () {
    const run = yield* waitingFit(application);
    if (run === undefined) return yield* new NoFitProposed({ id: application });
    return run;
  });

/**
 * Keeps the CV run `id` proposes for its application's job, and the job's fit, which the fit
 * card shows with it. The card waits on the person, and once they answer it no other CV is proposed.
 */
export const proposeCv = (id: number, { cv, reasons, fit }: CvProposal) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const proposing = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* recordedApplication(id);
      yield* cvExists(cv);
      yield* noAskWaiting(application);
      yield* routeReady(application);
      yield* noCardYet(application);
      yield* append(id, [{ kind: "fit", cv, reasons, at: happened }]);
      const kept = { fit_summary_json: JSON.stringify(fit) };
      yield* sql`UPDATE applications SET ${sql.update(kept)} WHERE id = ${application}`;
      yield* changeStatus(application, "needs_you");
    });
    yield* sql.withTransaction(proposing);
  });

/**
 * Keeps the person's choice on the waiting fit card of `application`: the CV the agent proposed
 * or another of theirs. The application uses that CV from now on, and the agent works on.
 */
export const chooseCv = (application: number, cv: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const choosing = Effect.gen(function* () {
      const run = yield* cardShown(application);
      yield* cvExists(cv);
      yield* append(run, [{ kind: "cvChoice", cv, at: happened }]);
      yield* changeApplication(application, { cv_id: cv });
      yield* changeStatus(application, "in_progress");
      yield* sql`UPDATE cvs SET last_used_at = ${happened} WHERE id = ${cv}`;
    });
    yield* sql.withTransaction(choosing);
  });

/**
 * The person skipped the job on the waiting fit card of `application`, which moves to Archived
 * (PROGRESS, Questions 12) as their own move, as "Move to" does (Questions 16). The card closes,
 * so nothing more is chosen on it.
 */
export const skipFit = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const skipping = Effect.gen(function* () {
      const run = yield* cardShown(application);
      yield* append(run, [{ kind: "skip", at: happened }]);
      yield* keepMove(application, "archived", happened);
      yield* changeApplication(application, { status: "archived" });
    });
    yield* sql.withTransaction(skipping);
  });

/** Keeps on the last run of `application` that the person has no CV to propose for its job. */
export const noteNoCv = (application: number) =>
  Effect.gen(function* () {
    const last = (yield* runsOf(application)).at(-1);
    if (last === undefined) yield* Effect.die(new Error("No run to note it on."));
    else yield* append(last.id, [{ kind: "noCv", at: yield* now }]);
  });

/** The turn an application goes on with, or "noCv" when that is the fit turn and no CV exists. */
export type DueTurn =
  | "search"
  | "job"
  | "fit"
  | "noCv"
  | "tailor"
  | "fill"
  | "pack"
  | "email"
  | "none";
const due = (turn: DueTurn) => turn;

/**
 * Whether a message the person sends while no turn works starts the turn `turn`, which then
 * reads it. A fill starts nothing, since the tab is the person's until their Hand back, and a
 * search starts nothing, since it reads the starting words alone (owner, 2026-12-08).
 */
export const messageStarts = (turn: DueTurn): boolean =>
  turn !== "none" && turn !== "fill" && turn !== "search";

/** Whether `run` ended before its work was done: it failed, or keeps a note of why it ended. */
const endedEarly = (run: { readonly state: string; readonly events: readonly RunEvent[] }) =>
  run.state === "failed" ||
  run.events.some((event) => event.kind === "ended" || event.kind === "provider");

/**
 * Whether the person wrote to `application` after the run that started at `since`, its last one
 * that did not end early, so no turn has read it yet. Such a message makes a turn that kept its
 * form, pack or draft due again, also after a turn that read it was stopped or failed.
 */
const unreadMessage = (application: number, since: string | undefined) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ latest: string | null }>`
      SELECT MAX(sent_at) AS latest FROM messages WHERE application_id = ${application}
    `;
    const latest = row?.latest ?? null;
    return latest !== null && (since === undefined || latest > since);
  });

/**
 * After Approve CV: filling, while no question waits on the person, until the agent hands over a
 * form ready to submit with no answer or unread message of the person's after it (questions.ts).
 */
const fillDue = (events: readonly RunEvent[], unread: boolean): DueTurn => {
  const asked = events.filter((event) => event.kind === "question").length;
  const answered = events.filter((event) => event.kind === "answer").length;
  if (answered < asked) return "none";
  const handoff = events.findLastIndex((event) => event.kind === "handoff");
  const last = events[handoff];
  const ready = last?.kind === "handoff" && last.reason === "ready_to_submit";
  return ready && handoff > events.findLastIndex((event) => event.kind === "answer") && !unread
    ? "none"
    : "fill";
};

/**
 * After a CV was proposed: tailoring once the person chose one, until its changes are kept, then
 * filling once the person approved them.
 */
const tailorDue = (events: readonly RunEvent[], unread: boolean): DueTurn => {
  const answer = events.findLast((event) => event.kind === "cvChoice" || event.kind === "skip");
  if (answer?.kind !== "cvChoice") return "none";
  const tailored = events.findLast(
    (event) => event.kind === "tailor" || event.kind === "tailorApproved",
  );
  if (tailored === undefined) return "tailor";
  return tailored.kind === "tailor" ? "none" : fillDue(events, unread);
};

/** The stored route of `application`, or null before one is proposed. */
const routeOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ route: string | null }>`
      SELECT route FROM applications WHERE id = ${application}
    `;
    return row?.route ?? null;
  });

/** After Approve CV, each route has its own next turn: fill, pack, or email. */
const postApproveDue = (route: string | null, events: readonly RunEvent[], unread: boolean) => {
  const kept = (kind: "pack" | "emailDraft") =>
    !unread && events.some((event) => event.kind === kind);
  if (route === "employer_site") return fillDue(events, unread);
  if (route === "board_only") return kept("pack") ? "none" : "pack";
  if (route === "email") return kept("emailDraft") ? "none" : "email";
  return "none";
};

/** Whether the job of `application` is recorded and its route ready for a CV. */
export const readyForCv = (application: number) =>
  Effect.gen(function* () {
    // The folder is made when the job is first kept. An application that is gone has none.
    const folder = yield* applicationFolder(application).pipe(
      Effect.catchTag("ApplicationNotFound", () => Effect.succeed(null)),
    );
    if (folder === null) return false;
    return yield* routeReady(application).pipe(
      Effect.as(true),
      Effect.catchTags({
        NoRouteYet: () => Effect.succeed(false),
        SiteNotConfirmed: () => Effect.succeed(false),
      }),
    );
  });

/** Whether `application` has no link yet and the words the person started it with, its first message. */
const startedFromWords = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ words: number }>`
      SELECT (SELECT COUNT(*) FROM messages WHERE application_id = applications.id) AS words
      FROM applications WHERE id = ${application} AND source_url IS NULL
    `;
    return (rows[0]?.words ?? 0) > 0;
  });

/**
 * The turn `application` is due, as Try again and the person's yes go on (PROGRESS, Questions 12):
 * the search turn while an application started from words has no link (ARCHITECTURE §5), then
 * the first turn until the job and its route are kept, and on the employer's site its host
 * confirmed, then the fit turn, and after the person's Tailor and fill the tailoring turn, until
 * its changes are kept. After Approve CV, on the employer's site only, the fill turn (Questions 14).
 * None is due while the person has a card to answer, once they moved the application out of work
 * (tracking.ts), or once its posting closed before they applied (postings.ts).
 */
export const dueTurn = (application: number) =>
  Effect.gen(function* () {
    if (!AT_WORK.includes(yield* statusOf(application))) return due("none");
    if (yield* closedBeforeApplying(application)) return due("none");
    if (yield* startedFromWords(application)) return due("search");
    const runs = yield* runsOf(application);
    const events = runs.flatMap((run) => run.events);
    if (events.some((event) => event.kind === "fit")) {
      const reading = runs.findLast((run) => !endedEarly(run));
      const unread = yield* unreadMessage(application, reading?.startedAt);
      const turn = tailorDue(events, unread);
      const route = yield* routeOf(application);
      return due(turn === "fill" ? postApproveDue(route, events, unread) : turn);
    }
    if ((yield* waitingAsk(application)) !== undefined) return due("none");
    if (!(yield* readyForCv(application))) return due("job");
    return due((yield* listCvs).length === 0 ? "noCv" : "fit");
  });

/** job.md's first lines: the job as data (applications.ts). */
const JobHead = Schema.fromJsonString(
  JobRecord.mapFields(({ description: _description, ...fields }) => fields),
);
const decodeHead = Schema.decodeUnknownEffect(JobHead);

/** The job of `application` as the agent recorded it, read from job.md in `workspace`. */
export const recordedJob = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const file = yield* Effect.promise(() => readFile(join(workspace, dir, "job.md"), "utf8"));
    // The head is one line of JSON, so the posting's own text cannot end it.
    const [, head = "", description = ""] = /^---\n(.*)\n---\n\n([\s\S]*)\n$/.exec(file) ?? [];
    return { ...(yield* decodeHead(head)), description };
  });

const FitJson = Schema.NullOr(Schema.fromJsonString(JobFit));

/** How the person fits the job of `application`, as the agent's proposal gave it, or null before. */
export const jobFit = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Schema.Struct({ fit: FitJson }),
      execute: (key) => sql`SELECT fit_summary_json AS fit FROM applications WHERE id = ${key}`,
    });
    return (yield* find(application)).fit;
  });
