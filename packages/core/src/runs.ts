// An application's runs: what the agent did in each, which the Workspace's feed shows, the route it
// found and the site it asks the person to confirm (ARCHITECTURE §5 and §6.2).
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import {
  ApplicationRoute,
  type ApplicationStatus,
  AT_WORK,
  fillsForm,
  keepFoundLink,
  routeColumns,
  storedRoute,
} from "./applications.ts";
import { confirmedOf } from "./confirmed.ts";
import { personFirst } from "./fork-hold.ts";
import {
  isKnownEvent,
  type NewRunEvent,
  RunEndNote,
  RunEvent,
  type RunEventInput,
  SavedEventsJson,
  shownOf,
} from "./run-events.ts";
import {
  approvalWaits,
  cvStep,
  needsHandBack,
  pageWaitsAfter,
  questionWaits,
  readyStands,
} from "./page-waits.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

export const RunState = Schema.Literals(["working", "ended", "failed"]);

/**
 * A run as the feed shows it, its events the first first, and how many events it holds that this
 * build can't read, where it holds any (Next 339).
 */
export const StoredRun = Schema.Struct({
  id: Schema.Int,
  state: RunState,
  startedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  events: Schema.Array(RunEvent),
  hidden: Schema.optionalKey(Schema.Int),
});
export type StoredRun = typeof StoredRun.Type;

/** Whether `run` ended before its work was done: it failed, or keeps a note of why it ended. */
export const endedEarly = (run: Pick<StoredRun, "state" | "events">): boolean =>
  run.state === "failed" ||
  run.events.some((event) => event.kind === "ended" || event.kind === "provider");

const DECISIONS = new Set<RunEvent["kind"]>(["tailorAsked", "tailorApproved"]);

/**
 * Whether `run` ended before its work was done, or a later note on it says so, with no decision of
 * the person on the CV changes since. Such a decision goes on the last run (tailor.ts).
 */
export const leftUndone = (run: Pick<StoredRun, "state" | "events">): boolean => {
  const decided = run.events.findLastIndex(({ kind }) => DECISIONS.has(kind));
  return endedEarly(decided === -1 ? run : { state: "ended", events: run.events.slice(decided) });
};

const line = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));
/**
 * Whether `text` is a web page's address with no user name or password, which would make its host
 * read as another, or why its host may not end in a dot: the guard reads a page's host without one.
 */
const isWebAddress = (text: string) => {
  const parsed = URL.parse(text);
  if (parsed === null || !/^https?:$/.test(parsed.protocol)) return false;
  if (parsed.username !== "" || parsed.password !== "") return false;
  if (parsed.hostname.endsWith("."))
    return "A web address whose host has no dot at its end, such as https://orchard-lane.example/jobs/12.";
  return true;
};
const webAddress = line(2000).check(Schema.makeFilter(isWebAddress));

/**
 * How the agent proposes to apply (ac_route_propose), one object as MCP takes a tool's parameters.
 * A form the agent fills needs an address, which proposeRoute checks.
 */
export const RouteProposal = Schema.Struct({
  kind: ApplicationRoute,
  /** The page that holds the application form, or opens it. */
  url: Schema.optionalKey(webAddress),
  evidence: line(1000),
});
export type RouteProposal = typeof RouteProposal.Type;

export class RunNotFound extends Data.TaggedError("RunNotFound")<{ readonly id: number }> {}

/** The run has ended, so a call of its agent still in flight changes nothing more. */
export class RunEnded extends Data.TaggedError("RunEnded")<{ readonly id: number }> {}

/** Fails unless run `id` is at work, as every call of its agent needs. The person's answers do not. */
export const atWork = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ state: string }>`SELECT state FROM agent_runs WHERE id = ${id}`;
    if (row === undefined) yield* new RunNotFound({ id });
    else if (row.state !== "working") yield* new RunEnded({ id });
  });

/** A route to a form the agent fills names no page with the form. */
export class RouteNeedsAddress extends Data.TaggedError("RouteNeedsAddress")<{
  readonly id: number;
}> {}

/** The host is not the one of the address a route to a form gave. */
export class SiteNotRouted extends Data.TaggedError("SiteNotRouted")<{ readonly domain: string }> {}

export class NoSiteAsked extends Data.TaggedError("NoSiteAsked")<{ readonly id: number }> {}

/** A site ask of the application still waits on the person, whose card names its address. */
export class SiteAskOpen extends Data.TaggedError("SiteAskOpen")<{ readonly id: number }> {}

/** The person answered on a card of an earlier ask, or about a site the waiting ask does not name. */
export class AskChanged extends Data.TaggedError("AskChanged")<{ readonly domain: string }> {}

/** Starts a run of application `application` on harness `harness`, and answers with its id. */
export const startRun = (application: number, harness: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const started = yield* now;
    const start = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (key) => sql`
        INSERT INTO agent_runs ${sql.insert({
          application_id: key,
          harness_id: harness,
          state: "working",
          events_json: "[]",
          started_at: started,
        })} RETURNING id
      `,
    });
    // An application at work again is settled no more, as T3 Code's thread is at its next turn.
    yield* sql`UPDATE thread_state SET settled_at = NULL WHERE application_id = ${application}`;
    return (yield* start(application)).id;
  });

/** Ends run `id` as it ended, keeping `note`, why it ended early, as its last event. */
export const endRun = (id: number, state: "ended" | "failed", note?: RunEndNote) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const ended = yield* now;
    const ending = Effect.gen(function* () {
      if (note !== undefined) yield* append(id, [{ ...note, at: ended }]);
      yield* sql`UPDATE agent_runs SET ${sql.update({ state, ended_at: ended })} WHERE id = ${id}`;
    });
    yield* sql.withTransaction(ending);
  });

const Kept = Schema.Struct({ application: Schema.Int, events: SavedEventsJson });
type Saved = (typeof Kept.Type)["events"];

/** Writes run `id`'s saved events as `change` gives them back, and answers with its application. */
export const rewrite = (id: number, change: (saved: Saved) => Saved) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Kept,
      execute: (key) => sql`
        SELECT application_id AS application, events_json AS events FROM agent_runs
        WHERE id = ${key}
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new RunNotFound({ id });
    const kept = JSON.stringify(change(found.value.events));
    yield* sql`UPDATE agent_runs SET events_json = ${kept} WHERE id = ${id}`;
    return found.value.application;
  });

/** Adds `events` to run `id`, and answers with the run's application. Run it in a transaction. */
export const append = (id: number, events: readonly NewRunEvent[]) =>
  rewrite(id, (saved) => [...saved, ...events]);

/**
 * Writes run `id`'s events again: each this build knows as `change` gives it back, or not at all
 * where it gives none, and each a newer build added as saved. Run it in a transaction.
 */
export const rewriteEvents = (id: number, change: (event: RunEvent) => RunEvent | undefined) =>
  rewrite(id, (saved) =>
    saved.flatMap((event) => (isKnownEvent(event) ? (change(event) ?? []) : event)),
  );

/** Adds a step or the agent's words to run `id`'s feed, at the time it happened. Answers its application. */
export const addRunEvent = (id: number, event: RunEventInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    return yield* sql.withTransaction(
      Effect.andThen(atWork(id), append(id, [{ ...event, at: happened }])),
    );
  });

/**
 * Keeps `link`, the page the search turn of run `run` found, as the application's link and as a
 * step of that run, both or neither. Answers the link the application has then: one an earlier
 * search kept stays, and this run gets no step.
 */
export const keepFound = (
  application: number,
  run: number,
  link: string,
  links?: readonly string[],
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { host, pathname } = new URL(link);
    const keeping = Effect.gen(function* () {
      const kept = yield* keepFoundLink(application, link);
      if (!kept.fresh) return kept.link;
      yield* addRunEvent(run, {
        kind: "step",
        step: "foundJob",
        detail: `${host}${pathname}`,
        ...(links?.length ? { links } : {}),
      });
      return kept.link;
    });
    return yield* sql.withTransaction(keeping);
  });

/** The application's runs, the first first. */
export const runsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Schema.Struct({ ...StoredRun.fields, events: SavedEventsJson }),
      execute: (key) => sql`
        SELECT id, state, started_at AS startedAt, ended_at AS endedAt, events_json AS events
        FROM agent_runs WHERE application_id = ${key} AND parent_run_id IS NULL ORDER BY id
      `,
    });
    // A newer build's events this build can't read stay saved, out of what it reads, and counted.
    return (yield* findAll(application)).map((run) => ({ ...run, ...shownOf(run.events) }));
  });

/** The site ask of `application` that waits on the person, in whichever run asked it. */
export const waitingAsk = (application: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const asks = runs.flatMap((run) =>
      run.events.flatMap((event) =>
        event.kind === "site" || event.kind === "siteAnswer" ? [{ run: run.id, event }] : [],
      ),
    );
    const last = asks.at(-1);
    return last?.event.kind === "site" ? { run: last.run, ask: last.event } : undefined;
  });

/** Fails while a site ask of `application` waits on the person. */
export const noAskWaiting = (application: number) =>
  Effect.gen(function* () {
    if ((yield* waitingAsk(application)) !== undefined) yield* new SiteAskOpen({ id: application });
  });

/** Changes `columns` of the application, with the time it changed. */
export const changeApplication = (
  application: number,
  columns: Record<string, string | number | null>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changed = { ...columns, updated_at: yield* now };
    yield* sql`UPDATE applications SET ${sql.update(changed)} WHERE id = ${application}`;
  });

/**
 * Sets the status of `application` as a turn, a card or Hand back does, only while it is one of
 * `from`. One statement checks and writes, so a move the person made out of work stays. While the
 * agent waits on their yes or no (approvals.ts), another answer of theirs doesn't put it to work.
 * Nor does one while a fork waits on the person for more (fork-hold.ts).
 */
export const changeStatus = (
  application: number,
  status: ApplicationStatus,
  from: readonly ApplicationStatus[] = AT_WORK,
) =>
  Effect.gen(function* () {
    const runs = status === "in_progress" ? yield* runsOf(application) : [];
    if (approvalWaits(runs)) return;
    const held = status === "in_progress" && (yield* personFirst(application, runs));
    const sql = yield* SqlClient.SqlClient;
    const changed = { status: held ? "needs_you" : status, updated_at: yield* now };
    yield* sql`
      UPDATE applications SET ${sql.update(changed)}
      WHERE id = ${application} AND ${sql.in("status", from)}
    `;
  });

/** Keeps a status the person chose for `application` at `at`, which its record lists (tracking.ts). */
export const keepMove = (application: number, status: ApplicationStatus, at: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const move = { application_id: application, status, moved_at: at };
    yield* sql`INSERT INTO status_moves ${sql.insert(move)}`;
  });

/**
 * Keeps the route run `id` found for its application. The feed shows the form's page it found,
 * if any, and the agent's evidence in its own words. While a site ask waits, the route stays.
 */
export const proposeRoute = (id: number, route: RouteProposal) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const said: NewRunEvent = { kind: "agent", text: route.evidence, at: happened };
    const found = Effect.gen(function* () {
      if (!fillsForm(route.kind)) return [];
      if (route.url === undefined) return yield* new RouteNeedsAddress({ id });
      const step = route.kind === "board_form" ? "foundBoardForm" : "foundApplyPage";
      const page: NewRunEvent = { kind: "step", step, detail: route.url, at: happened };
      return [page];
    });
    const proposing = Effect.gen(function* () {
      yield* atWork(id);
      yield* noAskWaiting((yield* routeOf(id)).application);
      const application = yield* append(id, [...(yield* found), said]);
      yield* changeApplication(application, routeColumns(route.kind, route.url));
      // A fork has its CV card already, and with no form no site card comes before it.
      const step = cvStep(yield* runsOf(application));
      if (!fillsForm(route.kind) && (step === "choice" || step === "changes"))
        yield* changeStatus(application, "needs_you");
    });
    yield* sql.withTransaction(proposing);
  });

const Routed = Schema.Struct({
  application: Schema.Int,
  route: Schema.NullOr(ApplicationRoute),
  address: Schema.NullOr(Schema.String),
});

/** The application of run `id`, and its route as far as it is known. */
export const routeOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Routed,
      execute: (key) => sql`
        SELECT a.id AS application, ${storedRoute(sql)} AS route, a.apply_url AS address
        FROM agent_runs r JOIN applications a ON a.id = r.application_id WHERE r.id = ${key}
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new RunNotFound({ id });
    return found.value;
  });

/** Run `id`'s application and the address its route gave, when `domain` is that address's host. */
const routedSite = (id: number, domain: string) =>
  Effect.gen(function* () {
    const { application, route, address } = yield* routeOf(id);
    const host = address === null ? undefined : new URL(address).hostname;
    if (fillsForm(route) && address !== null && host === domain.toLowerCase()) {
      return { application, address, host, board: route === "board_form" };
    }
    return yield* new SiteNotRouted({ domain });
  });

/**
 * Asks the person whether `domain` is the employer's site, or whether to fill the form on it when it
 * is a job board, for run `id`'s application. The domain must be the host of the address its route
 * gave, as the owner chose on 2026-12-02, and the card shows that address. The ask confirms
 * nothing: the person does. A government `portal` (portal.ts) is kept as a board's form, which an
 * older build asks about as one.
 */
export const askSite = (id: number, domain: string, portal = false) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const asking = Effect.gen(function* () {
      yield* atWork(id);
      const { application, address, host, board } = yield* routedSite(id, domain);
      yield* noAskWaiting(application);
      if (portal) yield* changeApplication(application, routeColumns("board_form", address));
      const own = board || portal ? { board: true as const } : {};
      const marks = portal ? { portal, ...(board ? { onBoard: board } : {}) } : {};
      const ask = { address, domain: host, ...own, ...marks };
      yield* append(id, [{ kind: "site", ...ask, at: yield* now }]);
      yield* changeStatus(application, "needs_you");
    });
    yield* sql.withTransaction(asking);
  });

/** The site and the time of the ask a person's card showed. */
type ShownAsk = Readonly<Record<"domain" | "asked", string>>;

/** The waiting ask of `application`, when it is the one the person's card showed. */
const askShown = (application: number, { domain, asked }: ShownAsk) =>
  Effect.gen(function* () {
    const waiting = yield* waitingAsk(application);
    if (waiting === undefined) return yield* new NoSiteAsked({ id: application });
    // The host alone cannot tell two asks apart: the later one may be for another form on it.
    if (waiting.ask.domain === domain.toLowerCase() && waiting.ask.at === asked) return waiting;
    return yield* new AskChanged({ domain });
  });

/**
 * Keeps the person's answer to the waiting site ask of `application`, about `domain`, asked at
 * `asked`, as its card showed both. Only a yes confirms the host, for this application only. A no
 * withdraws the route that named it, since the agent looks again, or leaves a job board to the
 * person's own hands (PRD, Journey C1). It withdraws the host too if a yes confirmed it before, as
 * the person's last word on a site counts at every status. Either way the agent works on
 * (ARCHITECTURE §5). A no to a frame inside the form's page keeps the route, as only that frame is
 * left out. An answer about one works on once no question and no Hand back waits, unless the form
 * still stands as ready to submit, also in a tab the person took. A yes to a portal's card says that
 * the site is none (portal.ts), so its route is that of any site. Where its sign-in gave them the
 * tab, it waits for their Hand back too.
 */
export const answerSite = (
  application: number,
  { confirmed, ...shown }: ShownAsk & { readonly confirmed: boolean },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const answering = Effect.gen(function* () {
      let status: ApplicationStatus = "in_progress";
      const { ask, run } = yield* askShown(application, shown);
      if (confirmed) {
        const row = { application_id: application, domain: ask.domain, confirmed_at: happened };
        yield* sql`INSERT OR IGNORE INTO confirmed_sites ${sql.insert(row)}`;
      } else {
        yield* sql`
          DELETE FROM confirmed_sites
          WHERE application_id = ${application} AND domain = ${ask.domain}
        `;
      }
      yield* append(run, [{ kind: "siteAnswer", confirmed, at: happened }]);
      if (ask.framed === true) {
        const runs = yield* runsOf(application);
        if (questionWaits(runs)) return;
        if (readyStands(runs)) status = "ready";
        else if (needsHandBack(runs.at(-1))) return;
      } else if (!confirmed) {
        yield* changeApplication(application, routeColumns(ask.board ? "board_only" : null));
      } else if (ask.portal) {
        yield* changeApplication(application, routeColumns("employer_site", ask.address));
        if (pageWaitsAfter(yield* runsOf(application))) return;
      }
      yield* changeStatus(application, status);
    });
    yield* sql.withTransaction(answering);
  });

/** The hosts the person confirmed for `application`, the first first. */
export const confirmedHosts = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ domain: string }>`
      SELECT domain FROM confirmed_sites WHERE application_id = ${application} ORDER BY id
    `;
    return rows.map((row) => row.domain);
  });

/**
 * The site cards the person confirmed for `application`, on hosts they have not turned down since
 * and still hold in Settings. The guard matches a page to a card's scheme, host and port.
 */
export const confirmedSite = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // One transaction, so a yes between the two reads cannot pair old events with new hosts. A plain
    // BEGIN only reads, so a write held on the tool server's connection does not stall it.
    const [runs, hosts] = yield* sql
      .withTransaction(Effect.all([runsOf(application), confirmedHosts(application)]))
      .pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN"));
    return confirmedOf(runs, hosts);
  });

/** The route of `application` and the address it goes to. */
const routeRow = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ route: string | null; address: string | null }>`
      SELECT ${storedRoute(sql)} AS route, apply_url AS address FROM applications WHERE id = ${application}
    `;
    return row;
  });

/**
 * The employer's page `application`'s route goes to, when it goes by the employer's site, and the
 * sites of `confirmedSite` but the job boards, in one transaction, so a route proposed between the reads cannot pair
 * with cards read before it (Question 104).
 */
export const employerRoute = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row, runs, hosts] = yield* sql
      .withTransaction(
        Effect.all([routeRow(application), runsOf(application), confirmedHosts(application)]),
      )
      .pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN"));
    const address = row?.route === "employer_site" ? (row.address ?? undefined) : undefined;
    return { address, sites: confirmedOf(runs, hosts, false).sites };
  });

/** One domain the person confirmed, joined with its application's company and role. */
export const ConfirmedSiteRow = Schema.Struct({
  id: Schema.Int,
  applicationId: Schema.Int,
  domain: Schema.String,
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  confirmedAt: Schema.String,
});
export type ConfirmedSiteRow = typeof ConfirmedSiteRow.Type;

/** Domains confirmed for applications currently at work, newest first. */
export const listConfirmedSites = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: ConfirmedSiteRow,
    execute: () => sql`
      SELECT cs.id, cs.application_id AS applicationId, cs.domain,
             a.company, a.role_title AS roleTitle, cs.confirmed_at AS confirmedAt
      FROM confirmed_sites cs
      JOIN applications a ON a.id = cs.application_id
      WHERE a.status IN ('in_progress', 'needs_you', 'ready')
      ORDER BY cs.id DESC
    `,
  });
  return yield* list();
});

/** Removes a confirmed domain for an application at work, preserving sent application records. */
export const revokeConfirmedSite = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      DELETE FROM confirmed_sites
      WHERE id = ${id}
        AND application_id IN (
          SELECT id FROM applications WHERE status IN ('in_progress', 'needs_you', 'ready')
        )
    `;
  });
