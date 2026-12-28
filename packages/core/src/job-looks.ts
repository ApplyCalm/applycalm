// The lists of jobs an agent read for a person (ARCHITECTURE §6.6). A list belongs to one job
// search of the app, so the applications made from it are grouped there. The words of each job are
// what its page showed, and never the agent's.
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { jobsOf, keepJobs, type Line, type ReadJob } from "./found-jobs.ts";
import { Filter, soughtIn, type Verdict, Wish } from "./job-groups.ts";
import { ListGoesOn } from "./look-more.ts";
import { countRead, forgetVerdicts, type PageAt, pageRead, pagesOf } from "./look-pages.ts";
import { addSearch, SearchNotFound } from "./searches.ts";

export { Line, type ReadJob } from "./found-jobs.ts";

/**
 * How far a look came. `new` is one whose person has opened no page yet, `searching` one whose web
 * search is at work, and `stopped` one the person ended, or the app when it closed.
 */
export const LookStage = Schema.Literals([
  "new",
  "searching",
  "reading",
  "judging",
  "done",
  "stopped",
  "failed",
]);

/** What the judging turn says of a job. */
export interface JudgedJob {
  readonly verdict: typeof Verdict.Type;
  readonly fits: typeof Line.Type | null;
  readonly gap: typeof Line.Type | null;
  /** The id of the CV that fits it best, or null with none. */
  readonly cv: number | null;
}

export interface ReadPage {
  readonly jobs: readonly ReadJob[];
  /** The facts to ask the person about. */
  readonly questions: readonly string[];
  /** How many jobs the site says it has, when it says so. */
  readonly total: number | null;
  /** How many jobs of the page have no link of their own. */
  readonly unlinked: number;
  /** Whether the agent gave as many as it may, so the page can have more. */
  readonly full: boolean;
}

/** What a look keeps of a page read: also how many of its jobs were read by now, and were not. */
export interface KeptPage extends Omit<ReadPage, "full"> {
  readonly onPage: number;
  readonly leftOnPage: number;
  /** Whether it goes on with a list whose jobs before it the look has. */
  readonly later?: boolean;
  /** How many new jobs the press still takes. With fewer, more is read next before any is judged. */
  readonly room?: number;
}

const StoredLook = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  wishes: Schema.fromJsonString(Schema.Array(Wish)),
  filters: Schema.fromJsonString(Schema.Array(Filter)),
  stage: LookStage,
  /** Why it gave less than the person asked for, in the app's own word for it. */
  problem: Schema.NullOr(Schema.String),
  /** When the usage limit it ended at resets, where the tool said. */
  resetsAt: Schema.NullOr(Schema.String),
  pageUrl: Schema.NullOr(Schema.String),
  pageTitle: Schema.NullOr(Schema.String),
  /** The browser profile the page was open in. */
  profile: Schema.NullOr(Schema.String),
  lookedAt: Schema.NullOr(Schema.String),
  /** When its last work ended, or null before that. */
  endedAt: Schema.NullOr(Schema.String),
  /** How many jobs the pages of the last read added. */
  found: Schema.Int,
  /** How many pages of the list that was. */
  pagesRead: Schema.Int,
  /** What stands after them, or null before anyone looked. */
  goesOn: Schema.NullOr(ListGoesOn),
  /** How many jobs the last work compared, or null when that read a page. */
  compared: Schema.NullOr(Schema.Int),
  total: Schema.NullOr(Schema.Int),
  unlinked: Schema.Int,
  /** How many jobs of the page last read this look has, and how many it has not. */
  onPage: Schema.Int,
  leftOnPage: Schema.Int,
  /** Whether a turn read all that page showed, so a press to read on begins after it. */
  pageRead: Schema.BooleanFromBit,
  /** Whether its last step was a web search for pages, so its end is that search's. */
  searched: Schema.BooleanFromBit,
  /** The wishes its last web search was for, as `soughtIn` writes them, or null before any. */
  searchedFor: Schema.NullOr(Schema.String),
  /** When its last web search began. */
  searchedAt: Schema.NullOr(Schema.String),
  /** Which page of how many its last look again came to, or null where it was none. */
  againAt: Schema.NullOr(Schema.Int),
  againOf: Schema.NullOr(Schema.Int),
  /** When the person pressed for it. */
  againFrom: Schema.NullOr(Schema.String),
  /** Whether it takes the new jobs of the employers the person follows. */
  follows: Schema.BooleanFromBit,
});

/** The look of a job search, without its jobs. */
const storedLook = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: StoredLook,
      execute: (id) => sql`
        SELECT s.id, s.name, l.wishes_json AS wishes, l.filters_json AS filters, l.stage,
          l.problem, l.resets_at AS resetsAt, l.page_url AS pageUrl, l.page_title AS pageTitle,
          l.profile, l.looked_at AS lookedAt, l.ended_at AS endedAt, l.found, l.compared,
          l.pages_read AS pagesRead, l.goes_on AS goesOn, l.total, l.unlinked,
          l.on_page AS onPage, l.left_on_page AS leftOnPage, l.page_read AS pageRead, l.searched,
          l.searched_for AS searchedFor, l.searched_at AS searchedAt, l.again_at AS againAt,
          l.again_of AS againOf, l.again_from AS againFrom, l.follows
        FROM job_looks l JOIN saved_searches s ON s.id = l.search_id WHERE s.id = ${id}
      `,
    });
    const found = yield* find(search);
    if (Option.isNone(found)) return yield* new SearchNotFound({ id: search });
    return found.value;
  });

export const lookOf = (search: number) =>
  Effect.gen(function* () {
    const { searchedFor, ...look } = yield* storedLook(search);
    // Its pages were found with other words than the person looks for now.
    const otherWords = searchedFor !== null && searchedFor !== soughtIn(look.wishes);
    return { ...look, otherWords, pages: yield* pagesOf(search), jobs: yield* jobsOf(search) };
  });

const Listed = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  stage: LookStage,
  problem: Schema.NullOr(Schema.String),
  pageUrl: Schema.NullOr(Schema.String),
  lookedAt: Schema.NullOr(Schema.String),
  searchedAt: Schema.NullOr(Schema.String),
  endedAt: Schema.NullOr(Schema.String),
  found: Schema.Int,
  compared: Schema.NullOr(Schema.Int),
  goesOn: Schema.NullOr(ListGoesOn),
  jobs: Schema.Int,
  /** How many of them came since the person had the list in view. */
  fresh: Schema.Int,
  /** How many of its pages were read, which can be looked at again. */
  read: Schema.Int,
  /** How many of them its last look again could not read. */
  missed: Schema.Int,
  /** How many pages a web search listed for it that nobody read yet. */
  pages: Schema.Int,
  /** Whether its last step was that search. */
  searched: Schema.BooleanFromBit,
  /** Whether it takes the new jobs of the employers the person follows. */
  follows: Schema.BooleanFromBit,
});

/** Every look with how many jobs it holds, the one that read a page or searched last first. */
export const listLooks = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Listed,
    execute: () => sql`
      SELECT s.id, s.name, l.stage, l.problem, l.page_url AS pageUrl, l.looked_at AS lookedAt,
        l.searched_at AS searchedAt, l.ended_at AS endedAt, l.found, l.compared, l.searched,
        l.goes_on AS goesOn, l.follows,
        (SELECT COUNT(*) FROM found_jobs j WHERE j.search_id = s.id) AS jobs,
        (SELECT COUNT(*) FROM found_jobs j WHERE j.search_id = s.id AND j.said_no_at IS NULL
          AND j.found_at > COALESCE(l.seen_at, '')) AS fresh,
        (SELECT COUNT(*) FROM look_pages p
          WHERE p.search_id = s.id AND p.read_at IS NOT NULL) AS read,
        (SELECT COUNT(*) FROM look_pages p WHERE p.search_id = s.id
          AND p.noted_at >= l.again_from AND (p.sign_in = 1 OR p.trouble IS NOT NULL)) AS missed,
        (SELECT COUNT(*) FROM look_pages p
          WHERE p.search_id = s.id AND p.read_at IS NULL AND p.own = 0) AS pages
      FROM job_looks l JOIN saved_searches s ON s.id = l.search_id
      ORDER BY MAX(COALESCE(l.looked_at, ''), COALESCE(l.searched_at, '')) DESC, s.id DESC
    `,
  });
  return yield* list();
});

/** Saves a job search with what the person looks for in it, and answers with its id. */
export const addLook = (name: string, wishes: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const adding = Effect.gen(function* () {
      const search = yield* addSearch(name);
      const row = {
        search_id: search,
        wishes_json: JSON.stringify([...new Set(wishes)].map((text) => ({ text, on: true }))),
        filters_json: "[]",
        stage: "new",
      };
      yield* sql`INSERT INTO job_looks ${sql.insert(row)}`;
      return search;
    });
    return yield* sql.withTransaction(adding);
  });

/** The problem of a look that waits for the person's yes. */
export const ASKS = "asks";

/** Takes back the question a look waits at. One waits at a time, until another look begins. */
export const forgetAsked = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`UPDATE job_looks SET problem = NULL WHERE problem = ${ASKS}`;
});

const momentNow = Effect.map(Clock.currentTimeMillis, (now) => new Date(now).toISOString());

/** A page to read, with its browser profile. A `later` one goes on with the list read last. */
interface PageToRead extends PageAt {
  readonly profile: string;
  readonly later?: boolean;
  /** Which page of how many a look again reads, whose new jobs count together. */
  readonly again?: AgainAt;
}

/** Which page of how many a look again pressed for at `from` comes to, and if it is its first. */
export interface AgainAt {
  readonly at: number;
  readonly of: number;
  readonly from: string;
  readonly begins: boolean;
}

/** Counts the page as looked at now, by its address, its title and its browser profile. */
export const beginRead = (search: number, { later = false, again, ...page }: PageToRead) =>
  Effect.gen(function* () {
    const { found } = yield* storedLook(search);
    yield* forgetAsked;
    const sql = yield* SqlClient.SqlClient;
    const goesOn = again?.begins === false;
    if (!goesOn) yield* sql`UPDATE job_looks SET new_since = seen_at WHERE search_id = ${search}`;
    const now = yield* momentNow;
    const page_id = later ? undefined : yield* pageRead(search, page);
    if (page_id !== undefined) {
      const read = { profile: page.profile, led_to: page.address, goes_on: null, noted_at: now };
      yield* sql`UPDATE look_pages SET ${sql.update(read)} WHERE id = ${page_id}`;
      // What it finds from here on is new, also to the next look if this one stops early.
      if (again !== undefined)
        yield* sql`UPDATE look_pages SET done_at = COALESCE(done_at, ${now}) WHERE id = ${page_id}`;
    }
    const begun = {
      stage: "reading",
      searched: 0,
      ...(page_id === undefined ? {} : { page_id }),
      problem: null,
      resets_at: null,
      page_url: page.address,
      page_title: page.title,
      profile: page.profile,
      looked_at: now,
      ended_at: null,
      found: goesOn ? found : 0,
      again_at: again?.at ?? null,
      again_of: again?.of ?? null,
      again_from: again?.from ?? null,
      pages_read: 1,
      goes_on: null,
      compared: null,
      on_page: 0,
      left_on_page: 0,
      page_read: 0,
    };
    yield* sql`UPDATE job_looks SET ${sql.update(begun)} WHERE search_id = ${search}`;
  });

/**
 * Keeps what the reading turn found on a page, after which more is read or the jobs are judged. A
 * question the person has met already, answered or not, is not asked again. Answers how many of the
 * jobs are new to the list.
 */
export const keepRead = (search: number, page: KeptPage) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { jobs, questions, onPage, leftOnPage, later = false, room = 0 } = page;
    const keeping = Effect.gen(function* () {
      const { filters, found, total, goesOn } = yield* storedLook(search);
      const fresh = yield* keepJobs(search, jobs);
      yield* countRead(search, later ? { more: fresh } : { all: onPage });
      const met = new Set(filters.map(({ label }) => label));
      const asked = [...new Set(questions)].filter((label) => !met.has(label));
      const kept = {
        stage: fresh < room ? "reading" : "judging",
        found: found + fresh,
        goes_on: goesOn ?? "more",
        // A site may say it on the first page of its list alone.
        total: later ? (page.total ?? total) : page.total,
        unlinked: page.unlinked,
        on_page: onPage,
        left_on_page: leftOnPage,
        page_read: leftOnPage === 0 ? 1 : 0,
        filters_json: JSON.stringify([
          ...filters,
          ...asked.map((label): Filter => ({ label, keep: "ask" })),
        ]),
      };
      yield* sql`UPDATE job_looks SET ${sql.update(kept)} WHERE search_id = ${search}`;
      return fresh;
    });
    return yield* sql.withTransaction(keeping);
  });

/** Begins to compare the jobs nobody judged yet, with no page read. */
export const beginJudge = (search: number) =>
  Effect.gen(function* () {
    const { searched, found } = yield* storedLook(search);
    yield* forgetAsked;
    const sql = yield* SqlClient.SqlClient;
    const begun = {
      stage: "judging",
      // It is no part of a web search before it, whose end was told already and counts pages.
      searched: 0,
      again_at: null,
      again_of: null,
      again_from: null,
      found: searched ? 0 : found,
      problem: null,
      resets_at: null,
      ended_at: null,
      compared: 0,
    };
    yield* sql`UPDATE job_looks SET ${sql.update(begun)} WHERE search_id = ${search}`;
  });

/** The jobs of a look that nobody judged yet, but for those the person said no to. */
export const toJudge = (search: number) =>
  Effect.map(jobsOf(search), (jobs) => jobs.filter(({ verdict, no }) => verdict === null && !no));

/** Keeps what the judging turn says, by the id of each job. */
export const keepJudged = (search: number, judged: ReadonlyMap<number, JudgedJob>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      for (const [id, { verdict, fits, gap, cv }] of judged) {
        const said = {
          verdict,
          fits_json: fits && JSON.stringify(fits),
          gap_json: gap && JSON.stringify(gap),
          cv_id: cv,
        };
        yield* sql`
          UPDATE found_jobs SET ${sql.update(said)} WHERE id = ${id} AND search_id = ${search}
        `;
      }
      // It stays null after a page read, whose own count is the one to tell.
      yield* sql`
        UPDATE job_looks SET compared = compared + ${judged.size} WHERE search_id = ${search}
      `;
    });
    yield* sql.withTransaction(keeping);
  });

/** How a look or a part of it ended. */
export interface LookEnd {
  readonly stage: "searching" | "reading" | "judging" | "done" | "stopped" | "failed";
  readonly problem?: string;
  readonly resetsAt?: string;
}

export const endLook = (search: number, { stage, problem, resetsAt }: LookEnd) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // A look that goes on names what with, and one that ended keeps what it was at.
    const goesOn = stage === "searching" || stage === "reading" || stage === "judging";
    const ended = {
      stage,
      problem: problem ?? null,
      resets_at: resetsAt ?? null,
      ended_at: goesOn ? null : yield* momentNow,
      ...(goesOn ? { searched: stage === "searching" ? 1 : 0 } : {}),
    };
    yield* sql`UPDATE job_looks SET ${sql.update(ended)} WHERE search_id = ${search}`;
  });

/** Counts each look an app that closed left at work as stopped, so its page offers to go on. */
export const stopLeftLooks = Effect.gen(function* () {
  yield* forgetAsked;
  const sql = yield* SqlClient.SqlClient;
  const stopped = { stage: "stopped", ended_at: yield* momentNow };
  yield* sql`
    UPDATE job_looks SET ${sql.update(stopped)}
    WHERE stage IN ('searching', 'reading', 'judging')
  `;
});

/** Turns a wish on or off. */
export const setWish = (search: number, text: string, on: boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { wishes } = yield* storedLook(search);
    const changed = wishes.map((wish) => (wish.text === text ? { text, on } : wish));
    yield* sql`
      UPDATE job_looks SET wishes_json = ${JSON.stringify(changed)} WHERE search_id = ${search}
    `;
  });

/** Adds a wish to a list read before. Every job is judged again, as nobody weighed it yet. */
export const addWish = (search: number, text: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const adding = Effect.gen(function* () {
      const { wishes } = yield* storedLook(search);
      if (wishes.some((wish) => wish.text === text)) {
        yield* setWish(search, text, true);
        return;
      }
      const wishes_json = JSON.stringify([...wishes, { text, on: true }]);
      yield* sql`UPDATE job_looks SET ${sql.update({ wishes_json })} WHERE search_id = ${search}`;
      yield* forgetVerdicts(search);
    });
    yield* sql.withTransaction(adding);
  });

/** Sets what the person says about jobs with a fact, in place of what they said before. */
export const setFilter = (search: number, filter: Filter) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { filters } = yield* storedLook(search);
    const met = filters.some(({ label }) => label === filter.label);
    const changed = met
      ? filters.map((each) => (each.label === filter.label ? filter : each))
      : [...filters, filter];
    yield* sql`
      UPDATE job_looks SET filters_json = ${JSON.stringify(changed)} WHERE search_id = ${search}
    `;
  });

/** The jobs of `ids` in this look that no application stands on yet, nor a no of the person's. */
export const toStart = (search: number, ids: readonly number[]) =>
  Effect.map(jobsOf(search), (jobs) =>
    jobs.filter(({ id, application, no }) => application === null && !no && ids.includes(id)),
  );
