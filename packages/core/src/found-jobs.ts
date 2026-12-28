// The jobs of a list, each once however many pages show it (ARCHITECTURE §6.6). The words of each
// are what its page showed, and never the agent's.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus } from "./applications.ts";
import { jobAddress, plainAddress, sharedIn } from "./job-address.ts";
import { Fact, Holds, Verdict } from "./job-groups.ts";
import { nameOf, type NamedJob, sameJob, samePlace } from "./same-job.ts";

/** A line on why a job fits or what it lacks, with the posting's words it stands on. */
export const Line = Schema.Struct({ text: Schema.String, quote: Schema.String });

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

const hostOf = (address: string): string => URL.parse(address)?.host ?? address;

const Applied = Schema.Struct({
  id: Schema.Int,
  link: Schema.NullOr(Schema.String),
  addresses: Schema.fromJsonString(Schema.Array(Schema.String)),
  title: Schema.String,
  company: Schema.String,
  place: Schema.String,
  status: ApplicationStatus,
});

/**
 * Finds what `rows` hold for an address, the last of them where several do. A link the person pasted
 * may follow them, so addresses are compared without that, where it tells no two of the `shared` apart.
 */
function byAddress<A>(
  rows: readonly (readonly [string, A])[],
  shared: ReadonlySet<string>,
): (address: string) => A | undefined {
  const plain = new Map(rows.map(([address, held]) => [plainAddress(address), held]));
  const short = new Map(rows.map(([address, held]) => [jobAddress(address), held]));
  return (address) => {
    const key = jobAddress(address);
    return shared.has(key) ? plain.get(plainAddress(address)) : short.get(key);
  };
}

/** The applications there are, with where each one's job is as far as any list said it. */
const applied = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Applied,
    execute: () => sql`
      SELECT a.id, a.status, COALESCE(a.role_title, '') AS title, COALESCE(a.company, '') AS company,
        COALESCE(a.location, '') AS place, a.source_url AS link,
        (SELECT json_group_array(value) FROM json_each(json_array(a.source_url, a.apply_url))
          WHERE value IS NOT NULL) AS addresses
      FROM applications a ORDER BY a.id
    `,
  });
  const applications = yield* list();
  if (applications.every(({ place, link }) => place !== "" || link === null)) return applications;
  const said = yield* sql<{ readonly address: string; readonly place: string }>`
    SELECT address, place FROM found_jobs WHERE place <> '' ORDER BY id DESC
  `;
  const placeAt = byAddress(
    said.map(({ address, place }) => [address, place]),
    sharedIn(said.map(({ address }) => address)),
  );
  return applications.map((each) =>
    each.place === "" && each.link !== null ? { ...each, place: placeAt(each.link) ?? "" } : each,
  );
});

interface Met extends NamedJob {
  readonly address: string;
  readonly places: readonly { readonly address: string }[];
}

const addressesOf = ({ address, places }: Met): readonly string[] => [
  address,
  ...places.map((place) => place.address),
];

/** Whether no address of `one` is on a site of `other`. A site tells two jobs of its own apart. */
const onOtherSites = (one: readonly string[], other: readonly string[]): boolean =>
  new Set(one.map(hostOf)).isDisjointFrom(new Set(other.map(hostOf)));

/**
 * Finds the latest application of a job, by its addresses or else by its words on another site, or
 * nothing.
 */
const appliedTo = (jobs: readonly Met[]) =>
  Effect.gen(function* () {
    const applications = yield* applied;
    const at = byAddress(
      applications.flatMap(({ id, addresses }) =>
        addresses.map((address) => [address, id] as const),
      ),
      sharedIn(jobs.flatMap(addressesOf)),
    );
    const byName = Map.groupBy(applications, (each) => nameOf(each));
    const byId = new Map(applications.map((each) => [each.id, each]));
    return (job: Met) => {
      const own = addressesOf(job);
      const known = own.flatMap((address) => at(address) ?? []);
      if (known.length > 0) return byId.get(Math.max(...known));
      const name = nameOf(job);
      const named = name === undefined ? [] : (byName.get(name) ?? []);
      return named.findLast(
        ({ place, addresses }) => samePlace(job.place, place) && onOtherSites(addresses, own),
      );
    };
  });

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
    return jobs.map((job) => {
      const { id: application = null, status: came = null } = applicationOf(job) ?? {};
      return { ...job, application, came };
    });
  });

/** Every address the jobs of a list were met at. */
export const allAddresses = (jobs: readonly Met[]): ReadonlySet<string> =>
  new Set(jobs.flatMap(addressesOf));

interface Kept extends Met {
  readonly id: number;
  readonly pay: string;
  readonly no: boolean;
}

/**
 * The job of the list that `job`, met at a new address, is: one from another site, where only one
 * is like it. One the person said no to counts on its own site too, as a site posts it anew.
 */
function twinOf(job: ReadJob, jobs: readonly Kept[]): Kept | undefined {
  const alike = jobs.filter((each) => sameJob(job, each));
  const refused = alike.find(({ no, pay }) => no && pay === job.pay);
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

/** Keeps `jobs` in the list of `search`, and answers how many of them it did not have. */
export const keepJobs = (search: number, jobs: readonly ReadJob[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const had: Kept[] = [...(yield* jobsOf(search))];
    let fresh = 0;
    for (const job of jobs) {
      const { address } = job;
      const isRow = had.some((each) => each.address === address);
      if (!isRow && allAddresses(had).has(address)) continue;
      const twin = isRow ? undefined : twinOf(job, had);
      if (twin !== undefined) {
        const found_at = new Date(yield* Clock.currentTimeMillis).toISOString();
        const row = { job_id: twin.id, search_id: search, address, found_at };
        yield* sql`INSERT INTO job_places ${sql.insert(row)}`;
        had[had.indexOf(twin)] = { ...twin, places: [...twin.places, { address }] };
        continue;
      }
      const id = yield* keepJob(search, job);
      if (isRow) continue;
      had.push({ ...job, id, places: [], no: false });
      fresh += 1;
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

/** The person says no to a job of the list, or takes that back. */
export const sayNo = (search: number, job: number, no: boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const said_no_at = no ? new Date(yield* Clock.currentTimeMillis).toISOString() : null;
    yield* sql`
      UPDATE found_jobs SET ${sql.update({ said_no_at })} WHERE id = ${job} AND search_id = ${search}
    `;
  });
