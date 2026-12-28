// What the person did with a job, wherever it is met: in any list, and on the page of the employers they
// follow (ARCHITECTURE §6.4 and §6.6). It is worked out as a job is read, and never copied from one
// place to the next, so it holds whichever of them had the job first.
import { Clock, Context, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus } from "./applications.ts";
import { jobAddress, plainAddress, sharedIn } from "./job-address.ts";
import { nameOf, type NamedJob, samePlace } from "./same-job.ts";

/** One job of an employer on a system, however an address writes the employer's name. */
export const keyOf = (at: {
  readonly system: string;
  readonly board: string;
  readonly job: string;
}): string => [at.system, at.board.toLowerCase(), at.job].join("\n");

/** Tells the key of the job an address is of, on a system the app knows. The app gives it. */
export const PlaceOf = Context.Reference<(address: string) => string | undefined>(
  "applycalm/PlaceOf",
  { defaultValue: () => () => undefined },
);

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

/** A job where a list met it. */
export interface Met extends NamedJob {
  readonly address: string;
  readonly places: readonly { readonly address: string }[];
}

export const addressesOf = ({ address, places }: Met): readonly string[] => [
  address,
  ...places.map((place) => place.address),
];

/** Whether no address of `one` is on a site of `other`. A site tells two jobs of its own apart. */
export const onOtherSites = (one: readonly string[], other: readonly string[]): boolean =>
  new Set(one.map(hostOf)).isDisjointFrom(new Set(other.map(hostOf)));

/**
 * Finds the latest application of a job, by its addresses, by its place on its employer's system, or
 * else by its words on another site, or nothing.
 */
export const appliedTo = (jobs: readonly Met[]) =>
  Effect.gen(function* () {
    const applications = yield* applied;
    const at = byAddress(
      applications.flatMap(({ id, addresses }) =>
        addresses.map((address) => [address, id] as const),
      ),
      sharedIn(jobs.flatMap(addressesOf)),
    );
    const placeOf = yield* PlaceOf;
    const placed = new Map(
      applications.flatMap(({ id, addresses }) =>
        addresses.map((address) => [placeOf(address), id] as const),
      ),
    );
    const byPlace = (address: string) => {
      const place = placeOf(address);
      return place === undefined ? undefined : placed.get(place);
    };
    const byName = Map.groupBy(applications, (each) => nameOf(each));
    const byId = new Map(applications.map((each) => [each.id, each]));
    return (job: Met) => {
      const own = addressesOf(job);
      const known = own.flatMap((address) => [at(address) ?? [], byPlace(address) ?? []].flat());
      if (known.length > 0) return byId.get(Math.max(...known));
      const name = nameOf(job);
      const named = name === undefined ? [] : (byName.get(name) ?? []);
      return named.findLast(
        ({ place, addresses }) => samePlace(job.place, place) && onOtherSites(addresses, own),
      );
    };
  });

/** Every address the jobs of a list were met at. */
export const allAddresses = (jobs: readonly Met[]): ReadonlySet<string> =>
  new Set(jobs.flatMap(addressesOf));

/** Every address of the jobs the person said no to in a list. */
const refusedAddresses = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly address: string }>`
    SELECT address FROM found_jobs WHERE said_no_at IS NOT NULL
    UNION SELECT p.address FROM job_places p JOIN found_jobs f ON f.id = p.job_id
      WHERE f.said_no_at IS NOT NULL
  `;
  return rows.map(({ address }) => address);
});

/** The places of the jobs they said no to anywhere. */
const refusedPlaces = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const placeOf = yield* PlaceOf;
  const kept = yield* sql<{ readonly place: string }>`SELECT place FROM refused_jobs`;
  const inLists = (yield* refusedAddresses).flatMap((address) => placeOf(address) ?? []);
  return new Set([...kept.map(({ place }) => place), ...inLists]);
});

/** Tells whether the person said no anywhere to the job at one of the addresses. */
export const isRefused = Effect.gen(function* () {
  const placeOf = yield* PlaceOf;
  const refused = yield* refusedPlaces;
  return (addresses: readonly string[]) =>
    addresses.some((address) => {
      const place = placeOf(address);
      return place !== undefined && refused.has(place);
    });
});

/** Keeps the person's no to the jobs of those places, also once no list and no employer has them. */
export const refuse = (places: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const place of places)
      yield* sql`INSERT INTO refused_jobs ${sql.insert({ place })} ON CONFLICT DO NOTHING`;
  });

const placesAt = (addresses: readonly string[]) =>
  Effect.map(PlaceOf, (placeOf) => addresses.flatMap((address) => placeOf(address) ?? []));

/** The same by their addresses. One that is on no system the app knows has its no in its row alone. */
export const refuseAt = (addresses: readonly string[]) =>
  Effect.flatMap(placesAt(addresses), refuse);

const Row = Schema.Struct({
  id: Schema.Int,
  search: Schema.Int,
  address: Schema.String,
  title: Schema.String,
  company: Schema.String,
  place: Schema.String,
  others: Schema.fromJsonString(Schema.Array(Schema.Struct({ address: Schema.String }))),
  /** Whether it is new to the person, who said no to it in no list. */
  fresh: Schema.BooleanFromBit,
});

/** Every job of every list, with no more than what tells whose it is. */
const everyRow = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Row,
    execute: () => sql`
      SELECT f.id, f.search_id AS search, f.address, f.title, f.company, f.place,
        (SELECT json_group_array(json_object('address', p.address)) FROM job_places p
          WHERE p.job_id = f.id) AS others,
        f.said_no_at IS NULL AND f.found_at > COALESCE(l.seen_at, '') AS fresh
      FROM found_jobs f JOIN job_looks l ON l.search_id = f.search_id
    `,
  });
  return (yield* list()).map(({ others, ...row }) => ({ ...row, places: others }));
});

/** How many jobs of each list came since the person had it in view, but for those they refused. */
export const freshIn = Effect.gen(function* () {
  const refused = yield* isRefused;
  const counts = new Map<number, number>();
  for (const row of yield* everyRow)
    if (row.fresh && !refused(addressesOf(row)))
      counts.set(row.search, (counts.get(row.search) ?? 0) + 1);
  return counts;
});

/** The places of every job the person refused or has an application for, as far as any list says. */
export const closedPlaces = Effect.gen(function* () {
  const placeOf = yield* PlaceOf;
  const placesOf = (addresses: readonly string[]) =>
    addresses.flatMap((address) => placeOf(address) ?? []);
  const own = (yield* applied).flatMap(({ addresses }) => placesOf(addresses));
  const rows = (yield* everyRow).filter((row) => placesOf(addressesOf(row)).length > 0);
  const applicationOf = yield* appliedTo(rows);
  const joined = rows.filter((row) => applicationOf(row) !== undefined);
  return new Set([
    ...(yield* refusedPlaces),
    ...own,
    ...joined.flatMap((row) => placesOf(addressesOf(row))),
  ]);
});

/**
 * The person says no to a job of a list, or takes that back. The undo holds wherever that job is, so
 * it also takes back what they said of it in another list or on the employers' page.
 */
export const sayNo = (search: number, job: number, no: boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const placeOf = yield* PlaceOf;
    const said_no_at = no ? new Date(yield* Clock.currentTimeMillis).toISOString() : null;
    const saying = Effect.gen(function* () {
      const rows = (yield* everyRow).map((row) => ({
        ...row,
        at: addressesOf(row).flatMap((address) => placeOf(address) ?? []),
      }));
      const own = rows.find((row) => row.id === job && row.search === search);
      if (own === undefined) return;
      const same = no
        ? [own]
        : rows.filter((row) => row === own || row.at.some((place) => own.at.includes(place)));
      for (const { id } of same)
        yield* sql`UPDATE found_jobs SET ${sql.update({ said_no_at })} WHERE id = ${id}`;
      const places = same.flatMap(({ at }) => at);
      if (no) yield* refuse(places);
      else yield* sql`DELETE FROM refused_jobs WHERE ${sql.in("place", places)}`;
    });
    yield* sql.withTransaction(saying);
  });
