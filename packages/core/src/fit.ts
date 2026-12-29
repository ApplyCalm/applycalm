// The fit card's CV (ARCHITECTURE §7, step 2): the agent proposes one of the person's CVs for the
// job, with why, and only the person's choice sets the CV the application uses. Claude chose these
// shapes on 2026-12-03 while the owner was away (PROGRESS, Questions).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import {
  applicationFolder,
  applicationLanguage,
  AT_WORK,
  fillsForm,
  keepMove,
  JobFit,
  JobRecord,
  statusOf,
  storedRoute,
} from "./applications.ts";
import { CvNotFound, listCvs } from "./cvs.ts";
import { followMove } from "./follow-ups.ts";
import { forkHold, siteSettled } from "./fork-hold.ts";
import { canonicalCode, languageOf } from "./languages.ts";
import { closedBeforeApplying } from "./postings.ts";
import { choiceAhead } from "./job-yes.ts";
import { type MessageRead, readsOf, searchWords } from "./message-reads.ts";
import { cvStep, readyStands, sinceCard } from "./page-waits.ts";
import { listEntries } from "./profile.ts";
import type { RunEvent } from "./run-events.ts";
import {
  append,
  atWork,
  changeApplication,
  changeStatus,
  confirmedHosts,
  noAskWaiting,
  RunNotFound,
  endedEarly,
  runsOf,
  type StoredRun,
  waitingAsk,
} from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

const line = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));

/**
 * The CV the agent proposes for the job, and why, each reason one line in the person's language,
 * with how the person's profile fits the job. `newGap` is what the full posting demands that the
 * list of jobs, where the person chose the CV already, did not name.
 */
export const CvProposal = Schema.Struct({
  cv: Schema.Int,
  reasons: Schema.Array(line(300)).check(Schema.isMinLength(1), Schema.isMaxLength(6)),
  fit: JobFit,
  newGap: Schema.optionalKey(line(300)),
});
export type CvProposal = typeof CvProposal.Type;

/** The application's job is not recorded yet, so there is no job to propose a CV for. */
export class JobNotRecorded extends Data.TaggedError("JobNotRecorded")<{ readonly id: number }> {}

/** The run has proposed no route yet, so the CV would have no way to be sent. */
export class NoRouteYet extends Data.TaggedError("NoRouteYet")<{ readonly id: number }> {}

/** The route goes to a form on a site whose host the person has not confirmed yet. */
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
    const rows = yield* sql<{ id: number }>`
      SELECT id FROM cvs WHERE id = ${cv} AND removed_at IS NULL
    `;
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

/**
 * Whether the person's last word on `host` in `events` allowed a job board's form there. A portal's
 * card asks only whether the site is one, so a yes to it allows none.
 */
export function allowsBoard(events: readonly RunEvent[], host: string): boolean {
  const at = events.findLastIndex(
    (event) => event.kind === "site" && event.domain === host && !event.framed && !event.portal,
  );
  const card = events[at];
  const answer = events.slice(at).find((event) => event.kind === "siteAnswer");
  const isBoards = card?.kind === "site" && card.board === true;
  return isBoards && answer?.kind === "siteAnswer" && answer.confirmed;
}

/**
 * Fails unless the person confirmed the host of the form's page at `address`. A job board's form
 * needs a yes to the board's own card, as a yes to an employer's site allows no board.
 */
const siteConfirmed = (application: number, address: string | null, board: boolean) =>
  Effect.gen(function* () {
    const host = address === null ? undefined : URL.parse(address)?.hostname;
    const held = host !== undefined && (yield* confirmedHosts(application)).includes(host);
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    if (!held || (board && !allowsBoard(events, host)))
      yield* new SiteNotConfirmed({ id: application });
  });

/**
 * Fails until `application` has a route, and where the agent fills a form until the person confirmed
 * the host of its address, so the card comes after the site question (PRD, Journey B steps 3 and 4).
 */
const routeReady = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Routed,
      execute: (key) => sql`
        SELECT ${storedRoute(sql)} AS route, apply_url AS address FROM applications WHERE id = ${key}
      `,
    });
    const { route, address } = yield* find(application);
    if (route === null) yield* new NoRouteYet({ id: application });
    else if (fillsForm(route)) yield* siteConfirmed(application, address, route === "board_form");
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
export const waitingFit = (application: number) =>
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

/** Sets CV `cv` as the one `application` uses from now on. */
const usesCv = (application: number, cv: number, happened: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* changeApplication(application, { cv_id: cv });
    yield* sql`UPDATE cvs SET last_used_at = ${happened} WHERE id = ${cv}`;
  });

/**
 * Keeps the CV run `id` proposes for its application's job, and the job's fit, which the fit
 * card shows with it. The card waits on the person, and once they answer it no other CV is proposed.
 * A CV they chose from a list of jobs answers it at once, while their yes still covers it.
 */
export const proposeCv = (id: number, { cv, reasons, fit, newGap }: CvProposal) =>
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
      const yes = yield* choiceAhead(application, newGap);
      const again = yes && "again" in yes ? { again: yes.again } : {};
      yield* append(id, [{ kind: "fit", cv, reasons, ...again, at: happened }]);
      const kept = { fit_summary_json: JSON.stringify(fit) };
      yield* sql`UPDATE applications SET ${sql.update(kept)} WHERE id = ${application}`;
      if (yes !== undefined && "cv" in yes) {
        yield* append(id, [{ kind: "cvChoice", cv: yes.cv, ahead: yes.ahead, at: happened }]);
        yield* usesCv(application, yes.cv, happened);
      } else yield* changeStatus(application, "needs_you");
    });
    yield* sql.withTransaction(proposing);
  });

/**
 * Keeps the person's choice on the waiting fit card of `application`: the CV the agent proposed
 * or another of theirs, and the language the application goes out in, the posting's or another.
 * The application uses both from now on, and the agent works on. `beside` is the application whose
 * model tailors the same CV by the same press, if one does (two-models.ts).
 */
export const chooseCv = (application: number, cv: number, language: string, beside?: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const choosing = Effect.gen(function* () {
      const run = yield* cardShown(application);
      yield* cvExists(cv);
      const two = beside === undefined ? {} : { two: { with: beside } };
      yield* append(run, [{ kind: "cvChoice", cv, ...two, at: happened }]);
      yield* changeApplication(application, { language: canonicalCode(language) });
      yield* usesCv(application, cv, happened);
      yield* changeStatus(application, "in_progress");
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
      yield* followMove(application, "archived", undefined);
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

/**
 * After Approve CV: filling, while no question waits on the person, until the agent hands over a
 * form ready to submit that still stands after their answers (page-waits.ts), in a run that had
 * read each of the person's messages by then, as `reads` tells. Until then the form waits on a
 * turn, also while one works or after one was stopped.
 */
const fillDue = (runs: readonly StoredRun[], reads: readonly MessageRead[]): DueTurn => {
  const events = runs.flatMap((run) => run.events);
  const asked = events.filter((event) => event.kind === "question").length;
  const answered = events.filter((event) => event.kind === "answer").length;
  if (answered < asked) return "none";
  const last = events.findLast((event) => event.kind === "handoff");
  const handedIn = runs.find((run) => last !== undefined && run.events.includes(last));
  const by = ({ run, steeredAt }: MessageRead) =>
    run !== null &&
    handedIn !== undefined &&
    (run < handedIn.id ||
      (run === handedIn.id && (steeredAt === null || steeredAt <= (last?.at ?? ""))));
  return readyStands(runs) && reads.every(by) ? "none" : "fill";
};

/**
 * After a CV was proposed: tailoring once the person chose one, until its changes are kept, and
 * again once they commented on those (tailor-ask.ts), then filling once they approved them.
 */
const tailorDue = (runs: readonly StoredRun[]): DueTurn => {
  const step = cvStep(runs);
  if (step === "approved") return "fill";
  return step === "tailoring" ? "tailor" : "none";
};

/** The stored route of `application`, or null before one is proposed. */
export const routeOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ route: string | null }>`
      SELECT ${storedRoute(sql)} AS route FROM applications WHERE id = ${application}
    `;
    return row?.route ?? null;
  });

/**
 * After Approve CV, each route has its own next turn: fill, pack, or email. A pack or draft is
 * kept until the person writes what the last run that did not end early has not read, so its turn
 * reads the message.
 */
const postApproveDue = (
  route: string | null,
  runs: readonly StoredRun[],
  reads: readonly MessageRead[],
): DueTurn => {
  const reader = runs.findLast((run) => !endedEarly(run))?.id ?? 0;
  const unread = reads.some(({ run }) => run === null || run > reader);
  const kept = (kind: "pack" | "emailDraft") =>
    !unread && sinceCard(runs).some((event) => event.kind === kind);
  if (fillsForm(route)) return fillDue(runs, reads);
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
 * the first turn until the job and its route are kept, and where the agent fills a form its host
 * confirmed, then the fit turn, and after the person's Tailor and fill the tailoring turn, until
 * its changes are kept. After Approve CV the fill turn (Questions 14),
 * or the pack or email of a route with no form the agent fills.
 * None is due while the person has a card to answer, once they moved the application out of work
 * (tracking.ts), once its posting closed before they applied (postings.ts), or past Approve CV
 * while another application for the job holds it back (fork-hold.ts). When `heed` is
 * false, the person's messages make no turn due.
 */
const dueOf = (application: number, heed: boolean) =>
  Effect.gen(function* () {
    if (!AT_WORK.includes(yield* statusOf(application))) return due("none");
    if (yield* closedBeforeApplying(application)) return due("none");
    // Once the person cleared the words, there is nothing to search for until they write again.
    if (yield* startedFromWords(application))
      return due((yield* searchWords(application)) === undefined ? "none" : "search");
    if ((yield* waitingAsk(application)) !== undefined) return due("none");
    const runs = yield* runsOf(application);
    if (cvStep(runs) !== "unproposed") {
      const route = yield* routeOf(application);
      // The person said a fork's site is not the one, so the agent looks for it again, until it
      // asked them about the one it found.
      if (route === null || (fillsForm(route) && !siteSettled(runs))) return due("job");
      const turn = tailorDue(runs);
      if (turn !== "fill") return due(turn);
      if ((yield* forkHold(application)) !== undefined) return due("none");
      const reads = heed ? yield* readsOf(application) : [];
      return due(postApproveDue(route, runs, reads));
    }
    if (!(yield* readyForCv(application))) return due("job");
    return due((yield* listCvs).length === 0 ? "noCv" : "fit");
  });

/** The turn `application` is due (`dueOf`). */
export const dueTurn = (application: number) => dueOf(application, true);

/**
 * The turn `application` is due by the person's answers and choices alone, as if they wrote no
 * message. A fill goes on by itself only so, since after a message the tab stays the person's
 * until their Hand back (ARCHITECTURE §4.3).
 */
export const dueByAnswers = (application: number) => dueOf(application, false);

/** job.md's first lines: the job as data (applications.ts). */
const JobHead = Schema.fromJsonString(
  JobRecord.mapFields(({ description: _description, language: _language, ...fields }) => fields),
);
const decodeHead = Schema.decodeUnknownEffect(JobHead);

/**
 * The job of `application` as the agent recorded it, read from job.md in `workspace`, in the
 * language the application goes out in. A job an earlier build recorded takes its text's.
 */
export const recordedJob = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const file = yield* Effect.promise(() => readFile(join(workspace, dir, "job.md"), "utf8"));
    // The head is one line of JSON, so the posting's own text cannot end it. JSON keeps U+2028 as
    // it is, where a dot stops.
    const [, head = "", description = ""] = /^---\n([^\n]*)\n---\n\n([\s\S]*)\n$/.exec(file) ?? [];
    const language = (yield* applicationLanguage(application)) ?? languageOf(description);
    return { ...(yield* decodeHead(head)), description, language };
  });

/**
 * The language `application` goes out in, as recordedJob gives it, or null when it gives none. The
 * page still opens with job.md gone, and the turn that needs the file says so.
 */
export const languageGoingOut = (workspace: string, application: number) =>
  recordedJob(workspace, application).pipe(
    Effect.map(({ language }): string | null => language),
    Effect.catchCause(() => Effect.succeed(null)),
  );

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
