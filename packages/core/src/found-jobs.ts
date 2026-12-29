// The jobs of a list, each once however many pages show it (ARCHITECTURE §6.6). The words of each
// are what its page showed, and never the agent's.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { Fact, Holds, Verdict } from "./job-groups.ts";
import {
  addressesOf,
  allAddresses,
  appliedTo,
  isRefused,
  type Met,
  onOtherSites,
  PlaceOf,
  refuseAt,
} from "./job-standing.ts";
import { Line } from "./look-kinds.ts";
import { sameJob } from "./same-job.ts";

export { allAddresses } from "./job-standing.ts";

const Wishes = Schema.Record(Schema.String, Holds);
const read = {
  address: Schema.String,
  title: Schema.String,
  /** Each of these is empty when the list does not say it. */
  company: Schema.String,
  place: Schema.String,
  pay: Schema.String,
  words: Schema.String,
};

/** A job as the reading turn found it, each part checked against its page. */
export interface ReadJob extends Schema.Struct.Type<typeof read> {
  readonly wishes: typeof Wishes.Type;
  readonly facts: readonly (typeof Fact.Type)[];
}

const StoredJob = Schema.Struct({
  id: Schema.Int,
  ...read,
  wishes: Schema.fromJsonString(Wishes),
  facts: Schema.fromJsonString(Schema.Array(Fact)),
  verdict: Schema.NullOr(Verdict),
  fits: Schema.NullOr(Schema.fromJsonString(Line)),
  gap: Schema.NullOr(Schema.fromJsonString(Line)),
  /** The CV that fits it best, while the person has it. */
  cv: Schema.NullOr(Schema.Int),
  /** Whether the person said no to it. */
  no: Schema.BooleanFromBit,
  /** Whether it came since the person had the list in view before its last look, if they ever had. */
  fresh: Schema.BooleanFromBit,
});

/** Another address a job was met at. */
const Place = Schema.Struct({ id: Schema.Int, job: Schema.Int, address: Schema.String });

/** Every job of a look, in the order its pages showed them. */
export const jobsOf = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const list = SqlSchema.findAll({
      Request: Schema.Int,
      Result: StoredJob,
      execute: (id) => sql`
        SELECT f.id, f.address, f.title, f.company, f.place, f.pay, f.words,
          f.wishes_json AS wishes, f.facts_json AS facts, f.verdict, f.fits_json AS fits,
          f.gap_json AS gap, f.said_no_at IS NOT NULL AS no,
          (SELECT c.id FROM cvs c WHERE c.id = f.cv_id AND c.removed_at IS NULL) AS cv,
          f.found_at > COALESCE(l.new_since, '') AS fresh
        FROM found_jobs f JOIN job_looks l ON l.search_id = f.search_id
        WHERE f.search_id = ${id} ORDER BY f.id
      `,
    });
    const placesOf = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Place,
      execute: (id) => sql`
        SELECT id, job_id AS job, address FROM job_places WHERE search_id = ${id} ORDER BY id
      `,
    });
    const places = yield* placesOf(search);
    const jobs = (yield* list(search)).map((job) => ({
      ...job,
      places: places.flatMap(({ id, job: of, address }) => (of === job.id ? { id, address } : [])),
    }));
    const applicationOf = yield* appliedTo(jobs);
    const refused = yield* isRefused;
    return jobs.map((job) => {
      const { id: application = null, status: came = null } = applicationOf(job) ?? {};
      return { ...job, no: job.no || refused(addressesOf(job)), application, came };
    });
  });

interface Kept extends Met {
  readonly id: number;
  readonly pay: string;
  readonly no: boolean;
}

/**
 * The job of the list that `job`, met at a new address, is: the one with the same place on its
 * employer's system, or one from another site, where only one is like it. One the person said no to
 * counts on its own site too, as a site posts it anew. A list that gives no pay can't tell those apart,
 * as the AI may have read the pay of the first. An employer can have two openings with the same words,
 * so one that a system tells apart from `job` is never it.
 */
function twinOf(
  job: ReadJob,
  jobs: readonly Kept[],
  placeOf: (address: string) => string | undefined,
): Kept | undefined {
  const place = placeOf(job.address);
  const there = jobs.find((each) => addressesOf(each).some((own) => placeOf(own) === place));
  if (place !== undefined && there !== undefined) return there;
  /** Whether both have a place, which differs here, so an employer's system tells them apart. */
  const toldApart = (each: Kept) =>
    place !== undefined && addressesOf(each).some((own) => placeOf(own) !== undefined);
  const alike = jobs.filter((each) => sameJob(job, each) && !toldApart(each));
  const refused = alike.find(({ no, pay }) => no && (job.pay === "" || pay === job.pay));
  if (refused !== undefined) return refused;
  const elsewhere = alike.filter((each) => onOtherSites([job.address], addressesOf(each)));
  return elsewhere.length === 1 ? elsewhere[0] : undefined;
}

/** Keeps one job, and answers with its id. A job whose words changed is judged again. */
const keepJob = (search: number, { wishes, facts, ...job }: ReadJob) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const row = {
      search_id: search,
      ...job,
      wishes_json: JSON.stringify(wishes),
      facts_json: JSON.stringify(facts),
      found_at: new Date(yield* Clock.currentTimeMillis).toISOString(),
    };
    const keep = SqlSchema.findOne({
      Request: Schema.Void,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: () => sql`
        INSERT INTO found_jobs ${sql.insert(row)}
        ON CONFLICT (search_id, address) DO UPDATE SET
          title = excluded.title, company = excluded.company, place = excluded.place,
          pay = excluded.pay, wishes_json = excluded.wishes_json, facts_json = excluded.facts_json,
          verdict = CASE words WHEN excluded.words THEN verdict END,
          fits_json = CASE words WHEN excluded.words THEN fits_json END,
          gap_json = CASE words WHEN excluded.words THEN gap_json END,
          cv_id = CASE words WHEN excluded.words THEN cv_id END,
          words = excluded.words
        RETURNING id
      `,
    });
    return (yield* keep()).id;
  });

/**
 * Keeps `jobs` in the list of `search`, and answers how many of them are new there. One the person
 * said no to elsewhere is not.
 */
export const keepJobs = (search: number, jobs: readonly ReadJob[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const had: Kept[] = [...(yield* jobsOf(search))];
    const [placeOf, refused] = [yield* PlaceOf, yield* isRefused];
    let fresh = 0;
    // A listing that changed since goes first, so no other job is taken for the one it was.
    const known = new Set(had.map(({ address }) => address));
    const inOrder = jobs.toSorted(
      (a, b) => Number(known.has(b.address)) - Number(known.has(a.address)),
    );
    for (const job of inOrder) {
      const { address } = job;
      const met = had.find((each) => each.address === address);
      if (met === undefined && allAddresses(had).has(address)) continue;
      const twin = met === undefined ? twinOf(job, had, placeOf) : undefined;
      if (twin !== undefined) {
        const found_at = new Date(yield* Clock.currentTimeMillis).toISOString();
        const row = { job_id: twin.id, search_id: search, address, found_at };
        yield* sql`INSERT INTO job_places ${sql.insert(row)}`;
        if (twin.no) yield* refuseAt([address]);
        had[had.indexOf(twin)] = { ...twin, places: [...twin.places, { address }] };
        continue;
      }
      const id = yield* keepJob(search, job);
      if (met !== undefined) {
        had[had.indexOf(met)] = { ...met, ...job };
        continue;
      }
      const no = refused([address]);
      had.push({ ...job, id, places: [], no });
      if (!no) fresh += 1;
    }
    return fresh;
  });

/** The addresses of the jobs `search` had by `until`, or of all of them. */
export const addressesBy = (search: number, until: string | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const by = until === null ? sql`1` : sql`found_at <= ${until}`;
    const rows = yield* sql<{ readonly address: string }>`
      SELECT address FROM found_jobs WHERE search_id = ${search} AND ${by}
      UNION SELECT address FROM job_places WHERE search_id = ${search} AND ${by}
    `;
    return new Set(rows.map(({ address }) => address));
  });
