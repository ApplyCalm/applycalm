// An application's runs: what the agent did in each, which the Workspace's feed shows, the route it
// found and the site it asks the person to confirm (ARCHITECTURE §5 and §6.2).
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationRoute } from "./applications.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** A step of the agent's that the feed names. */
export const RunStep = Schema.Literals(["openedJob", "readJob", "foundApplyPage"]);

const Step = Schema.Struct({
  kind: Schema.Literal("step"),
  step: RunStep,
  /** The address the step acted on. */
  detail: Schema.optionalKey(Schema.String),
});
/** The agent's own words to the person, such as why it chose a route. */
const Said = Schema.Struct({ kind: Schema.Literal("agent"), text: Schema.String });

/** What a run's host adds to its feed. A route, a site ask and its answer have calls of their own. */
export const RunEventInput = Schema.Union([Step, Said]);
export type RunEventInput = typeof RunEventInput.Type;

/** Why a run ended before its work was done: Codex would not run or stopped, or the person's Stop. */
export const RunEndReason = Schema.Literals([
  "codexMissing",
  "codexVersion",
  "signedOut",
  "serverName",
  "stopped",
  "byPerson",
]);
export type RunEndReason = typeof RunEndReason.Type;

const Ended = Schema.Struct({ kind: Schema.Literal("ended"), reason: RunEndReason });
/** The person's Codex sends runs to a provider they have not confirmed (ARCHITECTURE §3.3). */
const AsksProvider = Schema.Struct({ kind: Schema.Literal("provider"), provider: Schema.String });

/** What a run that ends early keeps as its last event, for the feed. */
export const RunEndNote = Schema.Union([Ended, AsksProvider]);
export type RunEndNote = typeof RunEndNote.Type;

const at = { at: Schema.String };
export const RunEvent = Schema.Union([
  Schema.Struct({ ...Step.fields, ...at }),
  Schema.Struct({ ...Said.fields, ...at }),
  /** The address the agent is about to fill, and the host the person confirms or not. */
  Schema.Struct({
    kind: Schema.Literal("site"),
    address: Schema.String,
    domain: Schema.String,
    ...at,
  }),
  Schema.Struct({ kind: Schema.Literal("siteAnswer"), confirmed: Schema.Boolean, ...at }),
  /** The CV the agent proposes for the job, and why, which the fit card shows (fit.ts). */
  Schema.Struct({
    kind: Schema.Literal("fit"),
    cv: Schema.Int,
    reasons: Schema.Array(Schema.String),
    ...at,
  }),
  /** The CV the person chose on the fit card. */
  Schema.Struct({ kind: Schema.Literal("cvChoice"), cv: Schema.Int, ...at }),
  /** The person skipped the job on the fit card. */
  Schema.Struct({ kind: Schema.Literal("skip"), ...at }),
  /** The person has no CV, so no turn could propose one. */
  Schema.Struct({ kind: Schema.Literal("noCv"), ...at }),
  Schema.Struct({ ...Ended.fields, ...at }),
  Schema.Struct({ ...AsksProvider.fields, ...at }),
]);
export type RunEvent = typeof RunEvent.Type;
const EventsJson = Schema.fromJsonString(Schema.Array(RunEvent));

export const RunState = Schema.Literals(["working", "ended", "failed"]);

/** A run as the feed shows it, its events the first first. */
export const StoredRun = Schema.Struct({
  id: Schema.Int,
  state: RunState,
  startedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  events: Schema.Array(RunEvent),
});
export type StoredRun = typeof StoredRun.Type;

const line = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));
/** A web page's address with no user name or password, which would make its host read as another. */
const isWebAddress = (text: string) => {
  const parsed = URL.parse(text);
  return (
    parsed !== null &&
    /^https?:$/.test(parsed.protocol) &&
    parsed.username === "" &&
    parsed.password === ""
  );
};
const webAddress = line(2000).check(Schema.makeFilter(isWebAddress));
const evidence = line(1000);

/**
 * How the agent proposes to apply (ac_route_propose), one object as MCP takes a tool's parameters.
 * Only the employer's site needs an address, which proposeRoute checks.
 */
export const RouteProposal = Schema.Struct({
  kind: ApplicationRoute,
  /** The page that holds the application form. */
  url: Schema.optionalKey(webAddress),
  evidence,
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

/** A route on the employer's site names no page with the form. */
export class RouteNeedsAddress extends Data.TaggedError("RouteNeedsAddress")<{
  readonly id: number;
}> {}

/** The host is not the one of the address a route on the employer's site gave. */
export class SiteNotRouted extends Data.TaggedError("SiteNotRouted")<{ readonly domain: string }> {}

export class NoSiteAsked extends Data.TaggedError("NoSiteAsked")<{ readonly id: number }> {}

/** A site ask of the application still waits on the person, whose card names its address. */
export class SiteAskOpen extends Data.TaggedError("SiteAskOpen")<{ readonly id: number }> {}

/** The person answered about a site the waiting ask does not name, as a card left from before. */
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

const Kept = Schema.Struct({ application: Schema.Int, events: EventsJson });

/** Adds `events` to run `id`, and answers with the run's application. Run it in a transaction. */
export const append = (id: number, events: readonly RunEvent[]) =>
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
    const kept = JSON.stringify([...found.value.events, ...events]);
    yield* sql`UPDATE agent_runs SET events_json = ${kept} WHERE id = ${id}`;
    return found.value.application;
  });

/** Adds a step or the agent's words to run `id`'s feed, at the time it happened. */
export const addRunEvent = (id: number, event: RunEventInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    yield* sql.withTransaction(
      Effect.andThen(atWork(id), append(id, [{ ...event, at: happened }])),
    );
  });

/**
 * Ends every run still at work as failed, with Codex stopped as why. Run it when the app starts:
 * a run the app left at work, as when it quit mid-turn, has no turn any more.
 */
export const endWorkingRuns = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ id: number }>`SELECT id FROM agent_runs WHERE state = 'working'`;
  for (const { id } of rows) yield* endRun(id, "failed", { kind: "ended", reason: "stopped" });
});

/** The application's runs, the first first. */
export const runsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Schema.Struct({ ...StoredRun.fields, events: EventsJson }),
      execute: (key) => sql`
        SELECT id, state, started_at AS startedAt, ended_at AS endedAt, events_json AS events
        FROM agent_runs WHERE application_id = ${key} ORDER BY id
      `,
    });
    return yield* findAll(application);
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
 * Keeps the route run `id` found for its application. The feed shows the employer's page it found,
 * if any, and the agent's evidence in its own words. While a site ask waits, the route stays.
 */
export const proposeRoute = (id: number, route: RouteProposal) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const said: RunEvent = { kind: "agent", text: route.evidence, at: happened };
    const found = Effect.gen(function* () {
      if (route.kind !== "employer_site") return [];
      if (route.url === undefined) return yield* new RouteNeedsAddress({ id });
      const step: RunEvent = {
        kind: "step",
        step: "foundApplyPage",
        detail: route.url,
        at: happened,
      };
      return [step];
    });
    const proposing = Effect.gen(function* () {
      yield* atWork(id);
      yield* noAskWaiting((yield* routeOf(id)).application);
      const application = yield* append(id, [...(yield* found), said]);
      yield* changeApplication(application, { route: route.kind, apply_url: route.url ?? null });
    });
    yield* sql.withTransaction(proposing);
  });

const Routed = Schema.Struct({
  application: Schema.Int,
  route: Schema.NullOr(ApplicationRoute),
  address: Schema.NullOr(Schema.String),
});

/** The application of run `id`, and its route as far as it is known. */
const routeOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Routed,
      execute: (key) => sql`
        SELECT a.id AS application, a.route, a.apply_url AS address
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
    if (route === "employer_site" && address !== null && host === domain.toLowerCase()) {
      return { application, address, host };
    }
    return yield* new SiteNotRouted({ domain });
  });

/**
 * Asks the person whether `domain` is the employer's site, for run `id`'s application. The domain
 * must be the host of the address its route on the employer's site gave, as the owner chose on
 * 2026-12-02, and the card shows that address. The ask confirms nothing: the person does.
 */
export const askSite = (id: number, domain: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const asking = Effect.gen(function* () {
      yield* atWork(id);
      const { application, address, host } = yield* routedSite(id, domain);
      yield* noAskWaiting(application);
      yield* append(id, [{ kind: "site", address, domain: host, at: happened }]);
      yield* changeApplication(application, { status: "needs_you" });
    });
    yield* sql.withTransaction(asking);
  });

/** The waiting ask of `application`, when it names the host the person's card showed. */
const askShown = (application: number, domain: string) =>
  Effect.gen(function* () {
    const waiting = yield* waitingAsk(application);
    if (waiting === undefined) return yield* new NoSiteAsked({ id: application });
    if (waiting.ask.domain === domain.toLowerCase()) return waiting;
    return yield* new AskChanged({ domain });
  });

/**
 * Keeps the person's answer to the waiting site ask of `application`, about `domain`, the host its
 * card showed. Only a yes confirms the host, for this application only. A no withdraws the route
 * that named it, since the agent looks again. Either way the agent works on (ARCHITECTURE §5).
 */
export const answerSite = (
  application: number,
  { domain, confirmed }: { readonly domain: string; readonly confirmed: boolean },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const answering = Effect.gen(function* () {
      const open = yield* askShown(application, domain);
      if (confirmed) {
        const row = {
          application_id: application,
          domain: open.ask.domain,
          confirmed_at: happened,
        };
        yield* sql`INSERT OR IGNORE INTO confirmed_sites ${sql.insert(row)}`;
      }
      yield* append(open.run, [{ kind: "siteAnswer", confirmed, at: happened }]);
      const withdrawn = confirmed ? {} : { route: null, apply_url: null };
      yield* changeApplication(application, { status: "in_progress", ...withdrawn });
    });
    yield* sql.withTransaction(answering);
  });

/** The hosts the person confirmed as the employer's for `application`, the first first. */
export const confirmedHosts = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ domain: string }>`
      SELECT domain FROM confirmed_sites WHERE application_id = ${application} ORDER BY id
    `;
    return rows.map((row) => row.domain);
  });
