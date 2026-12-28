// The pages with jobs a web search listed for a look (ARCHITECTURE §6.6). Each waits until the
// person has it read, and says then how many jobs it gave.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { goesOnFrom, plainAddress } from "./job-address.ts";
import { soughtIn, Wish, WISHES_MAX } from "./job-groups.ts";
import { ListGoesOn } from "./look-more.ts";
import { SearchNotFound } from "./searches.ts";

/** The most pages one web search gives. */
export const PAGES_MAX = 6;

export interface FoundPage {
  readonly address: string;
  readonly title: string;
  /** Why the page fits, in the agent's words. */
  readonly why: string;
}

/**
 * Why a page was not read as it was to be looked at again. `needsYes`: the person has not said yes
 * for lists on its site. One that asks for a password has a mark of its own.
 */
export const PageTrouble = Schema.Literals([
  "notOpened",
  "noTab",
  "unreadable",
  "private",
  "noList",
  "needsYes",
]);
export type PageTrouble = typeof PageTrouble.Type;

const StoredPage = Schema.Struct({
  id: Schema.Int,
  address: Schema.String,
  title: Schema.String,
  why: Schema.String,
  readAt: Schema.NullOr(Schema.String),
  /** How many of its jobs the look has since it was read last, or null before that. */
  jobs: Schema.NullOr(Schema.Int),
  /** Whether it is the page the look read last, or reads now. */
  last: Schema.BooleanFromBit,
  /** Whether it asked for a password when it was to be read. */
  signIn: Schema.BooleanFromBit,
  /** Whether the person opened it by themselves, and no web search listed it. */
  own: Schema.BooleanFromBit,
  trouble: Schema.NullOr(PageTrouble),
  /** The browser profile it was read in, and the address its site led to last. */
  profile: Schema.NullOr(Schema.String),
  ledTo: Schema.NullOr(Schema.String),
  /** How its last reading ended, or null where that did not come to an end. */
  goesOn: Schema.NullOr(ListGoesOn),
  /** Whether the search's last look again came to it. */
  inLook: Schema.BooleanFromBit,
});

const everyPage = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const list = SqlSchema.findAll({
      Request: Schema.Int,
      Result: StoredPage,
      execute: (id) => sql`
        SELECT p.id, p.address, p.title, p.why, p.read_at AS readAt, p.jobs,
          p.id IS l.page_id AS last, p.sign_in AS signIn, p.own, p.trouble,
          p.profile, p.led_to AS ledTo, p.goes_on AS goesOn,
          COALESCE(p.noted_at >= l.again_from, 0) AS inLook
        FROM look_pages p JOIN job_looks l ON l.search_id = p.search_id
        WHERE p.search_id = ${id} ORDER BY p.read_at IS NOT NULL, p.id
      `,
    });
    return yield* list(search);
  });

/**
 * The pages of a look in the order they came, those nobody read first. One the person opened by
 * themselves is a page of the search once it was read.
 */
export const pagesOf = (search: number) =>
  Effect.map(everyPage(search), (pages) =>
    pages.filter(({ own, readAt }) => !own || readAt !== null),
  );

const Stored = Schema.Struct({
  wishes: Schema.fromJsonString(Schema.Array(Wish)),
  searchedFor: Schema.NullOr(Schema.String),
});

/** What the person looks for, and what the last web search was for. */
const wordsOf = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Stored,
      execute: (id) => sql`
        SELECT wishes_json AS wishes, searched_for AS searchedFor FROM job_looks
        WHERE search_id = ${id}
      `,
    });
    return yield* find(search);
  });

/**
 * Counts a web search of `search` as at work, and answers what it looks for. What it read before
 * stays. A page nobody read goes once the words are others than it was found with, also when this
 * search then finds none.
 */
export const beginSearch = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const beginning = Effect.gen(function* () {
      const { wishes, searchedFor } = yield* wordsOf(search);
      const words = wishes.filter(({ on }) => on).map(({ text }) => text);
      // With nothing to look for no search begins.
      if (words.length === 0) return words;
      const sought = soughtIn(wishes);
      if (sought !== searchedFor)
        yield* sql`DELETE FROM look_pages WHERE search_id = ${search} AND read_at IS NULL`;
      const begun = {
        stage: "searching",
        searched: 1,
        again_at: null,
        again_of: null,
        again_from: null,
        searched_for: sought,
        problem: null,
        resets_at: null,
        ended_at: null,
        found: 0,
        compared: null,
        searched_at: new Date(yield* Clock.currentTimeMillis).toISOString(),
      };
      yield* sql`UPDATE job_looks SET ${sql.update(begun)} WHERE search_id = ${search}`;
      return words;
    });
    return yield* sql.withTransaction(beginning);
  });

/**
 * Keeps the pages a web search listed, in place of those of an earlier one that nobody read, and
 * answers how many of them the list did not have. With none that is new, those from before stay.
 */
export const keepPages = (search: number, pages: readonly FoundPage[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      // The person may have removed the search while the web was searched for it.
      const look = yield* sql`SELECT 1 FROM job_looks WHERE search_id = ${search}`;
      if (look.length === 0) yield* new SearchNotFound({ id: search });
      const had = new Set((yield* pagesOf(search)).map(({ address }) => address));
      const listed = pages.slice(0, PAGES_MAX);
      const found = listed.filter(({ address }) => !had.has(address)).length;
      if (found === 0) return found;
      const again = sql.in(
        "address",
        listed.map(({ address }) => address),
      );
      // The tab of one that asked to sign in knows its row, so that stays. The rest go in anew, in
      // the order of this search.
      yield* sql`
        DELETE FROM look_pages WHERE search_id = ${search} AND read_at IS NULL
          AND NOT (sign_in = 1 AND ${again})
      `;
      for (const { address, title, why } of listed) {
        const row = { search_id: search, address, title, why };
        // One that was read keeps the title it has itself.
        yield* sql`
          INSERT INTO look_pages ${sql.insert(row)} ON CONFLICT (search_id, address)
          DO UPDATE SET title = excluded.title, why = excluded.why WHERE read_at IS NULL
        `;
      }
      yield* sql`UPDATE job_looks SET found = ${found} WHERE search_id = ${search}`;
      return found;
    });
    return yield* sql.withTransaction(keeping);
  });

/** A page about to be read. A site may give a listed page another address, so its row is named. */
export interface PageAt {
  readonly address: string;
  readonly title: string;
  /** The page of the look the person chose. */
  readonly row?: number | undefined;
  /** The page that asked for a password in this tab, whose sign-in may have led here. */
  readonly after?: number | undefined;
}

const ReadLast = Schema.Struct({
  id: Schema.NullOr(Schema.Int),
  address: Schema.NullOr(Schema.String),
});

/** The page whose list goes on at `address`, where the app told the person to show more of it. */
const listGoingOn = (search: number, address: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findAll({
      Request: Schema.Int,
      Result: ReadLast,
      execute: (id) => sql`
        SELECT page_id AS id, page_url AS address FROM job_looks
        WHERE search_id = ${id} AND goes_on IN ('byHand', 'empty', 'end')
      `,
    });
    const [last] = yield* find(search);
    const goesOn = last !== undefined && last.address !== null;
    return goesOn && goesOnFrom(last.address, address) ? last.id : null;
  });

/** Keeps a page the person opened by themselves, so its list can be looked at again. */
const keepOwn = (search: number, { address, title }: PageAt) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const add = SqlSchema.findOne({
      Request: Schema.Void,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: () => {
        const row = { search_id: search, address, title: title.trim() || address, why: "", own: 1 };
        return sql`INSERT INTO look_pages ${sql.insert(row)} RETURNING id`;
      },
    });
    return (yield* add()).id;
  });

/** The page of `search` that is read now, with the title it has itself. */
export const pageRead = (search: number, { address, title, row, after }: PageAt) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const pages = yield* everyPage(search);
    const same = plainAddress(address);
    const at = pages.filter((each) => plainAddress(each.address) === same);
    const page =
      pages.find(({ id }) => id === row) ??
      at.find(({ own }) => !own) ??
      // Once it was read, that tab may show any other page.
      pages.find(({ id, signIn }) => id === after && signIn) ??
      at[0];
    if (page === undefined)
      return (yield* listGoingOn(search, address)) ?? (yield* keepOwn(search, { address, title }));
    const own = title.trim();
    if (own !== "") yield* sql`UPDATE look_pages SET title = ${own} WHERE id = ${page.id}`;
    return page.id;
  });

/** Notes that the page `row` asked for a password, and answers its address, if it is listed. */
export const asksSignIn = (search: number, row: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noted_at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const asks = { sign_in: 1, trouble: null, noted_at };
    yield* sql`
      UPDATE look_pages SET ${sql.update(asks)} WHERE id = ${row} AND search_id = ${search}
    `;
    return (yield* pagesOf(search)).find(({ id }) => id === row)?.address;
  });

/**
 * Counts the page the look reads as read, with how many of its jobs the look has: `all` its first
 * page has, or so many `more` since it read the page's list last. A list read again keeps the jobs
 * its later pages gave.
 */
export const countRead = (
  search: number,
  jobs: { readonly all: number } | { readonly more: number },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const read_at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const read = { read_at, sign_in: 0, trouble: null };
    const count =
      "all" in jobs
        ? sql`MAX(COALESCE(jobs, 0), ${jobs.all})`
        : sql`COALESCE(jobs, 0) + ${jobs.more}`;
    yield* sql`
      UPDATE look_pages SET ${sql.update(read)}, jobs = ${count}
      WHERE id = (SELECT page_id FROM job_looks WHERE search_id = ${search})
    `;
  });

/**
 * Takes a page off the search. The jobs it gave stay. A look again counts every page that was read
 * before, so it has one less.
 */
export const dropPage = (search: number, row: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE job_looks SET page_id = NULL WHERE search_id = ${search} AND page_id = ${row}`;
    yield* sql`
      UPDATE job_looks SET again_of = again_of - 1 WHERE search_id = ${search} AND EXISTS (
        SELECT 1 FROM look_pages WHERE id = ${row} AND search_id = ${search} AND read_at IS NOT NULL)
    `;
    yield* sql`DELETE FROM look_pages WHERE id = ${row} AND search_id = ${search}`;
  });

/** Takes back what was said of each job, as it was weighed for other wishes. */
export const forgetVerdicts = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const open = { verdict: null, fits_json: null, gap_json: null, cv_id: null };
    yield* sql`UPDATE found_jobs SET ${sql.update(open)} WHERE search_id = ${search}`;
  });

/**
 * Puts `words` in place of what the person looks for. A wish they had taken off before, and did not
 * write again, stays off while the list has room for it.
 */
export const changeWishes = (search: number, words: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changing = Effect.gen(function* () {
      const { wishes } = yield* wordsOf(search);
      const now = [...new Set(words)];
      const off = wishes.filter(({ text, on }) => !on && !now.includes(text));
      const changed = [...now.map((text) => ({ text, on: true })), ...off].slice(0, WISHES_MAX);
      const wishes_json = JSON.stringify(changed);
      yield* sql`UPDATE job_looks SET ${sql.update({ wishes_json })} WHERE search_id = ${search}`;
      if (soughtIn(changed) !== soughtIn(wishes)) yield* forgetVerdicts(search);
    });
    yield* sql.withTransaction(changing);
  });
