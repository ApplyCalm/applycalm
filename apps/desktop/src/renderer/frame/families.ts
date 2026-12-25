// How a list keeps the applications for one job together, each fork after the one it came from.
import type { Kin } from "../workspace/fork-item.ts";

interface Row extends Kin {
  readonly id: string;
}

/** The rows with each family where its first row stands, in the order its forks were made. */
export function keepTogether<R extends Row>(rows: readonly R[]): R[] {
  const families = Map.groupBy(rows, ({ id, family }) => family ?? `alone ${id}`);
  return [...families.values()].flatMap((family) =>
    family.toSorted((a, b) => Number(a.id) - Number(b.id)),
  );
}

/**
 * The ids of the forks among the rows, each with the name of the row it came from, undefined when
 * no list shows that one, or null once it is deleted.
 */
export function originNames(
  rows: readonly (Row & { readonly role: string })[],
): ReadonlyMap<string, string | null | undefined> {
  const names = new Map(rows.map(({ id, role }) => [id, role]));
  return new Map(
    rows
      .filter(({ cameFrom, fork }) => cameFrom !== undefined || fork)
      .map(({ id, cameFrom }) => [id, cameFrom === undefined ? null : names.get(cameFrom)]),
  );
}
